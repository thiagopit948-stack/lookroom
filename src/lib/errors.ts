export type AppErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'CONFLICT'
  | 'INSUFFICIENT_LOOKCOINS'
  | 'AGE_ELIGIBILITY_RESTRICTED'
  | 'FEATURE_DISABLED'
  | 'INTERNAL_ERROR';

/**
 * Erro de domínio seguro para transporte entre camadas.
 * Nunca expõe detalhes internos de SQL, stacktraces ou segredos ao cliente.
 */
export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly statusCode: number;

  public constructor(code: AppErrorCode, publicMessage: string, statusCode = 400) {
    super(publicMessage);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
