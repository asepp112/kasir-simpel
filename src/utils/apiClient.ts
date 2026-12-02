import type {
  AdminStoreStatusFilter,
  CheckoutPayload,
  FeeSettlement,
  OpenOrder,
  PaginatedResult,
  PlatformPayoutConfig,
  Product,
  ProductCategory,
  Store,
  StoreExpense,
  StoreReportSummary,
  SuperAdminOverview,
  SuperAdminStoreRow,
  Transaction,
  UserPublic,
} from '../types';

export interface AuthResponse {
  token: string;
  user: UserPublic;
  store: Store | null;
}

export interface StoreSnapshot {
  store: Store;
  products: Product[];
  transactions: Transaction[];
  openOrders: OpenOrder[];
  expenses: StoreExpense[];
  settlements: FeeSettlement[];
  cashiers: UserPublic[];
  report: StoreReportSummary;
  platformPayout: PlatformPayoutConfig;
}

export interface SuperAdminStatus {
  envPasscodeConfigured: boolean;
  claimed: boolean;
  claimedEmail: string | null;
}

export class ApiRequestError extends Error {
  public readonly status?: number;
  public readonly isNetworkError: boolean;

  constructor(
    message: string,
    options?: { status?: number; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = options?.status;
    this.isNetworkError = Boolean(options?.isNetworkError);
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
  timeoutMs: number = 15_000,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const serverMsg =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error.trim()
          : '';
      const fallbackMsg =
        res.status >= 500
          ? 'Server sedang sibuk atau koneksi pratinjau tersendat. Data Anda tetap aman, silakan coba lagi sebentar.'
          : res.status === 401
            ? 'Sesi login Anda telah berakhir. Silakan masuk kembali.'
            : 'Permintaan belum dapat diproses. Silakan coba lagi.';
      throw new ApiRequestError(serverMsg || fallbackMsg, {
        status: res.status,
        isNetworkError: res.status >= 500,
      });
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiRequestError) throw err;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new ApiRequestError(
      isAbort
        ? 'Koneksi lambat atau timeout. Transaksi dapat masuk ke antrean sinkronisasi.'
        : 'Koneksi jaringan terputus. Periksa sinyal internet Anda.',
      { isNetworkError: true },
    );
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export const api = {
  getSuperAdminStatus(): Promise<SuperAdminStatus> {
    return requestJson<SuperAdminStatus>('/api/auth/super-admin-status');
  },

  bootstrapSuperAdmin(payload: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/bootstrap-super-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginSuperAdmin(payload: {
    email?: string;
    password: string;
  }): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/super-admin-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createDemoSession(role: 'owner' | 'cashier'): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  },

  registerOwner(payload: {
    name: string;
    email: string;
    password: string;
    storeName: string;
    address: string;
    whatsapp: string;
  }): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginUser(payload: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout(token: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      '/api/auth/logout',
      { method: 'POST' },
      token,
    );
  },

  getStoreSnapshot(token: string, storeId: string): Promise<StoreSnapshot> {
    return requestJson<StoreSnapshot>(
      `/api/stores/${encodeURIComponent(storeId)}/snapshot`,
      {},
      token,
    );
  },

  updateStoreProfile(
    token: string,
    storeId: string,
    updates: {
      name?: string;
      address?: string;
      whatsapp?: string;
      qrisImageUrl?: string;
    },
  ): Promise<{ store: Store }> {
    return requestJson<{ store: Store }>(
      `/api/stores/${encodeURIComponent(storeId)}/profile`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    );
  },

  createProduct(
    token: string,
    storeId: string,
    payload: {
      name: string;
      price: number;
      costPrice?: number;
      category: ProductCategory;
      imageUrl?: string;
    },
  ): Promise<{ product: Product }> {
    return requestJson<{ product: Product }>(
      `/api/stores/${encodeURIComponent(storeId)}/products`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  updateProduct(
    token: string,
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
  ): Promise<{ product: Product }> {
    return requestJson<{ product: Product }>(
      `/api/stores/${encodeURIComponent(storeId)}/products/${encodeURIComponent(productId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    );
  },

  deleteProduct(
    token: string,
    storeId: string,
    productId: string,
  ): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/stores/${encodeURIComponent(storeId)}/products/${encodeURIComponent(productId)}`,
      {
        method: 'DELETE',
      },
      token,
    );
  },

  saveOpenOrder(
    token: string,
    storeId: string,
    payload: {
      id?: string;
      customerLabel: string;
      orderNote: string;
      items: Array<{ productId: string; qty: number }>;
    },
  ): Promise<{ order: OpenOrder }> {
    return requestJson<{ order: OpenOrder }>(
      `/api/stores/${encodeURIComponent(storeId)}/open-orders`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  deleteOpenOrder(
    token: string,
    storeId: string,
    orderId: string,
  ): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/stores/${encodeURIComponent(storeId)}/open-orders/${encodeURIComponent(orderId)}`,
      {
        method: 'DELETE',
      },
      token,
    );
  },

  getPaginatedTransactions(
    token: string,
    storeId: string,
    params: {
      period?: 'today' | '7d' | 'month' | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ): Promise<PaginatedResult<Transaction>> {
    const query = new URLSearchParams();
    if (params.period) query.set('period', params.period);
    if (params.search) query.set('search', params.search);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return requestJson<PaginatedResult<Transaction>>(
      `/api/stores/${encodeURIComponent(storeId)}/transactions${qs ? `?${qs}` : ''}`,
      {},
      token,
    );
  },

  createTransaction(
    token: string,
    storeId: string,
    payload: CheckoutPayload,
    options?: { timeoutMs?: number },
  ): Promise<{ transaction: Transaction; deduplicated?: boolean }> {
    const headers: Record<string, string> = {};
    if (payload.idempotencyKey) {
      headers['Idempotency-Key'] = payload.idempotencyKey;
    }
    return requestJson<{ transaction: Transaction; deduplicated?: boolean }>(
      `/api/stores/${encodeURIComponent(storeId)}/transactions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      token,
      options?.timeoutMs ?? 12_000,
    );
  },

  deleteTransaction(
    token: string,
    storeId: string,
    txId: string,
  ): Promise<{
    ok: boolean;
    deletedTransaction?: Transaction;
    removedSettlementAmount?: number;
    report?: StoreReportSummary;
  }> {
    return requestJson<{
      ok: boolean;
      deletedTransaction?: Transaction;
      removedSettlementAmount?: number;
      report?: StoreReportSummary;
    }>(
      `/api/stores/${encodeURIComponent(storeId)}/transactions/${encodeURIComponent(txId)}`,
      {
        method: 'DELETE',
      },
      token,
    );
  },

  createExpense(
    token: string,
    storeId: string,
    payload: {
      title: string;
      amount: number;
      category: StoreExpense['category'];
    },
  ): Promise<{ expense: StoreExpense }> {
    return requestJson<{ expense: StoreExpense }>(
      `/api/stores/${encodeURIComponent(storeId)}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  deleteExpense(
    token: string,
    storeId: string,
    expenseId: string,
  ): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/stores/${encodeURIComponent(storeId)}/expenses/${encodeURIComponent(expenseId)}`,
      {
        method: 'DELETE',
      },
      token,
    );
  },

  createCashier(
    token: string,
    storeId: string,
    payload: { name: string; email: string; password: string },
  ): Promise<{ cashier: UserPublic }> {
    return requestJson<{ cashier: UserPublic }>(
      `/api/stores/${encodeURIComponent(storeId)}/cashiers`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  deleteCashier(
    token: string,
    storeId: string,
    cashierId: string,
  ): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/stores/${encodeURIComponent(storeId)}/cashiers/${encodeURIComponent(cashierId)}`,
      {
        method: 'DELETE',
      },
      token,
    );
  },

  submitFeeSettlement(
    token: string,
    storeId: string,
    note: string,
  ): Promise<{ settlement: FeeSettlement }> {
    return requestJson<{ settlement: FeeSettlement }>(
      `/api/stores/${encodeURIComponent(storeId)}/settlements`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      },
      token,
    );
  },

  getSuperAdminOverview(token: string): Promise<SuperAdminOverview> {
    return requestJson<SuperAdminOverview>('/api/admin/overview', {}, token);
  },

  getPaginatedAdminStores(
    token: string,
    params: {
      search?: string;
      statusFilter?: AdminStoreStatusFilter;
      page?: number;
      pageSize?: number;
    } = {},
  ): Promise<PaginatedResult<SuperAdminStoreRow>> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.statusFilter) query.set('statusFilter', params.statusFilter);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return requestJson<PaginatedResult<SuperAdminStoreRow>>(
      `/api/admin/stores${qs ? `?${qs}` : ''}`,
      {},
      token,
    );
  },

  verifySettlement(
    token: string,
    settlementId: string,
  ): Promise<{ settlement: FeeSettlement }> {
    return requestJson<{ settlement: FeeSettlement }>(
      `/api/admin/settlements/${encodeURIComponent(settlementId)}/verify`,
      { method: 'POST' },
      token,
    );
  },

  updatePlatformPayoutConfig(
    token: string,
    payload: {
      accountNumber?: string;
      accountLabel?: string;
      autoDeductEnabled?: boolean;
    },
  ): Promise<{ platformPayout: PlatformPayoutConfig }> {
    return requestJson<{ platformPayout: PlatformPayoutConfig }>(
      '/api/admin/payout-config',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      token,
    );
  },
};
