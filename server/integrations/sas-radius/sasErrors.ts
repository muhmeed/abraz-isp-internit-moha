export class SasIntegrationError extends Error {
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(message: string, code = 'SAS_ERROR', retryable = false) {
    super(message);
    this.name = 'SasIntegrationError';
    this.code = code;
    this.retryable = retryable;
  }
}

export function toArabicSasError(error: unknown): string {
  if (error instanceof SasIntegrationError) {
    switch (error.code) {
      case 'SAS_DOCS_REQUIRED':
        return 'لم يتم تفعيل الاتصال الحي بـ SAS بعد؛ يرجى توفير رابط الخادم ووثائق API الرسمية لإصدار v4.60.0 في إعدادات البيئة.';
      case 'SAS_TIMEOUT':
        return 'انتهت مهلة الاتصال بخادم SAS Radius. يرجى التحقق من حالة الشبكة وإعادة المحاولة.';
      case 'SAS_INSECURE_URL':
        return 'يجب أن يستخدم رابط SAS بروتوكول HTTPS الآمن فقط.';
      default:
        return error.message;
    }
  }
  return 'تعذر تنفيذ العملية في SAS Radius. لم يتم تعديل حالة المشترك محلياً بشكل مضلل.';
}
