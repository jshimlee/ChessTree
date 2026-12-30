import type { ErrorCode } from '../../shared/api.ts';

const statuses: Record<ErrorCode, number> = {
  'bad-position': 400,
  'game-over': 422,
  'token-missing': 503,
  'token-rejected': 503,
  'rate-limited': 503,
  unreachable: 503,
  'engine-failed': 503,
};

/** A failure the user should be told about. */
export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
    this.status = statuses[code];
  }
}
