import type { SasConfigStatus, SasIntegrationMode } from './sasTypes.ts';

export function getSasIntegrationMode(): SasIntegrationMode {
  const mode = (process.env['SAS_INTEGRATION_MODE'] ?? 'mock').trim().toLowerCase();
  return mode === 'live' ? 'live' : 'mock';
}

/**
 * Returns non-secret configuration readiness status.
 * NEVER returns tokens, passwords, or private headers.
 */
export function getSasConfigStatus(): SasConfigStatus {
  const mode = getSasIntegrationMode();
  const baseUrl = (process.env['SAS_BASE_URL'] ?? '').trim();
  const token = (process.env['SAS_API_TOKEN'] ?? '').trim();
  const httpsEnforced = !baseUrl || baseUrl.startsWith('https://');
  const docsAttached = false;

  const missingRequirements: string[] = [];
  if (!baseUrl) missingRequirements.push('رابط لوحة SAS Radius (SAS_BASE_URL) مع بروتوكول HTTPS');
  if (!token) missingRequirements.push('رمز API الرسمي (SAS_API_TOKEN) في متغيرات البيئة');
  if (!docsAttached) {
    missingRequirements.push('وثائق API الرسمية لإصدار v4.60.0 (المسارات الدقيقة وطريقة المصادقة وPayloads)');
  }

  return {
    mode,
    version: 'v4.60.0',
    vendor: 'Snono Systems Ltd',
    baseUrlConfigured: Boolean(baseUrl),
    tokenConfigured: Boolean(token),
    httpsEnforced,
    docsAttached,
    missingRequirements,
  };
}
