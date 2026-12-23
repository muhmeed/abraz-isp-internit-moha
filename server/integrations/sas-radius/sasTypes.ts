export type SasIntegrationMode = 'mock' | 'live';

export interface SasConfigStatus {
  mode: SasIntegrationMode;
  version: string;
  vendor: string;
  baseUrlConfigured: boolean;
  tokenConfigured: boolean;
  httpsEnforced: boolean;
  docsAttached: boolean;
  missingRequirements: string[];
}

export interface SasUserRecord {
  sasUserId: string;
  sasUsername: string;
  sasNasId: string;
  sasProfileId: string;
  status: 'active' | 'expired' | 'suspended';
  onlineStatus: 'online' | 'offline' | 'unknown';
  expiryDate: string; // YYYY-MM-DD
}

export interface SasProfileRecord {
  sasProfileId: string;
  name: string;
  downloadMbps: number;
  uploadMbps: number;
  priceIqd: number;
}

export interface SasNasRecord {
  sasNasId: string;
  name: string;
  ipAddress: string;
}

export interface SasOperationResult<T = Record<string, unknown>> {
  ok: boolean;
  mode: SasIntegrationMode;
  idempotencyKey: string;
  message: string;
  data?: T;
  errorCode?: string;
}
