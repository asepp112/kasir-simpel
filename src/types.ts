export type UserRole = 'owner' | 'cashier' | 'super_admin';

export type ProductCategory =
  | 'Makanan'
  | 'Minuman'
  | 'Topping'
  | 'Rokok/Lainnya';

export type PaymentMethod = 'Tunai' | 'QRIS';

export type SyncStatus = 'synced' | 'pending' | 'failed';

export type AdminStoreStatusFilter =
  | 'all'
  | 'active_tx'
  | 'has_outstanding'
  | 'auto_settled';

export interface Store {
  id: string;
  tenantId?: string;
  name: string;
  address: string;
  whatsapp: string;
  qrisImageUrl: string;
  ownerId: string;
  createdAt: string;
}

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  storeId: string | null;
  createdAt: string;
}

export interface Product {
  id: string;
  storeId: string;
  tenantId?: string;
  name: string;
  price: number;
  costPrice?: number;
  category: ProductCategory;
  imageUrl: string;
  outOfStock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  costPrice?: number;
  qty: number;
  category: ProductCategory;
}

export interface OpenOrder {
  id: string;
  storeId: string;
  tenantId?: string;
  customerLabel: string;
  orderNote: string;
  items: Array<{
    productId: string;
    name: string;
    price: number;
    costPrice?: number;
    qty: number;
    category: ProductCategory;
  }>;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionItem {
  productId: string;
  name: string;
  price: number;
  costPrice?: number;
  qty: number;
  lineTotal: number;
}

export interface Transaction {
  id: string;
  receiptNumber: string;
  storeId: string;
  tenantId?: string;
  storeName: string;
  cashierId: string;
  cashierName: string;
  customerLabel?: string;
  orderNote?: string;
  items: TransactionItem[];
  grossSubtotal?: number;
  discountAmount?: number;
  subtotal: number;
  platformFee: number;
  buyerTotal: number;
  storeNetRevenue: number;
  estimatedProfit?: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  cashChange: number;
  isFeeEligible: boolean;
  idempotencyKey?: string;
  syncStatus?: SyncStatus;
  createdAt: string;
}

export interface StoreExpense {
  id: string;
  storeId: string;
  tenantId?: string;
  title: string;
  amount: number;
  category: 'Belanja Bahan' | 'Operasional' | 'Lainnya';
  createdByName: string;
  createdAt: string;
}

export interface PlatformPayoutConfig {
  provider: 'DANA';
  accountNumber: string;
  accountLabel: string;
  autoDeductEnabled: boolean;
  updatedAt: string;
}

export interface FeeSettlement {
  id: string;
  storeId: string;
  tenantId?: string;
  storeName: string;
  amount: number;
  txCountCovered: number;
  note: string;
  channel?: 'DANA' | 'Manual';
  targetAccount?: string;
  autoDeducted?: boolean;
  transactionId?: string;
  receiptNumber?: string;
  status: 'Menunggu Verifikasi' | 'Terverifikasi';
  submittedByName: string;
  createdAt: string;
  verifiedAt: string | null;
}

export interface StoreReportSummary {
  todayRevenue: number;
  todayTxCount: number;
  todayCashRevenue: number;
  todayQrisRevenue: number;
  todayExpenses: number;
  totalRevenue: number;
  totalTxCount: number;
  totalCashRevenue: number;
  totalQrisRevenue: number;
  totalExpenses: number;
  totalEstimatedProfit: number;
  feeEligibleTxCount: number;
  totalFeeAccrued: number;
  totalFeeSettled: number;
  pendingSettlementAmount: number;
  unpaidFeeBalance: number;
  topMenuItems: {
    productId: string;
    name: string;
    qtySold: number;
    revenue: number;
  }[];
}

export interface SuperAdminStoreRow {
  store: Store;
  ownerName: string;
  ownerEmail: string;
  txCount: number;
  feeEligibleTxCount: number;
  totalGrossSales: number;
  totalFeeAccrued: number;
  totalFeeSettled: number;
  unpaidFeeBalance: number;
  productCount: number;
}

export interface SuperAdminOverview {
  totalStores: number;
  totalTransactions: number;
  totalFeeEligibleTransactions: number;
  totalPlatformFeeAccrued: number;
  totalPlatformFeeSettled: number;
  totalPlatformFeeOutstanding: number;
  platformPayout: PlatformPayoutConfig;
  stores: SuperAdminStoreRow[];
  settlements: FeeSettlement[];
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CheckoutPayload {
  items: Array<{ productId: string; qty: number }>;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  customerLabel?: string;
  orderNote?: string;
  discountAmount?: number;
  openOrderId?: string;
  idempotencyKey?: string;
  clientTransactionId?: string;
}

export interface QueuedCheckoutEntry {
  idempotencyKey: string;
  storeId: string;
  payload: CheckoutPayload;
  preview: {
    storeName: string;
    cashierName: string;
    itemsSummary: string;
    buyerTotal: number;
    storeNetRevenue: number;
    platformFee: number;
    paymentMethod: PaymentMethod;
    customerLabel?: string;
  };
  createdAt: string;
  retryCount: number;
  nextRetryAt: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

