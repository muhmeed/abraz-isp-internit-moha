export type NavSection =
  | 'dashboard'
  | 'subscribers'
  | 'towers'
  | 'packages'
  | 'subscriptions'
  | 'payments'
  | 'receipts'
  | 'reports'
  | 'sas'
  | 'audit'
  | 'settings';

export interface OperatorInfo {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  totpEnabled?: boolean;
}

export interface TowerItem {
  id: number;
  towerNumber: string;
  name: string;
  region: string;
  location: string;
  coordinates: string;
  status: 'active' | 'offline' | 'maintenance';
  mikrotikDevice: string;
  sasNasId: string;
  ipAddress: string;
  notes: string;
  subscribersCount: number;
  activeCount: number;
  expiredCount: number;
  revenueIqd: number;
  debtIqd: number;
  maintenanceLogs: Array<{
    id: number;
    eventType: string;
    description: string;
    status: string;
    startedAt: string;
  }>;
}

export interface PackageItem {
  id: number;
  code: string;
  name: string;
  downloadMbps: number;
  uploadMbps: number;
  dataLimitGb: number | null;
  durationDays: number;
  priceIqd: number;
  sasProfileId: string;
  sasProfileName: string;
  status: 'active' | 'inactive';
  notes: string;
  subscribersCount: number;
  monthlyProjectedIqd: number;
}

export interface SasMapping {
  id: number;
  subscriberId: number;
  sasUserId: string;
  sasUsername: string;
  sasNasId: string;
  sasProfileId: string;
  onlineStatus: string;
  lastSasStatus: string;
  lastSasExpiry: string;
  syncConflict: boolean;
  conflictDetails: string;
  lastSyncedAt: string;
}

export interface SubscriberItem {
  id: number;
  subscriberNumber: string;
  fullName: string;
  phone: string;
  region: string;
  address: string;
  towerId: number;
  packageId: number;
  towerName: string;
  packageName: string;
  sasUsername: string | null;
  sasUserId: string | null;
  monthlyPriceIqd: number;
  startDate: string;
  endDate: string;
  monthsCount?: number;
  totalDueIqd: number;
  totalPaidIqd: number;
  remainingIqd: number;
  creditIqd: number;
  serviceStatus: 'active' | 'expiring' | 'expired' | 'suspended' | 'needs_sync';
  financialStatus: 'paid' | 'partial' | 'unpaid' | 'overdue';
  portalUsername?: string | null;
  portalEnabled?: boolean;
  notes: string;
  sasMapping?: SasMapping | null;
}

export interface PaymentItem {
  id: number;
  paymentNumber: string;
  subscriberId: number;
  subscriberName?: string;
  subscriberNumber?: string;
  amountIqd: number;
  currency: string;
  paymentMethod: string;
  receiptNumber: string | null;
  notes: string;
  isReversed: boolean;
  isReversalEntry: boolean;
  reversalReason: string | null;
  paidAt: string;
}

export interface ReceiptItem {
  id: number;
  receiptNumber: string;
  subscriberId: number;
  paymentId: number | null;
  subscriberNameSnapshot: string;
  subscriberNumberSnapshot: string;
  phoneSnapshot: string;
  regionSnapshot: string;
  towerNameSnapshot: string;
  packageNameSnapshot: string;
  monthlyPriceIqd: number;
  paidAmountIqd: number;
  remainingAmountIqd: number;
  paymentType: 'full' | 'partial' | 'debt_payment';
  startDate: string;
  endDate: string;
  paymentMethod: string;
  operatorName: string;
  notes: string;
  reprintCount: number;
  issuedAt: string;
}

export interface SystemSettings {
  id?: number;
  businessName: string;
  appShortName?: string;
  businessTagline: string;
  phone: string;
  address: string;
  currency: string;
  receiptFooter: string;
  sasMode: string;
  standaloneBillingMode?: boolean;
  requireTwoFactor?: boolean;
}

export interface DashboardPayload {
  period: string;
  kpis: {
    totalSubscribers: number;
    activeSubscribers: number;
    expiringSubscribers: number;
    expiredSubscribers: number;
    suspendedSubscribers: number;
    debtSubscribers: number;
    totalDueIqd: number;
    totalPaidIqd: number;
    totalRemainingIqd: number;
    todayCollectionIqd: number;
    monthCollectionIqd: number;
    periodCollectionIqd: number;
    avgSubscriptionIqd: number;
    towersCount: number;
    packagesCount: number;
  };
  statusDistribution: Array<{ name: string; value: number; color: string }>;
  monthlyRevenue: Array<{ label: string; revenueIqd: number; debtIqd: number; count: number }>;
  towersBreakdown: Array<{
    towerId: number;
    name: string;
    region: string;
    subscribers: number;
    active: number;
    revenueIqd: number;
    debtIqd: number;
  }>;
  alerts: Array<{ id: string; level: 'warning' | 'danger' | 'info'; title: string; detail: string; subscriberId?: number }>;
}

export interface SasStatusPayload {
  config: {
    mode: 'mock' | 'live';
    version: string;
    vendor: string;
    baseUrlConfigured: boolean;
    tokenConfigured: boolean;
    httpsEnforced: boolean;
    docsAttached: boolean;
    missingRequirements: string[];
  };
  lastSync: {
    id: number;
    syncType: string;
    status: string;
    recordsProcessed: number;
    conflictsCount: number;
    failedCount: number;
    errorSummary: string;
    startedAt: string;
  } | null;
  logs: Array<{
    id: number;
    syncType: string;
    status: string;
    recordsProcessed: number;
    conflictsCount: number;
    failedCount: number;
    errorSummary: string;
    startedAt: string;
  }>;
  operations: Array<{
    id: number;
    idempotencyKey: string;
    subscriberId: number | null;
    operationType: string;
    payloadSummary: string;
    status: string;
    errorMessage: string;
    retryCount: number;
    createdAt: string;
  }>;
  mappedCount: number;
  conflictsCount: number;
}
