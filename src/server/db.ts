import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminStoreStatusFilter,
  FeeSettlement,
  OpenOrder,
  PaginatedResult,
  PaymentMethod,
  PlatformPayoutConfig,
  Product,
  ProductCategory,
  Store,
  StoreExpense,
  StoreReportSummary,
  SuperAdminStoreRow,
  Transaction,
  TransactionItem,
  UserPublic,
  UserRole,
} from '../types.ts';
import {
  aggregateStoreReport,
  buildAutoDanaSettlement,
  calculatePlatformFee,
  DEFAULT_PLATFORM_DANA_ACCOUNT,
  filterAndPaginateAdminStores,
  filterAndPaginateTransactions,
  generateUniqueReceiptNumber,
  isSafeMediaUrl,
  normalizeDanaAccount,
  PRODUCT_CATEGORIES,
  roundRupiah,
} from '../utils/posLogic.ts';

export interface UserRecord extends UserPublic {
  passwordHash: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  role: UserRole;
  storeId: string | null;
  expiresAt: string;
}

export interface SuperAdminAuthConfig {
  email: string;
  passwordHash: string;
  claimedAt: string;
}

export interface DatabaseState {
  stores: Store[];
  users: UserRecord[];
  products: Product[];
  transactions: Transaction[];
  openOrders: OpenOrder[];
  expenses: StoreExpense[];
  settlements: FeeSettlement[];
  sessions: SessionRecord[];
  superAdminConfig: SuperAdminAuthConfig | null;
  platformPayoutConfig: PlatformPayoutConfig;
  receiptCounter: number;
  tenantReceiptCounters?: Record<string, number>;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_DB_FILE = path.join(DEFAULT_DATA_DIR, 'kasirwarga.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function toPublicUser(user: UserRecord): UserPublic {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    storeId: user.storeId,
    createdAt: user.createdAt,
  };
}

export function buildStarterProducts(storeId: string, nowIso: string): Product[] {
  const starter: Array<{
    name: string;
    price: number;
    costPrice: number;
    category: ProductCategory;
    imageUrl: string;
  }> = [
    {
      name: 'Indomie Goreng',
      price: 12000,
      costPrice: 7000,
      category: 'Makanan',
      imageUrl: '/src/assets/images/indomie_goreng_1795518594992.jpg',
    },
    {
      name: 'Indomie Rebus Telur',
      price: 15000,
      costPrice: 8500,
      category: 'Makanan',
      imageUrl: '/src/assets/images/indomie_rebus_telur_1795518596181.jpg',
    },
    {
      name: 'Es Teh Manis',
      price: 5000,
      costPrice: 1500,
      category: 'Minuman',
      imageUrl: '/src/assets/images/es_teh_manis_1795518595981.jpg',
    },
    {
      name: 'Kopi Hitam',
      price: 6000,
      costPrice: 2000,
      category: 'Minuman',
      imageUrl: '/src/assets/images/kopi_hitam_1795518597225.jpg',
    },
    {
      name: 'Gorengan',
      price: 3000,
      costPrice: 1500,
      category: 'Makanan',
      imageUrl: '/src/assets/images/gorengan_platter_1795518597142.jpg',
    },
    {
      name: 'Telur Ceplok',
      price: 5000,
      costPrice: 2500,
      category: 'Topping',
      imageUrl: '',
    },
    {
      name: 'Kerupuk Kaleng',
      price: 2000,
      costPrice: 1000,
      category: 'Rokok/Lainnya',
      imageUrl: '',
    },
  ];

  return starter.map((item) => ({
    id: `prod-${crypto.randomUUID().slice(0, 8)}`,
    storeId,
    tenantId: storeId,
    name: item.name,
    price: item.price,
    costPrice: item.costPrice,
    category: item.category,
    imageUrl: item.imageUrl,
    outOfStock: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

function createInitialState(): DatabaseState {
  const now = new Date();
  const todayIso = now.toISOString();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();

  const demoStoreId = 'store-warmindo-budi';
  const secondStoreId = 'store-warung-siti';

  const demoOwnerId = 'user-owner-budi';
  const demoCashierId = 'user-kasir-rina';
  const secondOwnerId = 'user-owner-siti';

  const demoProducts = buildStarterProducts(demoStoreId, twoHoursAgo);
  const secondProducts = buildStarterProducts(secondStoreId, twoHoursAgo);

  const indomieGoreng = demoProducts[0];
  const indomieRebus = demoProducts[1];
  const esTeh = demoProducts[2];
  const gorengan = demoProducts[4];

  const tx1Items: TransactionItem[] = [
    {
      productId: indomieGoreng.id,
      name: indomieGoreng.name,
      price: indomieGoreng.price,
      qty: 1,
      lineTotal: 12000,
    },
    {
      productId: esTeh.id,
      name: esTeh.name,
      price: esTeh.price,
      qty: 2,
      lineTotal: 10000,
    },
  ];

  const tx2Items: TransactionItem[] = [
    {
      productId: indomieRebus.id,
      name: indomieRebus.name,
      price: indomieRebus.price,
      qty: 1,
      lineTotal: 15000,
    },
    {
      productId: gorengan.id,
      name: gorengan.name,
      price: gorengan.price,
      qty: 1,
      lineTotal: 3000,
    },
  ];

  const tx3Items: TransactionItem[] = [
    {
      productId: secondProducts[0].id,
      name: secondProducts[0].name,
      price: secondProducts[0].price,
      qty: 2,
      lineTotal: 24000,
    },
    {
      productId: secondProducts[2].id,
      name: secondProducts[2].name,
      price: secondProducts[2].price,
      qty: 2,
      lineTotal: 10000,
    },
  ];

  return {
    stores: [
      {
        id: demoStoreId,
        name: 'Warmindo Mas Budi',
        address: 'Jl. Kaliurang Km 5, Sleman, Yogyakarta',
        whatsapp: '081234567890',
        qrisImageUrl: '',
        ownerId: demoOwnerId,
        createdAt: twoHoursAgo,
      },
      {
        id: secondStoreId,
        name: 'Warung Makan Bu Siti',
        address: 'Jl. Margonda Raya No. 42, Depok',
        whatsapp: '081398765432',
        qrisImageUrl: '',
        ownerId: secondOwnerId,
        createdAt: twoHoursAgo,
      },
    ],
    users: [
      {
        id: demoOwnerId,
        name: 'Mas Budi',
        email: 'demo-owner@kasirwarga.id',
        role: 'owner',
        storeId: demoStoreId,
        passwordHash: '', // Demo access is handled via dedicated demo-session endpoint
        createdAt: twoHoursAgo,
      },
      {
        id: demoCashierId,
        name: 'Rina (Kasir Shift Pagi)',
        email: 'demo-kasir@kasirwarga.id',
        role: 'cashier',
        storeId: demoStoreId,
        passwordHash: '',
        createdAt: twoHoursAgo,
      },
      {
        id: secondOwnerId,
        name: 'Bu Siti',
        email: 'busiti@kasirwarga.id',
        role: 'owner',
        storeId: secondStoreId,
        passwordHash: '',
        createdAt: twoHoursAgo,
      },
    ],
    products: [...demoProducts, ...secondProducts],
    transactions: [
      {
        id: 'tx-seed-1001',
        receiptNumber: 'KW-1001',
        storeId: demoStoreId,
        storeName: 'Warmindo Mas Budi',
        cashierId: demoOwnerId,
        cashierName: 'Mas Budi',
        items: tx1Items,
        subtotal: 22000,
        platformFee: 500,
        buyerTotal: 22500,
        storeNetRevenue: 22000,
        paymentMethod: 'Tunai',
        cashReceived: 50000,
        cashChange: 27500,
        isFeeEligible: true,
        createdAt: oneHourAgo,
      },
      {
        id: 'tx-seed-1002',
        receiptNumber: 'KW-1002',
        storeId: demoStoreId,
        storeName: 'Warmindo Mas Budi',
        cashierId: demoCashierId,
        cashierName: 'Rina (Kasir Shift Pagi)',
        items: tx2Items,
        subtotal: 18000,
        platformFee: 0,
        buyerTotal: 18000,
        storeNetRevenue: 18000,
        paymentMethod: 'QRIS',
        cashReceived: 18000,
        cashChange: 0,
        isFeeEligible: false,
        createdAt: todayIso,
      },
      {
        id: 'tx-seed-1003',
        receiptNumber: 'KW-1003',
        storeId: secondStoreId,
        storeName: 'Warung Makan Bu Siti',
        cashierId: secondOwnerId,
        cashierName: 'Bu Siti',
        items: tx3Items,
        subtotal: 34000,
        platformFee: 500,
        buyerTotal: 34500,
        storeNetRevenue: 34000,
        paymentMethod: 'Tunai',
        cashReceived: 50000,
        cashChange: 15500,
        isFeeEligible: true,
        createdAt: oneHourAgo,
      },
    ],
    openOrders: [
      {
        id: 'order-seed-1',
        storeId: demoStoreId,
        customerLabel: 'Meja 2 (Mas Andi)',
        orderNote: 'Indomie pedas, es teh sedikit es',
        items: [
          {
            productId: indomieGoreng.id,
            name: indomieGoreng.name,
            price: indomieGoreng.price,
            costPrice: indomieGoreng.costPrice,
            qty: 1,
            category: indomieGoreng.category,
          },
          {
            productId: esTeh.id,
            name: esTeh.name,
            price: esTeh.price,
            costPrice: esTeh.costPrice,
            qty: 1,
            category: esTeh.category,
          },
        ],
        createdByName: 'Mas Budi',
        createdAt: oneHourAgo,
        updatedAt: oneHourAgo,
      },
    ],
    expenses: [
      {
        id: 'exp-seed-1',
        storeId: demoStoreId,
        title: 'Beli Es Batu & Galon Air',
        amount: 15000,
        category: 'Belanja Bahan',
        createdByName: 'Mas Budi',
        createdAt: oneHourAgo,
      },
    ],
    settlements: [
      buildAutoDanaSettlement({
        id: 'settle-seed-1001',
        storeId: demoStoreId,
        storeName: 'Warmindo Mas Budi',
        transactionId: 'tx-seed-1001',
        receiptNumber: 'KW-1001',
        feeAmount: 500,
        danaAccount: DEFAULT_PLATFORM_DANA_ACCOUNT,
        submittedByName: 'Mas Budi',
        createdAt: oneHourAgo,
      })!,
      buildAutoDanaSettlement({
        id: 'settle-seed-1003',
        storeId: secondStoreId,
        storeName: 'Warung Makan Bu Siti',
        transactionId: 'tx-seed-1003',
        receiptNumber: 'KW-1003',
        feeAmount: 500,
        danaAccount: DEFAULT_PLATFORM_DANA_ACCOUNT,
        submittedByName: 'Bu Siti',
        createdAt: oneHourAgo,
      })!,
    ],
    sessions: [],
    superAdminConfig: null,
    platformPayoutConfig: {
      provider: 'DANA',
      accountNumber: DEFAULT_PLATFORM_DANA_ACCOUNT,
      accountLabel: 'DANA Kasir Simpel',
      autoDeductEnabled: true,
      updatedAt: todayIso,
    },
    receiptCounter: 1004,
    tenantReceiptCounters: {
      [demoStoreId]: 1002,
      [secondStoreId]: 1001,
    },
  };
}

export class KasirWargaStore {
  private state: DatabaseState;
  private readonly dbFilePath: string;
  private readonly dataDir: string;
  private stateVersion = 0;
  private persistedVersion = 0;
  private activePersistPromise: Promise<void> | null = null;
  private persistSeq = 0;
  private idempotencyIndex = new Map<string, Transaction>();

  constructor(options?: { dbFilePath?: string }) {
    this.dbFilePath = options?.dbFilePath
      ? path.resolve(options.dbFilePath)
      : DEFAULT_DB_FILE;
    this.dataDir = path.dirname(this.dbFilePath);
    this.state = this.load();
    this.rebuildIndexes();
  }

  private rebuildIndexes(): void {
    this.idempotencyIndex.clear();
    if (!this.state.tenantReceiptCounters) {
      this.state.tenantReceiptCounters = {};
    }
    for (const store of this.state.stores) {
      store.tenantId = store.tenantId || store.id;
      if (!this.state.tenantReceiptCounters[store.id]) {
        this.state.tenantReceiptCounters[store.id] = 1000;
      }
    }
    for (const product of this.state.products) {
      product.tenantId = product.tenantId || product.storeId;
    }
    for (const order of this.state.openOrders) {
      order.tenantId = order.tenantId || order.storeId;
    }
    for (const exp of this.state.expenses) {
      exp.tenantId = exp.tenantId || exp.storeId;
    }
    for (const settlement of this.state.settlements) {
      settlement.tenantId = settlement.tenantId || settlement.storeId;
    }
    for (const tx of this.state.transactions) {
      tx.tenantId = tx.tenantId || tx.storeId;
      tx.syncStatus = 'synced';
      if (tx.idempotencyKey) {
        this.idempotencyIndex.set(
          this.makeIdempotencyCacheKey(tx.storeId, tx.idempotencyKey),
          tx,
        );
      }
    }
  }

  private makeIdempotencyCacheKey(storeId: string, idempotencyKey: string): string {
    return `${storeId}::${idempotencyKey}`;
  }

  private load(): DatabaseState {
    try {
      if (fs.existsSync(this.dbFilePath)) {
        const raw = fs.readFileSync(this.dbFilePath, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.stores) && Array.isArray(parsed.products)) {
          return {
            ...parsed,
            openOrders: Array.isArray(parsed.openOrders) ? parsed.openOrders : [],
            expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
            tenantReceiptCounters:
              parsed.tenantReceiptCounters &&
              typeof parsed.tenantReceiptCounters === 'object'
                ? parsed.tenantReceiptCounters
                : {},
            platformPayoutConfig:
              parsed.platformPayoutConfig &&
              parsed.platformPayoutConfig.accountNumber
                ? parsed.platformPayoutConfig
                : {
                    provider: 'DANA',
                    accountNumber: DEFAULT_PLATFORM_DANA_ACCOUNT,
                    accountLabel: 'DANA Kasir Simpel',
                    autoDeductEnabled: true,
                    updatedAt: new Date().toISOString(),
                  },
          };
        }
      }
    } catch {
      // Fall back to fresh seed if corrupted
    }
    const fresh = createInitialState();
    this.persistSync(fresh);
    return fresh;
  }

  private serializeState(state: DatabaseState): string {
    return state.transactions.length > 250 || state.stores.length > 50
      ? JSON.stringify(state)
      : JSON.stringify(state, null, 2);
  }

  private persistSync(state: DatabaseState): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = `${this.dbFilePath}.${process.pid}.sync.tmp`;
    fs.writeFileSync(tmpPath, this.serializeState(state), 'utf-8');
    fs.renameSync(tmpPath, this.dbFilePath);
  }

  private async persist(): Promise<void> {
    const targetVersion = ++this.stateVersion;
    if (!this.activePersistPromise) {
      this.activePersistPromise = (async () => {
        try {
          await fs.promises.mkdir(this.dataDir, { recursive: true });
          while (this.persistedVersion < this.stateVersion) {
            const flushingVersion = this.stateVersion;
            const snapshot = this.serializeState(this.state);
            const tmpPath = `${this.dbFilePath}.${process.pid}.${++this.persistSeq}.tmp`;
            await fs.promises.writeFile(tmpPath, snapshot, 'utf-8');
            await fs.promises.rename(tmpPath, this.dbFilePath);
            this.persistedVersion = flushingVersion;
          }
        } finally {
          this.activePersistPromise = null;
        }
      })();
    }
    while (this.persistedVersion < targetVersion) {
      const p = this.activePersistPromise;
      if (p) {
        await p;
      } else {
        await this.persist();
        break;
      }
    }
  }

  public getSuperAdminStatus(): {
    envPasscodeConfigured: boolean;
    claimed: boolean;
    claimedEmail: string | null;
  } {
    const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
    return {
      envPasscodeConfigured: envPasscode.length > 0,
      claimed: Boolean(this.state.superAdminConfig),
      claimedEmail: this.state.superAdminConfig?.email ?? null,
    };
  }

  public async bootstrapSuperAdmin(params: {
    email: string;
    password: string;
  }): Promise<{ user: UserPublic; token: string }> {
    const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      throw new Error('Passcode Super Admin sudah diatur di server.');
    }
    if (this.state.superAdminConfig) {
      throw new Error('Akun Super Admin sudah diklaim sebelumnya.');
    }
    const email = params.email.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new Error('Masukkan alamat email yang valid.');
    }
    if (params.password.length < 6) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    const nowIso = new Date().toISOString();
    this.state.superAdminConfig = {
      email,
      passwordHash: hashPassword(params.password),
      claimedAt: nowIso,
    };

    const session = this.createSessionRecord('user-super-admin', 'super_admin', null);
    this.state.sessions.push(session);
    await this.persist();

    return {
      user: {
        id: 'user-super-admin',
        name: 'Super Admin Kasir Simpel',
        email,
        role: 'super_admin',
        storeId: null,
        createdAt: nowIso,
      },
      token: session.token,
    };
  }

  public async loginSuperAdmin(params: {
    email?: string;
    password: string;
  }): Promise<{ user: UserPublic; token: string }> {
    const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
    const nowIso = new Date().toISOString();

    if (envPasscode.length > 0) {
      const provided = Buffer.from(params.password || '');
      const expected = Buffer.from(envPasscode);
      if (
        provided.length !== expected.length ||
        !crypto.timingSafeEqual(provided, expected)
      ) {
        throw new Error('Passcode Super Admin tidak sesuai.');
      }
      const session = this.createSessionRecord('user-super-admin', 'super_admin', null);
      this.state.sessions.push(session);
      await this.persist();
      return {
        user: {
          id: 'user-super-admin',
          name: 'Super Admin Kasir Simpel',
          email: params.email?.trim() || 'superadmin@kasirwarga.id',
          role: 'super_admin',
          storeId: null,
          createdAt: nowIso,
        },
        token: session.token,
      };
    }

    if (!this.state.superAdminConfig) {
      throw new Error('Akun Super Admin belum diaktivasi.');
    }

    const email = (params.email || '').trim().toLowerCase();
    if (email !== this.state.superAdminConfig.email) {
      throw new Error('Email atau kata sandi Super Admin tidak sesuai.');
    }

    if (!verifyPassword(params.password, this.state.superAdminConfig.passwordHash)) {
      throw new Error('Email atau kata sandi Super Admin tidak sesuai.');
    }

    const session = this.createSessionRecord('user-super-admin', 'super_admin', null);
    this.state.sessions.push(session);
    await this.persist();

    return {
      user: {
        id: 'user-super-admin',
        name: 'Super Admin Kasir Simpel',
        email: this.state.superAdminConfig.email,
        role: 'super_admin',
        storeId: null,
        createdAt: this.state.superAdminConfig.claimedAt,
      },
      token: session.token,
    };
  }

  public async createDemoSession(role: 'owner' | 'cashier'): Promise<{
    user: UserPublic;
    store: Store;
    token: string;
  }> {
    const demoStore = this.state.stores.find((s) => s.id === 'store-warmindo-budi');
    if (!demoStore) {
      throw new Error('Warung demo tidak ditemukan.');
    }
    const userId = role === 'owner' ? 'user-owner-budi' : 'user-kasir-rina';
    const user = this.state.users.find((u) => u.id === userId && u.storeId === demoStore.id);
    if (!user) {
      throw new Error('Akun demo tidak ditemukan.');
    }
    const session = this.createSessionRecord(user.id, user.role, demoStore.id);
    this.state.sessions.push(session);
    await this.persist();
    return {
      user: toPublicUser(user),
      store: demoStore,
      token: session.token,
    };
  }

  public async registerOwner(params: {
    name: string;
    email: string;
    password: string;
    storeName: string;
    address: string;
    whatsapp: string;
  }): Promise<{ user: UserPublic; store: Store; token: string }> {
    const name = params.name.trim();
    const email = params.email.trim().toLowerCase();
    const storeName = params.storeName.trim();
    const address = params.address.trim();
    const whatsapp = params.whatsapp.trim();

    if (!name || !email || !storeName) {
      throw new Error('Nama pemilik, email, dan nama warung wajib diisi.');
    }
    if (!email.includes('@')) {
      throw new Error('Format email tidak valid.');
    }
    if (params.password.length < 6) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }
    if (this.state.users.some((u) => u.email === email)) {
      throw new Error('Email sudah terdaftar. Silakan masuk.');
    }

    const nowIso = new Date().toISOString();
    const ownerId = `user-${crypto.randomUUID().slice(0, 8)}`;
    const storeId = `store-${crypto.randomUUID().slice(0, 8)}`;

    const store: Store = {
      id: storeId,
      tenantId: storeId,
      name: storeName,
      address: address || 'Indonesia',
      whatsapp: whatsapp || '',
      qrisImageUrl: '',
      ownerId,
      createdAt: nowIso,
    };

    const user: UserRecord = {
      id: ownerId,
      name,
      email,
      role: 'owner',
      storeId,
      passwordHash: hashPassword(params.password),
      createdAt: nowIso,
    };

    const starterProducts = buildStarterProducts(storeId, nowIso);
    const session = this.createSessionRecord(ownerId, 'owner', storeId);

    this.state.stores.push(store);
    this.state.users.push(user);
    this.state.products.push(...starterProducts);
    this.state.sessions.push(session);
    await this.persist();

    return {
      user: toPublicUser(user),
      store,
      token: session.token,
    };
  }

  public async loginUser(params: {
    email: string;
    password: string;
  }): Promise<{ user: UserPublic; store: Store | null; token: string }> {
    const email = params.email.trim().toLowerCase();
    const user = this.state.users.find((u) => u.email === email);
    if (!user || !user.passwordHash || !verifyPassword(params.password, user.passwordHash)) {
      throw new Error('Email atau kata sandi tidak valid.');
    }

    const store = user.storeId
      ? this.state.stores.find((s) => s.id === user.storeId) ?? null
      : null;
    const session = this.createSessionRecord(user.id, user.role, user.storeId);
    this.state.sessions.push(session);
    await this.persist();

    return {
      user: toPublicUser(user),
      store,
      token: session.token,
    };
  }

  public async logout(token: string): Promise<void> {
    this.state.sessions = this.state.sessions.filter((s) => s.token !== token);
    await this.persist();
  }

  public authenticateToken(token: string | undefined): {
    user: UserPublic;
    store: Store | null;
  } | null {
    if (!token) return null;
    const nowMs = Date.now();
    const session = this.state.sessions.find(
      (s) => s.token === token && new Date(s.expiresAt).getTime() > nowMs,
    );
    if (!session) return null;

    if (session.role === 'super_admin') {
      return {
        user: {
          id: 'user-super-admin',
          name: 'Super Admin Kasir Simpel',
          email: this.state.superAdminConfig?.email || 'superadmin@kasirwarga.id',
          role: 'super_admin',
          storeId: null,
          createdAt: this.state.superAdminConfig?.claimedAt || new Date().toISOString(),
        },
        store: null,
      };
    }

    const user = this.state.users.find((u) => u.id === session.userId);
    if (!user) return null;
    const store = user.storeId
      ? this.state.stores.find((s) => s.id === user.storeId) ?? null
      : null;

    return { user: toPublicUser(user), store };
  }

  private createSessionRecord(
    userId: string,
    role: UserRole,
    storeId: string | null,
  ): SessionRecord {
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    return {
      token: crypto.randomBytes(32).toString('hex'),
      userId,
      role,
      storeId,
      expiresAt,
    };
  }

  public getStoreSnapshot(storeId: string): {
    store: Store;
    products: Product[];
    transactions: Transaction[];
    openOrders: OpenOrder[];
    expenses: StoreExpense[];
    settlements: FeeSettlement[];
    cashiers: UserPublic[];
    report: ReturnType<typeof aggregateStoreReport>;
    platformPayout: PlatformPayoutConfig;
  } {
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) {
      throw new Error('Warung tidak ditemukan.');
    }

    const products = this.state.products
      .filter((p) => p.storeId === storeId)
      .sort((a, b) => a.name.localeCompare(b.name));

    const transactions = this.state.transactions
      .filter((t) => t.storeId === storeId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((t) => ({ ...t, tenantId: t.tenantId || t.storeId, syncStatus: 'synced' as const }));

    const openOrders = this.state.openOrders
      .filter((o) => o.storeId === storeId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const expenses = this.state.expenses
      .filter((e) => e.storeId === storeId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const settlements = this.state.settlements
      .filter((s) => s.storeId === storeId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const cashiers = this.state.users
      .filter((u) => u.storeId === storeId && u.role === 'cashier')
      .map(toPublicUser);

    const report = aggregateStoreReport(transactions, settlements, undefined, expenses);

    return {
      store: { ...store, tenantId: store.tenantId || store.id },
      products,
      transactions,
      openOrders,
      expenses,
      settlements,
      cashiers,
      report,
      platformPayout: this.state.platformPayoutConfig,
    };
  }

  public getPaginatedTransactions(
    storeId: string,
    options: {
      period?: 'today' | '7d' | 'month' | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ): PaginatedResult<Transaction> {
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) {
      throw new Error('Warung tidak ditemukan.');
    }
    const storeTxs = this.state.transactions
      .filter((t) => t.storeId === storeId)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .map((t) => ({
        ...t,
        tenantId: t.tenantId || t.storeId,
        syncStatus: 'synced' as const,
      }));
    return filterAndPaginateTransactions(storeTxs, options);
  }

  public async updateStoreProfile(
    storeId: string,
    updates: {
      name?: string;
      address?: string;
      whatsapp?: string;
      qrisImageUrl?: string;
    },
  ): Promise<Store> {
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Warung tidak ditemukan.');

    if (typeof updates.name === 'string') {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Nama warung tidak boleh kosong.');
      store.name = trimmed.slice(0, 80);
    }
    if (typeof updates.address === 'string') {
      store.address = updates.address.trim().slice(0, 200);
    }
    if (typeof updates.whatsapp === 'string') {
      store.whatsapp = updates.whatsapp.trim().slice(0, 24);
    }
    if (typeof updates.qrisImageUrl === 'string') {
      const url = updates.qrisImageUrl.trim();
      if (url !== '' && !isSafeMediaUrl(url)) {
        throw new Error('Format gambar QRIS tidak valid.');
      }
      store.qrisImageUrl = url;
    }

    await this.persist();
    return store;
  }

  public async createProduct(
    storeId: string,
    input: {
      name: string;
      price: number;
      costPrice?: number;
      category: ProductCategory;
      imageUrl?: string;
    },
  ): Promise<Product> {
    const name = input.name.trim();
    if (!name) throw new Error('Nama menu wajib diisi.');
    const price = roundRupiah(input.price);
    if (price <= 0) throw new Error('Harga menu harus lebih dari Rp 0.');
    const costPrice =
      input.costPrice !== undefined ? roundRupiah(input.costPrice) : 0;
    if (!PRODUCT_CATEGORIES.includes(input.category)) {
      throw new Error('Kategori menu tidak valid.');
    }
    const imageUrl = (input.imageUrl || '').trim();
    if (imageUrl !== '' && !isSafeMediaUrl(imageUrl)) {
      throw new Error('URL foto menu tidak valid.');
    }

    const nowIso = new Date().toISOString();
    const product: Product = {
      id: `prod-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      tenantId: storeId,
      name: name.slice(0, 80),
      price,
      costPrice,
      category: input.category,
      imageUrl,
      outOfStock: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.products.push(product);
    await this.persist();
    return product;
  }

  public async updateProduct(
    storeId: string,
    productId: string,
    updates: {
      name?: string;
      price?: number;
      costPrice?: number;
      category?: ProductCategory;
      imageUrl?: string;
      outOfStock?: boolean;
    },
  ): Promise<Product> {
    const product = this.state.products.find(
      (p) => p.id === productId && p.storeId === storeId,
    );
    if (!product) throw new Error('Menu tidak ditemukan.');

    if (typeof updates.name === 'string') {
      const trimmed = updates.name.trim();
      if (!trimmed) throw new Error('Nama menu tidak boleh kosong.');
      product.name = trimmed.slice(0, 80);
    }
    if (typeof updates.price === 'number') {
      const price = roundRupiah(updates.price);
      if (price <= 0) throw new Error('Harga menu harus lebih dari Rp 0.');
      product.price = price;
    }
    if (typeof updates.costPrice === 'number') {
      product.costPrice = roundRupiah(updates.costPrice);
    }
    if (updates.category !== undefined) {
      if (!PRODUCT_CATEGORIES.includes(updates.category)) {
        throw new Error('Kategori menu tidak valid.');
      }
      product.category = updates.category;
    }
    if (typeof updates.imageUrl === 'string') {
      const url = updates.imageUrl.trim();
      if (url !== '' && !isSafeMediaUrl(url)) {
        throw new Error('URL foto menu tidak valid.');
      }
      product.imageUrl = url;
    }
    if (typeof updates.outOfStock === 'boolean') {
      product.outOfStock = updates.outOfStock;
    }

    product.updatedAt = new Date().toISOString();
    await this.persist();
    return product;
  }

  public async deleteProduct(storeId: string, productId: string): Promise<void> {
    const idx = this.state.products.findIndex(
      (p) => p.id === productId && p.storeId === storeId,
    );
    if (idx === -1) throw new Error('Menu tidak ditemukan.');
    this.state.products.splice(idx, 1);
    await this.persist();
  }

  public async saveOpenOrder(
    storeId: string,
    cashier: UserPublic,
    input: {
      id?: string;
      customerLabel: string;
      orderNote: string;
      items: Array<{ productId: string; qty: number }>;
    },
  ): Promise<OpenOrder> {
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Warung tidak ditemukan.');
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error('Pilih minimal 1 menu untuk menyimpan pesanan.');
    }

    const orderItems: OpenOrder['items'] = [];
    for (const rawItem of input.items) {
      const qty = Math.round(Number(rawItem.qty));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Jumlah item harus minimal 1.');
      }
      const product = this.state.products.find(
        (p) => p.id === rawItem.productId && p.storeId === storeId,
      );
      if (!product) {
        throw new Error('Produk tidak ditemukan di warung ini.');
      }
      orderItems.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        costPrice: product.costPrice ?? 0,
        qty,
        category: product.category,
      });
    }

    const nowIso = new Date().toISOString();
    const customerLabel =
      (input.customerLabel || '').trim().slice(0, 60) || 'Meja / Pelanggan';
    const orderNote = (input.orderNote || '').trim().slice(0, 160);

    if (input.id) {
      const existing = this.state.openOrders.find(
        (o) => o.id === input.id && o.storeId === storeId,
      );
      if (existing) {
        existing.customerLabel = customerLabel;
        existing.orderNote = orderNote;
        existing.items = orderItems;
        existing.updatedAt = nowIso;
        await this.persist();
        return existing;
      }
    }

    const created: OpenOrder = {
      id: `order-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      tenantId: storeId,
      customerLabel,
      orderNote,
      items: orderItems,
      createdByName: cashier.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.openOrders.push(created);
    await this.persist();
    return created;
  }

  public async deleteOpenOrder(storeId: string, orderId: string): Promise<void> {
    const idx = this.state.openOrders.findIndex(
      (o) => o.id === orderId && o.storeId === storeId,
    );
    if (idx === -1) throw new Error('Pesanan aktif tidak ditemukan.');
    this.state.openOrders.splice(idx, 1);
    await this.persist();
  }

  public async createTransaction(
    storeId: string,
    cashier: UserPublic,
    input: {
      items: Array<{ productId: string; qty: number }>;
      paymentMethod: PaymentMethod;
      cashReceived: number;
      customerLabel?: string;
      orderNote?: string;
      discountAmount?: number;
      openOrderId?: string;
      idempotencyKey?: string;
      clientTransactionId?: string;
    },
  ): Promise<{ transaction: Transaction; deduplicated: boolean }> {
    const store = this.state.stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Warung tidak ditemukan.');

    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string'
        ? input.idempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96)
        : '';

    if (cleanIdempotencyKey) {
      const existingByKey = this.idempotencyIndex.get(
        this.makeIdempotencyCacheKey(storeId, cleanIdempotencyKey),
      );
      if (existingByKey) {
        return {
          transaction: {
            ...existingByKey,
            tenantId: existingByKey.tenantId || existingByKey.storeId,
            syncStatus: 'synced',
          },
          deduplicated: true,
        };
      }
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error('Keranjang belanja masih kosong.');
    }
    if (input.paymentMethod !== 'Tunai' && input.paymentMethod !== 'QRIS') {
      throw new Error('Metode pembayaran tidak valid.');
    }

    const lineItems: TransactionItem[] = [];
    let grossSubtotal = 0;
    let totalCost = 0;

    for (const rawItem of input.items) {
      const qty = Math.round(Number(rawItem.qty));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Jumlah item harus minimal 1.');
      }
      const product = this.state.products.find(
        (p) => p.id === rawItem.productId && p.storeId === storeId,
      );
      if (!product) {
        throw new Error('Produk tidak ditemukan di warung ini.');
      }
      if (product.outOfStock) {
        throw new Error(`Menu "${product.name}" sedang Stok Habis.`);
      }
      const lineTotal = product.price * qty;
      const costPrice = roundRupiah(product.costPrice ?? 0);
      grossSubtotal += lineTotal;
      totalCost += costPrice * qty;
      lineItems.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        costPrice,
        qty,
        lineTotal,
      });
    }

    const discountAmount = Math.min(
      grossSubtotal,
      roundRupiah(input.discountAmount ?? 0),
    );
    const subtotal = Math.max(0, grossSubtotal - discountAmount);
    const platformFee = calculatePlatformFee(subtotal);
    const buyerTotal = subtotal + platformFee;
    const storeNetRevenue = subtotal;
    const estimatedProfit = Math.max(0, subtotal - totalCost);

    let cashReceived = buyerTotal;
    let cashChange = 0;

    if (input.paymentMethod === 'Tunai') {
      cashReceived = roundRupiah(input.cashReceived);
      if (cashReceived < buyerTotal) {
        throw new Error('Uang tunai yang diterima kurang dari total pembayaran.');
      }
      cashChange = cashReceived - buyerTotal;
    }

    if (!this.state.tenantReceiptCounters) {
      this.state.tenantReceiptCounters = {};
    }
    const nextTenantSeq =
      (this.state.tenantReceiptCounters[store.id] ?? 1000) + 1;
    this.state.tenantReceiptCounters[store.id] = nextTenantSeq;
    this.state.receiptCounter += 1;

    const nowDate = new Date();
    const receiptNumber = generateUniqueReceiptNumber(
      store.id,
      nextTenantSeq,
      nowDate,
    );

    const sanitizedClientTxId =
      typeof input.clientTransactionId === 'string'
        ? input.clientTransactionId
            .trim()
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 80)
        : '';
    const txId =
      sanitizedClientTxId &&
      !this.state.transactions.some((t) => t.id === sanitizedClientTxId)
        ? sanitizedClientTxId
        : `tx-${crypto.randomUUID()}`;

    const tx: Transaction = {
      id: txId,
      receiptNumber,
      storeId: store.id,
      tenantId: store.id,
      storeName: store.name,
      cashierId: cashier.id,
      cashierName: cashier.name,
      customerLabel: (input.customerLabel || '').trim().slice(0, 60) || undefined,
      orderNote: (input.orderNote || '').trim().slice(0, 160) || undefined,
      items: lineItems,
      grossSubtotal,
      discountAmount,
      subtotal,
      platformFee,
      buyerTotal,
      storeNetRevenue,
      estimatedProfit,
      paymentMethod: input.paymentMethod,
      cashReceived,
      cashChange,
      isFeeEligible: subtotal >= 20000,
      idempotencyKey: cleanIdempotencyKey || undefined,
      syncStatus: 'synced',
      createdAt: nowDate.toISOString(),
    };

    this.state.transactions.push(tx);
    if (cleanIdempotencyKey) {
      this.idempotencyIndex.set(
        this.makeIdempotencyCacheKey(store.id, cleanIdempotencyKey),
        tx,
      );
    }

    if (
      tx.platformFee > 0 &&
      this.state.platformPayoutConfig.autoDeductEnabled
    ) {
      const autoSettlement = buildAutoDanaSettlement({
        id: `settle-${crypto.randomUUID()}`,
        storeId: store.id,
        storeName: store.name,
        transactionId: tx.id,
        receiptNumber: tx.receiptNumber,
        feeAmount: tx.platformFee,
        danaAccount: this.state.platformPayoutConfig.accountNumber,
        submittedByName: cashier.name,
        createdAt: tx.createdAt,
      });
      if (autoSettlement) {
        autoSettlement.tenantId = store.id;
        this.state.settlements.push(autoSettlement);
      }
    }

    if (input.openOrderId) {
      this.state.openOrders = this.state.openOrders.filter(
        (o) => !(o.id === input.openOrderId && o.storeId === storeId),
      );
    }

    await this.persist();
    return { transaction: tx, deduplicated: false };
  }

  public async deleteTransaction(
    storeId: string,
    txId: string,
  ): Promise<{
    deletedTransaction: Transaction;
    removedSettlementAmount: number;
    report: StoreReportSummary;
  }> {
    const idx = this.state.transactions.findIndex(
      (t) => t.id === txId && t.storeId === storeId,
    );
    if (idx === -1) throw new Error('Transaksi tidak ditemukan.');
    const [deletedTransaction] = this.state.transactions.splice(idx, 1);

    if (deletedTransaction.idempotencyKey) {
      this.idempotencyIndex.delete(
        this.makeIdempotencyCacheKey(
          storeId,
          deletedTransaction.idempotencyKey,
        ),
      );
    }

    let removedSettlementAmount = 0;
    this.state.settlements = this.state.settlements.filter((s) => {
      const matchesTx = s.transactionId === txId && s.storeId === storeId;
      if (matchesTx) {
        removedSettlementAmount += roundRupiah(s.amount);
        return false;
      }
      return true;
    });

    await this.persist();
    const storeTxs = this.state.transactions.filter(
      (t) => t.storeId === storeId,
    );
    const storeSettlements = this.state.settlements.filter(
      (s) => s.storeId === storeId,
    );
    const storeExpenses = this.state.expenses.filter(
      (e) => e.storeId === storeId,
    );
    const report = aggregateStoreReport(
      storeTxs,
      storeSettlements,
      undefined,
      storeExpenses,
    );

    return {
      deletedTransaction,
      removedSettlementAmount,
      report,
    };
  }

  public async createExpense(
    storeId: string,
    createdByName: string,
    input: {
      title: string;
      amount: number;
      category: StoreExpense['category'];
    },
  ): Promise<StoreExpense> {
    const title = (input.title || '').trim();
    if (!title) throw new Error('Keterangan pengeluaran wajib diisi.');
    const amount = roundRupiah(input.amount);
    if (amount <= 0) throw new Error('Nominal pengeluaran harus lebih dari Rp 0.');
    const allowedCategories: StoreExpense['category'][] = [
      'Belanja Bahan',
      'Operasional',
      'Lainnya',
    ];
    const category = allowedCategories.includes(input.category)
      ? input.category
      : 'Lainnya';

    const expense: StoreExpense = {
      id: `exp-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      tenantId: storeId,
      title: title.slice(0, 80),
      amount,
      category,
      createdByName,
      createdAt: new Date().toISOString(),
    };
    this.state.expenses.push(expense);
    await this.persist();
    return expense;
  }

  public async deleteExpense(storeId: string, expenseId: string): Promise<void> {
    const idx = this.state.expenses.findIndex(
      (e) => e.id === expenseId && e.storeId === storeId,
    );
    if (idx === -1) throw new Error('Data pengeluaran tidak ditemukan.');
    this.state.expenses.splice(idx, 1);
    await this.persist();
  }

  public async createCashier(
    storeId: string,
    input: { name: string; email: string; password: string },
  ): Promise<UserPublic> {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    if (!name || !email.includes('@')) {
      throw new Error('Nama kasir dan email valid wajib diisi.');
    }
    if (input.password.length < 6) {
      throw new Error('Kata sandi kasir minimal 6 karakter.');
    }
    if (this.state.users.some((u) => u.email === email)) {
      throw new Error('Email sudah digunakan oleh akun lain.');
    }

    const user: UserRecord = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      name: name.slice(0, 60),
      email,
      role: 'cashier',
      storeId,
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };

    this.state.users.push(user);
    await this.persist();
    return toPublicUser(user);
  }

  public async deleteCashier(storeId: string, cashierId: string): Promise<void> {
    const idx = this.state.users.findIndex(
      (u) => u.id === cashierId && u.storeId === storeId && u.role === 'cashier',
    );
    if (idx === -1) throw new Error('Akun kasir tidak ditemukan.');
    this.state.users.splice(idx, 1);
    this.state.sessions = this.state.sessions.filter((s) => s.userId !== cashierId);
    await this.persist();
  }

  public async submitFeeSettlement(
    storeId: string,
    submittedByName: string,
    note: string,
  ): Promise<FeeSettlement> {
    const snapshot = this.getStoreSnapshot(storeId);
    const unpaidAfterPending = Math.max(
      0,
      snapshot.report.unpaidFeeBalance - snapshot.report.pendingSettlementAmount,
    );
    if (unpaidAfterPending <= 0) {
      throw new Error('Tidak ada tagihan biaya layanan yang perlu disetorkan saat ini.');
    }

    const danaAccount =
      this.state.platformPayoutConfig.accountNumber ||
      DEFAULT_PLATFORM_DANA_ACCOUNT;
    const settlement: FeeSettlement = {
      id: `settle-${crypto.randomUUID().slice(0, 8)}`,
      storeId,
      storeName: snapshot.store.name,
      amount: unpaidAfterPending,
      txCountCovered: Math.round(unpaidAfterPending / 500),
      note: (note || `Setoran langganan ke DANA ${danaAccount}`)
        .trim()
        .slice(0, 160),
      channel: 'DANA',
      targetAccount: danaAccount,
      autoDeducted: false,
      status: 'Terverifikasi',
      submittedByName,
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    };

    this.state.settlements.push(settlement);
    await this.persist();
    return settlement;
  }

  public async updatePlatformPayoutConfig(input: {
    accountNumber?: string;
    accountLabel?: string;
    autoDeductEnabled?: boolean;
  }): Promise<PlatformPayoutConfig> {
    const nextNumber =
      input.accountNumber !== undefined
        ? normalizeDanaAccount(input.accountNumber)
        : this.state.platformPayoutConfig.accountNumber;
    if (!nextNumber) {
      throw new Error('Nomor akun DANA tidak valid (gunakan format 08xxxxxxxxxx).');
    }
    this.state.platformPayoutConfig = {
      provider: 'DANA',
      accountNumber: nextNumber,
      accountLabel:
        (input.accountLabel !== undefined
          ? input.accountLabel
          : this.state.platformPayoutConfig.accountLabel
        )
          .trim()
          .slice(0, 60) || 'DANA Kasir Simpel',
      autoDeductEnabled:
        input.autoDeductEnabled !== undefined
          ? Boolean(input.autoDeductEnabled)
          : this.state.platformPayoutConfig.autoDeductEnabled,
      updatedAt: new Date().toISOString(),
    };
    await this.persist();
    return this.state.platformPayoutConfig;
  }

  public getSuperAdminOverview() {
    let totalTransactions = 0;
    let totalFeeEligibleTransactions = 0;
    let totalPlatformFeeAccrued = 0;
    let totalPlatformFeeSettled = 0;
    let totalPlatformFeeOutstanding = 0;

    const ownerById = new Map<string, UserRecord>();
    for (const user of this.state.users) {
      ownerById.set(user.id, user);
    }

    const txsByStore = new Map<string, Transaction[]>();
    for (const tx of this.state.transactions) {
      const list = txsByStore.get(tx.storeId);
      if (list) list.push(tx);
      else txsByStore.set(tx.storeId, [tx]);
    }

    const settlementsByStore = new Map<string, FeeSettlement[]>();
    for (const s of this.state.settlements) {
      const list = settlementsByStore.get(s.storeId);
      if (list) list.push(s);
      else settlementsByStore.set(s.storeId, [s]);
    }

    const productCountByStore = new Map<string, number>();
    for (const p of this.state.products) {
      productCountByStore.set(
        p.storeId,
        (productCountByStore.get(p.storeId) ?? 0) + 1,
      );
    }

    const stores: SuperAdminStoreRow[] = this.state.stores.map((store) => {
      const owner = ownerById.get(store.ownerId);
      const txs = txsByStore.get(store.id) ?? [];
      const settlements = settlementsByStore.get(store.id) ?? [];
      const productCount = productCountByStore.get(store.id) ?? 0;
      const report = aggregateStoreReport(txs, settlements);

      totalTransactions += report.totalTxCount;
      totalFeeEligibleTransactions += report.feeEligibleTxCount;
      totalPlatformFeeAccrued += report.totalFeeAccrued;
      totalPlatformFeeSettled += report.totalFeeSettled;
      totalPlatformFeeOutstanding += report.unpaidFeeBalance;

      return {
        store: { ...store, tenantId: store.tenantId || store.id },
        ownerName: owner?.name || 'Pemilik Warung',
        ownerEmail: owner?.email || '-',
        txCount: report.totalTxCount,
        feeEligibleTxCount: report.feeEligibleTxCount,
        totalGrossSales: report.totalRevenue,
        totalFeeAccrued: report.totalFeeAccrued,
        totalFeeSettled: report.totalFeeSettled,
        unpaidFeeBalance: report.unpaidFeeBalance,
        productCount,
      };
    });

    const settlements = [...this.state.settlements].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      totalStores: stores.length,
      totalTransactions,
      totalFeeEligibleTransactions,
      totalPlatformFeeAccrued,
      totalPlatformFeeSettled,
      totalPlatformFeeOutstanding,
      platformPayout: this.state.platformPayoutConfig,
      stores,
      settlements,
    };
  }

  public getPaginatedAdminStores(options: {
    search?: string;
    statusFilter?: AdminStoreStatusFilter;
    page?: number;
    pageSize?: number;
  } = {}): PaginatedResult<SuperAdminStoreRow> {
    const overview = this.getSuperAdminOverview();
    return filterAndPaginateAdminStores(overview.stores, options);
  }

  public async verifySettlement(settlementId: string): Promise<FeeSettlement> {
    const settlement = this.state.settlements.find((s) => s.id === settlementId);
    if (!settlement) throw new Error('Data setoran tidak ditemukan.');
    settlement.status = 'Terverifikasi';
    settlement.verifiedAt = new Date().toISOString();
    await this.persist();
    return settlement;
  }
}
