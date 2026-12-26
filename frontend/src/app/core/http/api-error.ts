import { HttpErrorResponse } from '@angular/common/http';
import { Problem } from '../contracts/api';

/** A failed API request. A status of 0 means that the server could not be reached. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    /** Stable machine-readable code from the server, when it sent one. */
    readonly code: string | null,
    options?: ErrorOptions,
  ) {
    super(`API request failed with status ${String(status)}${code ? ` (${code})` : ''}`, options);
  }

  /** True when retrying later can help: the server is unreachable or a gateway failed. */
  get unavailable(): boolean {
    return this.status === 0 || (this.status >= 502 && this.status <= 504);
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError) return error;
    if (!(error instanceof HttpErrorResponse)) return new ApiError(0, null, { cause: error });
    const body: unknown = error.error;
    return new ApiError(error.status, isProblem(body) ? body.code : null, { cause: error });
  }
}

function isProblem(body: unknown): body is Problem {
  return (
    typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
  );
}
