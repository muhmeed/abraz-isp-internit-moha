import { getSasConfigStatus, getSasIntegrationMode } from './sasAuth.ts';
import { SasIntegrationError } from './sasErrors.ts';
import type { SasOperationResult } from './sasTypes.ts';

/**
 * Central SAS Radius v4.60.0 Adapter Client.
 * IMPORTANT: No API endpoints or HTTP payloads are guessed or fabricated here.
 * In `mock` mode (default until official v4.60.0 API documentation is provided),
 * operations execute through a deterministic safe simulator so the rest of ABRAZ
 * can be tested without touching any live subscribers.
 * In `live` mode, requests are blocked explicitly with SAS_DOCS_REQUIRED until
 * verified official endpoints are registered.
 */
export class SasClient {
  public readonly mode = getSasIntegrationMode();

  public getStatus() {
    return getSasConfigStatus();
  }

  public assertLiveContractReady(): void {
    const status = this.getStatus();
    if (!status.httpsEnforced) {
      throw new SasIntegrationError('رابط SAS يجب أن يبدأ بـ https:// فقط.', 'SAS_INSECURE_URL', false);
    }
    if (this.mode === 'live') {
      throw new SasIntegrationError(
        'الربط المباشر غير مفعّل لأن وثائق API الرسمية لإصدار SAS Radius v4.60.0 غير مضافة بعد.',
        'SAS_DOCS_REQUIRED',
        false,
      );
    }
  }

  public async executeMockSafe<T>(
    idempotencyKey: string,
    description: string,
    factory: () => T,
    simulateFailure = false,
  ): Promise<SasOperationResult<T>> {
    this.assertLiveContractReady();
    if (simulateFailure) {
      return {
        ok: false,
        mode: this.mode,
        idempotencyKey,
        errorCode: 'MOCK_SIMULATED_TIMEOUT',
        message: 'فشلت محاكاة الاتصال بخادم SAS Radius (اختبار حالة الفشل). لم تتغير حالة الخدمة محلياً.',
      };
    }
    return {
      ok: true,
      mode: this.mode,
      idempotencyKey,
      message: `${description} (عبر محوّل المحاكاة الآمن — بانتظار وثائق API الرسمية).`,
      data: factory(),
    };
  }
}

export const sasClient = new SasClient();
