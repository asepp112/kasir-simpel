import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { KasirWargaStore } from './src/server/db.ts';
import type { UserPublic } from './src/types.ts';

dotenv.config();

const PORT = 3000;
const app = express();
const db = new KasirWargaStore();

app.use(express.json({ limit: '4mb' }));

interface AuthenticatedRequest extends Request {
  authUser?: UserPublic;
  authToken?: string;
}

const sseClients = new Set<{
  res: Response;
  storeId: string | null;
  role: string;
}>();

function broadcastUpdate(storeId: string | null) {
  const payload = JSON.stringify({ storeId, updatedAt: Date.now() });
  for (const client of sseClients) {
    if (
      client.role === 'super_admin' ||
      (storeId && client.storeId === storeId)
    ) {
      try {
        client.res.write(`event: sync\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return undefined;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const token = extractToken(req);
  const authResult = db.authenticateToken(token);
  if (!authResult) {
    res.status(401).json({ error: 'Sesi berakhir. Silakan masuk kembali.' });
    return;
  }
  req.authUser = authResult.user;
  req.authToken = token;
  next();
}

function requireStoreAccess(allowedRoles: Array<'owner' | 'cashier'>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const storeId = String(req.params.storeId || '');
    if (user.role === 'super_admin') {
      next();
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: 'Akses ditolak. Fitur ini khusus Pemilik Warung.',
      });
      return;
    }
    if (user.storeId !== storeId) {
      res.status(403).json({
        error: 'Anda tidak memiliki akses ke data warung ini.',
      });
      return;
    }
    next();
  };
}

// Health & Auth Routes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/super-admin-status', (_req, res) => {
  res.json(db.getSuperAdminStatus());
});

app.post('/api/auth/bootstrap-super-admin', async (req, res) => {
  try {
    const result = await db.bootstrapSuperAdmin({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal aktivasi Super Admin.',
    });
  }
});

app.post('/api/auth/super-admin-login', async (req, res) => {
  try {
    const result = await db.loginSuperAdmin({
      email: typeof req.body?.email === 'string' ? req.body.email : undefined,
      password: String(req.body?.password || ''),
    });
    res.json(result);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Gagal masuk Super Admin.',
    });
  }
});

app.post('/api/auth/demo-session', async (req, res) => {
  try {
    const requestedRole = req.body?.role === 'cashier' ? 'cashier' : 'owner';
    const result = await db.createDemoSession(requestedRole);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal membuat sesi demo.',
    });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const result = await db.registerOwner({
      name: String(req.body?.name || ''),
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
      storeName: String(req.body?.storeName || ''),
      address: String(req.body?.address || ''),
      whatsapp: String(req.body?.whatsapp || ''),
    });
    broadcastUpdate(null);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal mendaftar.',
    });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const result = await db.loginUser({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
    });
    res.json(result);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Gagal masuk.',
    });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  if (req.authToken) {
    await db.logout(req.authToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const authResult = db.authenticateToken(req.authToken);
  if (!authResult) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  res.json(authResult);
});

// Real-time Server-Sent Events stream
app.get('/api/stream', requireAuth, (req: AuthenticatedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const client = {
    res,
    storeId: req.authUser?.storeId || null,
    role: req.authUser?.role || 'cashier',
  };
  sseClients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(client);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(client);
  });
});

// Store Workspace Routes
app.get(
  '/api/stores/:storeId/snapshot',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  (req, res) => {
    try {
      const snapshot = db.getStoreSnapshot(String(req.params.storeId));
      res.json(snapshot);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Warung tidak ditemukan.',
      });
    }
  },
);

app.patch(
  '/api/stores/:storeId/profile',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const store = await db.updateStoreProfile(String(req.params.storeId), {
        name: req.body?.name,
        address: req.body?.address,
        whatsapp: req.body?.whatsapp,
        qrisImageUrl: req.body?.qrisImageUrl,
      });
      broadcastUpdate(store.id);
      res.json({ store });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    }
  },
);

// Product Routes (Owner only for write; Owner & Cashier can read via snapshot)
app.post(
  '/api/stores/:storeId/products',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const product = await db.createProduct(String(req.params.storeId), {
        name: String(req.body?.name || ''),
        price: Number(req.body?.price || 0),
        costPrice:
          req.body?.costPrice !== undefined ? Number(req.body.costPrice) : 0,
        category: req.body?.category,
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
      });
      broadcastUpdate(product.storeId);
      res.status(201).json({ product });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambah menu.',
      });
    }
  },
);

app.patch(
  '/api/stores/:storeId/products/:productId',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const product = await db.updateProduct(
        String(req.params.storeId),
        String(req.params.productId),
        {
          name: req.body?.name,
          price: req.body?.price !== undefined ? Number(req.body.price) : undefined,
          costPrice:
            req.body?.costPrice !== undefined
              ? Number(req.body.costPrice)
              : undefined,
          category: req.body?.category,
          imageUrl: req.body?.imageUrl,
          outOfStock: req.body?.outOfStock,
        },
      );
      broadcastUpdate(product.storeId);
      res.json({ product });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui menu.',
      });
    }
  },
);

app.delete(
  '/api/stores/:storeId/products/:productId',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      await db.deleteProduct(storeId, String(req.params.productId));
      broadcastUpdate(storeId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus menu.',
      });
    }
  },
);

// Open Orders (Bayar Nanti / Pesanan Meja)
app.post(
  '/api/stores/:storeId/open-orders',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const storeId = String(req.params.storeId);
      const order = await db.saveOpenOrder(storeId, req.authUser!, {
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        customerLabel: String(req.body?.customerLabel || ''),
        orderNote: String(req.body?.orderNote || ''),
        items: Array.isArray(req.body?.items) ? req.body.items : [],
      });
      broadcastUpdate(storeId);
      res.status(201).json({ order });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan pesanan.',
      });
    }
  },
);

app.delete(
  '/api/stores/:storeId/open-orders/:orderId',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      await db.deleteOpenOrder(storeId, String(req.params.orderId));
      broadcastUpdate(storeId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus pesanan.',
      });
    }
  },
);

// Transaction Routes
app.get(
  '/api/stores/:storeId/transactions',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      const rawPeriod = String(req.query.period || 'all');
      const period =
        rawPeriod === 'today' ||
        rawPeriod === '7d' ||
        rawPeriod === 'month' ||
        rawPeriod === 'all'
          ? rawPeriod
          : 'all';
      const search =
        typeof req.query.search === 'string' ? req.query.search : '';
      const page = Number(req.query.page || 1);
      const pageSize = Number(req.query.pageSize || 20);
      const result = db.getPaginatedTransactions(storeId, {
        period,
        search,
        page,
        pageSize,
      });
      res.json(result);
    } catch (err) {
      res.status(404).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat riwayat transaksi.',
      });
    }
  },
);

app.post(
  '/api/stores/:storeId/transactions',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const storeId = String(req.params.storeId);
      const headerIdempotencyKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key']
          : undefined;
      const bodyIdempotencyKey =
        typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey
          : undefined;
      const { transaction, deduplicated } = await db.createTransaction(
        storeId,
        req.authUser!,
        {
          items: Array.isArray(req.body?.items) ? req.body.items : [],
          paymentMethod: req.body?.paymentMethod,
          cashReceived: Number(req.body?.cashReceived || 0),
          customerLabel:
            typeof req.body?.customerLabel === 'string'
              ? req.body.customerLabel
              : undefined,
          orderNote:
            typeof req.body?.orderNote === 'string'
              ? req.body.orderNote
              : undefined,
          discountAmount:
            req.body?.discountAmount !== undefined
              ? Number(req.body.discountAmount)
              : 0,
          openOrderId:
            typeof req.body?.openOrderId === 'string'
              ? req.body.openOrderId
              : undefined,
          idempotencyKey: bodyIdempotencyKey || headerIdempotencyKey,
          clientTransactionId:
            typeof req.body?.clientTransactionId === 'string'
              ? req.body.clientTransactionId
              : undefined,
        },
      );
      if (!deduplicated) {
        broadcastUpdate(storeId);
      }
      res.status(deduplicated ? 200 : 201).json({ transaction, deduplicated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memproses transaksi.',
      });
    }
  },
);

app.delete(
  '/api/stores/:storeId/transactions/:txId',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      const result = await db.deleteTransaction(storeId, String(req.params.txId));
      broadcastUpdate(storeId);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus transaksi.',
      });
    }
  },
);

// Store Expenses (Kas Keluar Warung)
app.post(
  '/api/stores/:storeId/expenses',
  requireAuth,
  requireStoreAccess(['owner', 'cashier']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const storeId = String(req.params.storeId);
      const expense = await db.createExpense(storeId, req.authUser!.name, {
        title: String(req.body?.title || ''),
        amount: Number(req.body?.amount || 0),
        category: req.body?.category,
      });
      broadcastUpdate(storeId);
      res.status(201).json({ expense });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.',
      });
    }
  },
);

app.delete(
  '/api/stores/:storeId/expenses/:expenseId',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      await db.deleteExpense(storeId, String(req.params.expenseId));
      broadcastUpdate(storeId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.',
      });
    }
  },
);

// Cashier Management Routes (Owner only)
app.post(
  '/api/stores/:storeId/cashiers',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      const cashier = await db.createCashier(storeId, {
        name: String(req.body?.name || ''),
        email: String(req.body?.email || ''),
        password: String(req.body?.password || ''),
      });
      broadcastUpdate(storeId);
      res.status(201).json({ cashier });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menambah kasir.',
      });
    }
  },
);

app.delete(
  '/api/stores/:storeId/cashiers/:cashierId',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req, res) => {
    try {
      const storeId = String(req.params.storeId);
      await db.deleteCashier(storeId, String(req.params.cashierId));
      broadcastUpdate(storeId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus kasir.',
      });
    }
  },
);

// Fee Settlement Routes
app.post(
  '/api/stores/:storeId/settlements',
  requireAuth,
  requireStoreAccess(['owner']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const storeId = String(req.params.storeId);
      const settlement = await db.submitFeeSettlement(
        storeId,
        req.authUser!.name,
        String(req.body?.note || ''),
      );
      broadcastUpdate(storeId);
      res.status(201).json({ settlement });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mencatat setoran.',
      });
    }
  },
);

// Super Admin Routes
app.get('/api/admin/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authUser?.role !== 'super_admin') {
    res.status(403).json({ error: 'Khusus Super Admin.' });
    return;
  }
  res.json(db.getSuperAdminOverview());
});

app.get('/api/admin/stores', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authUser?.role !== 'super_admin') {
    res.status(403).json({ error: 'Khusus Super Admin.' });
    return;
  }
  const rawFilter = String(req.query.statusFilter || 'all');
  const statusFilter =
    rawFilter === 'active_tx' ||
    rawFilter === 'has_outstanding' ||
    rawFilter === 'auto_settled' ||
    rawFilter === 'all'
      ? rawFilter
      : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const page = Number(req.query.page || 1);
  const pageSize = Number(req.query.pageSize || 10);
  res.json(
    db.getPaginatedAdminStores({
      search,
      statusFilter,
      page,
      pageSize,
    }),
  );
});

app.post(
  '/api/admin/settlements/:settlementId/verify',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    if (req.authUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Khusus Super Admin.' });
      return;
    }
    try {
      const settlement = await db.verifySettlement(String(req.params.settlementId));
      broadcastUpdate(settlement.storeId);
      res.json({ settlement });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal verifikasi setoran.',
      });
    }
  },
);

app.patch(
  '/api/admin/payout-config',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    if (req.authUser?.role !== 'super_admin') {
      res.status(403).json({ error: 'Khusus Super Admin.' });
      return;
    }
    try {
      const platformPayout = await db.updatePlatformPayoutConfig({
        accountNumber:
          typeof req.body?.accountNumber === 'string'
            ? req.body.accountNumber
            : undefined,
        accountLabel:
          typeof req.body?.accountLabel === 'string'
            ? req.body.accountLabel
            : undefined,
        autoDeductEnabled:
          typeof req.body?.autoDeductEnabled === 'boolean'
            ? req.body.autoDeductEnabled
            : undefined,
      });
      res.json({ platformPayout });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan pengaturan rekening DANA.',
      });
    }
  },
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      if (res.headersSent) return;
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan internal pada server.',
      });
    },
  );

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kasir Simpel server berjalan di http://localhost:${PORT}`);
  });

  httpServer.on('clientError', (_err, socket) => {
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    }
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Kasir Simpel] Unhandled promise rejection:', reason);
});

startServer();
