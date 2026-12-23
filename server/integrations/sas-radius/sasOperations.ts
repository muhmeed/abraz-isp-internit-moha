import { sasClient } from './sasClient.ts';
import type { SasNasRecord, SasOperationResult, SasProfileRecord, SasUserRecord } from './sasTypes.ts';

export async function fetchSasProfiles(idempotencyKey: string): Promise<SasOperationResult<SasProfileRecord[]>> {
  return sasClient.executeMockSafe(idempotencyKey, 'تم جلب قائمة باقات SAS', () => [
    { sasProfileId: 'SAS-PROF-101', name: 'Bronze-15M', downloadMbps: 15, uploadMbps: 5, priceIqd: 25000 },
    { sasProfileId: 'SAS-PROF-102', name: 'Silver-30M', downloadMbps: 30, uploadMbps: 10, priceIqd: 35000 },
    { sasProfileId: 'SAS-PROF-103', name: 'Gold-50M', downloadMbps: 50, uploadMbps: 20, priceIqd: 50000 },
    { sasProfileId: 'SAS-PROF-104', name: 'Fiber-100M', downloadMbps: 100, uploadMbps: 50, priceIqd: 75000 },
  ]);
}

export async function fetchSasNasList(idempotencyKey: string): Promise<SasOperationResult<SasNasRecord[]>> {
  return sasClient.executeMockSafe(idempotencyKey, 'تم جلب أجهزة NAS من SAS', () => [
    { sasNasId: 'NAS-01', name: 'MikroTik-Mansour-01', ipAddress: '10.10.1.1' },
    { sasNasId: 'NAS-02', name: 'MikroTik-Karrada-02', ipAddress: '10.10.2.1' },
    { sasNasId: 'NAS-03', name: 'MikroTik-Adhamiyah-03', ipAddress: '10.10.3.1' },
  ]);
}

export async function fetchSasUsers(idempotencyKey: string): Promise<SasOperationResult<SasUserRecord[]>> {
  return sasClient.executeMockSafe(idempotencyKey, 'تمت قراءة حالات المشتركين من SAS', () => []);
}

export async function renewSasSubscription(params: {
  idempotencyKey: string;
  sasUsername: string;
  sasProfileId?: string;
  newEndDate: string;
  simulateFailure?: boolean;
}): Promise<SasOperationResult<{ sasUsername: string; confirmedEndDate: string }>> {
  return sasClient.executeMockSafe(
    params.idempotencyKey,
    `تم تأكيد تجديد الاشتراك للمستخدم ${params.sasUsername}`,
    () => ({ sasUsername: params.sasUsername, confirmedEndDate: params.newEndDate }),
    params.simulateFailure,
  );
}

export async function changeSasUserProfile(params: {
  idempotencyKey: string;
  sasUsername: string;
  newProfileId: string;
}): Promise<SasOperationResult<{ sasUsername: string; newProfileId: string }>> {
  return sasClient.executeMockSafe(
    params.idempotencyKey,
    `تم تغيير باقة المستخدم ${params.sasUsername} إلى ${params.newProfileId}`,
    () => ({ sasUsername: params.sasUsername, newProfileId: params.newProfileId }),
  );
}

export async function toggleSasUserState(params: {
  idempotencyKey: string;
  sasUsername: string;
  enabled: boolean;
}): Promise<SasOperationResult<{ sasUsername: string; status: 'active' | 'suspended' }>> {
  return sasClient.executeMockSafe(
    params.idempotencyKey,
    params.enabled ? `تمت إعادة تفعيل ${params.sasUsername}` : `تم إيقاف ${params.sasUsername}`,
    () => ({ sasUsername: params.sasUsername, status: params.enabled ? 'active' : 'suspended' }),
  );
}

export async function transferSasUserNas(params: {
  idempotencyKey: string;
  sasUsername: string;
  newNasId: string;
}): Promise<SasOperationResult<{ sasUsername: string; newNasId: string }>> {
  return sasClient.executeMockSafe(
    params.idempotencyKey,
    `تم تحديث ارتباط NAS للمستخدم ${params.sasUsername}`,
    () => ({ sasUsername: params.sasUsername, newNasId: params.newNasId }),
  );
}
