import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  bigint,
} from 'drizzle-orm/pg-core';

// Single SUPER_ADMIN operator account
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('SUPER_ADMIN'),
  passwordHash: text('password_hash'),
  totpSecret: text('totp_secret'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Towers / MikroTik NAS sites
export const towers = pgTable('towers', {
  id: serial('id').primaryKey(),
  towerNumber: text('tower_number').notNull().unique(),
  name: text('name').notNull(),
  region: text('region').notNull(),
  location: text('location').default(''),
  coordinates: text('coordinates').default(''),
  status: text('status').notNull().default('active'), // active | offline | maintenance
  mikrotikDevice: text('mikrotik_device').default(''),
  sasNasId: text('sas_nas_id').default(''),
  ipAddress: text('ip_address').default(''),
  notes: text('notes').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const towerMaintenanceLogs = pgTable('tower_maintenance_logs', {
  id: serial('id').primaryKey(),
  towerId: integer('tower_id')
    .references(() => towers.id)
    .notNull(),
  eventType: text('event_type').notNull(), // maintenance | outage | upgrade
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // open | resolved
  startedAt: timestamp('started_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Internet packages explicitly mapped to SAS profiles
export const packages = pgTable('packages', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  downloadMbps: integer('download_mbps').notNull(),
  uploadMbps: integer('upload_mbps').notNull(),
  dataLimitGb: integer('data_limit_gb'),
  durationDays: integer('duration_days').notNull().default(30),
  priceIqd: bigint('price_iqd', { mode: 'number' }).notNull(),
  sasProfileId: text('sas_profile_id').default(''),
  sasProfileName: text('sas_profile_name').default(''),
  status: text('status').notNull().default('active'), // active | inactive
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Core subscribers table (financial & service states strictly separated)
export const subscribers = pgTable('subscribers', {
  id: serial('id').primaryKey(),
  subscriberNumber: text('subscriber_number').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  region: text('region').notNull(),
  address: text('address').default(''),
  towerId: integer('tower_id')
    .references(() => towers.id)
    .notNull(),
  packageId: integer('package_id')
    .references(() => packages.id)
    .notNull(),
  sasUsername: text('sas_username').unique(),
  sasUserId: text('sas_user_id'),
  monthlyPriceIqd: bigint('monthly_price_iqd', { mode: 'number' }).notNull(),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  endDate: text('end_date').notNull(), // YYYY-MM-DD
  monthsCount: integer('months_count').notNull().default(1),
  totalDueIqd: bigint('total_due_iqd', { mode: 'number' }).notNull().default(0),
  totalPaidIqd: bigint('total_paid_iqd', { mode: 'number' }).notNull().default(0),
  serviceStatus: text('service_status').notNull().default('active'), // active | expiring | expired | suspended | needs_sync
  financialStatus: text('financial_status').notNull().default('unpaid'), // paid | partial | unpaid | overdue
  portalUsername: text('portal_username'),
  portalPasswordHash: text('portal_password_hash'),
  portalEnabled: boolean('portal_enabled').notNull().default(true),
  notes: text('notes').default(''),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Historical & current subscriptions
export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  packageId: integer('package_id')
    .references(() => packages.id)
    .notNull(),
  towerId: integer('tower_id')
    .references(() => towers.id)
    .notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  priceIqd: bigint('price_iqd', { mode: 'number' }).notNull(),
  status: text('status').notNull().default('active'),
  isCurrent: boolean('is_current').notNull().default(true),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Renewal records preserving old and new expiry dates
export const subscriptionRenewals = pgTable('subscription_renewals', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  subscriptionId: integer('subscription_id').references(() => subscriptions.id),
  packageId: integer('package_id')
    .references(() => packages.id)
    .notNull(),
  monthsCount: integer('months_count').notNull().default(1),
  previousEndDate: text('previous_end_date').notNull(),
  newEndDate: text('new_end_date').notNull(),
  renewalAmountIqd: bigint('renewal_amount_iqd', { mode: 'number' }).notNull(),
  paidAmountIqd: bigint('paid_amount_iqd', { mode: 'number' }).notNull().default(0),
  paymentMethod: text('payment_method').default('cash'),
  sasOperationId: integer('sas_operation_id'),
  status: text('status').notNull().default('completed'), // pending | completed | failed
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Immutable financial ledger — never hard delete payments, use reversal entries
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  paymentNumber: text('payment_number').notNull().unique(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  subscriptionId: integer('subscription_id').references(() => subscriptions.id),
  amountIqd: bigint('amount_iqd', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('IQD'),
  paymentMethod: text('payment_method').notNull().default('cash'), // cash | bank_transfer | e_wallet | other
  receiptNumber: text('receipt_number'),
  notes: text('notes').default(''),
  performedByUid: text('performed_by_uid').notNull(),
  isReversed: boolean('is_reversed').notNull().default(false),
  reversedByPaymentId: integer('reversed_by_payment_id'),
  reversalReason: text('reversal_reason'),
  isReversalEntry: boolean('is_reversal_entry').notNull().default(false),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Official immutable PDF/printable receipts
export const receipts = pgTable('receipts', {
  id: serial('id').primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  paymentId: integer('payment_id').references(() => payments.id),
  subscriberNameSnapshot: text('subscriber_name_snapshot').notNull(),
  subscriberNumberSnapshot: text('subscriber_number_snapshot').notNull(),
  phoneSnapshot: text('phone_snapshot').notNull(),
  regionSnapshot: text('region_snapshot').notNull(),
  towerNameSnapshot: text('tower_name_snapshot').notNull(),
  packageNameSnapshot: text('package_name_snapshot').notNull(),
  monthlyPriceIqd: bigint('monthly_price_iqd', { mode: 'number' }).notNull(),
  paidAmountIqd: bigint('paid_amount_iqd', { mode: 'number' }).notNull(),
  remainingAmountIqd: bigint('remaining_amount_iqd', { mode: 'number' }).notNull(),
  paymentType: text('payment_type').notNull(), // full | partial | debt_payment
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  paymentMethod: text('payment_method').notNull(),
  operatorName: text('operator_name').notNull(),
  notes: text('notes').default(''),
  reprintCount: integer('reprint_count').notNull().default(0),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
});

// Tower transfer history
export const subscriberTowerHistory = pgTable('subscriber_tower_history', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  oldTowerId: integer('old_tower_id').references(() => towers.id),
  newTowerId: integer('new_tower_id')
    .references(() => towers.id)
    .notNull(),
  reason: text('reason').default(''),
  sasSyncResult: text('sas_sync_result').default('pending'),
  performedByUid: text('performed_by_uid').notNull(),
  transferredAt: timestamp('transferred_at').defaultNow().notNull(),
});

// Package change history
export const subscriberPackageHistory = pgTable('subscriber_package_history', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  oldPackageId: integer('old_package_id').references(() => packages.id),
  newPackageId: integer('new_package_id')
    .references(() => packages.id)
    .notNull(),
  oldPriceIqd: bigint('old_price_iqd', { mode: 'number' }).notNull(),
  newPriceIqd: bigint('new_price_iqd', { mode: 'number' }).notNull(),
  priceDiffIqd: bigint('price_diff_iqd', { mode: 'number' }).notNull(),
  sasSyncResult: text('sas_sync_result').default('pending'),
  notes: text('notes').default(''),
  performedByUid: text('performed_by_uid').notNull(),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

// Explicit mapping between local subscriber & SAS Radius user
export const sasUsersMapping = pgTable('sas_users_mapping', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull()
    .unique(),
  sasUserId: text('sas_user_id').notNull(),
  sasUsername: text('sas_username').notNull(),
  sasNasId: text('sas_nas_id').default(''),
  sasProfileId: text('sas_profile_id').default(''),
  onlineStatus: text('online_status').default('unknown'), // online | offline | unknown
  lastSasStatus: text('last_sas_status').default('unknown'),
  lastSasExpiry: text('last_sas_expiry').default(''),
  syncConflict: boolean('sync_conflict').notNull().default(false),
  conflictDetails: text('conflict_details').default(''),
  lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
});

export const sasSyncLogs = pgTable('sas_sync_logs', {
  id: serial('id').primaryKey(),
  syncType: text('sync_type').notNull().default('manual'), // manual | scheduled
  status: text('status').notNull().default('success'), // success | partial | failed
  recordsProcessed: integer('records_processed').notNull().default(0),
  conflictsCount: integer('conflicts_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  errorSummary: text('error_summary').default(''),
  performedByUid: text('performed_by_uid').notNull(),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

// Idempotent SAS operation queue
export const sasOperations = pgTable('sas_operations', {
  id: serial('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  subscriberId: integer('subscriber_id').references(() => subscribers.id),
  operationType: text('operation_type').notNull(), // renew | change_package | suspend | reactivate | transfer_nas | sync_user | create_user
  payloadSummary: text('payload_summary').default(''),
  status: text('status').notNull().default('pending'), // pending | success | failed
  errorMessage: text('error_message').default(''),
  retryCount: integer('retry_count').notNull().default(0),
  performedByUid: text('performed_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriberNotes = pgTable('subscriber_notes', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  content: text('content').notNull(),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// WhatsApp Click-to-Chat log (never marked as "sent" unless confirmed via API)
export const whatsappLogs = pgTable('whatsapp_logs', {
  id: serial('id').primaryKey(),
  subscriberId: integer('subscriber_id')
    .references(() => subscribers.id)
    .notNull(),
  phoneUsed: text('phone_used').notNull(),
  messageType: text('message_type').notNull(), // active | expiring | expired | debt | receipt | custom
  messageBody: text('message_body').notNull(),
  status: text('status').notNull().default('opened_click_to_chat'),
  performedByUid: text('performed_by_uid').notNull(),
  openedAt: timestamp('opened_at').defaultNow().notNull(),
});

// Immutable audit log
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  previousValue: text('previous_value').default(''),
  newValue: text('new_value').default(''),
  outcome: text('outcome').notNull().default('success'), // success | failed
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  details: text('details').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  businessName: text('business_name').notNull().default('ABRAZ — الأبرز لخدمات الإنترنت'),
  appShortName: text('app_short_name').notNull().default('ABRAZ'),
  businessTagline: text('business_tagline').notNull().default('إدارة الشبكات والأبراج والاشتراكات'),
  phone: text('phone').notNull().default('07700000000'),
  address: text('address').notNull().default('العراق — بغداد'),
  currency: text('currency').notNull().default('IQD'),
  receiptFooter: text('receipt_footer').notNull().default('شكراً لثقتكم بخدماتنا. هذا الوصل يثبت المبلغ المستلم فعلياً فقط.'),
  sasMode: text('sas_mode').notNull().default('standalone'), // standalone | mock | live
  standaloneBillingMode: boolean('standalone_billing_mode').notNull().default(true),
  requireTwoFactor: boolean('require_two_factor').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
