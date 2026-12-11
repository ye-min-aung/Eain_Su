const fallbackApiUrl = 'http://localhost:3000';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

/** API origin, without a trailing slash. The health route lives at `/health`. */
export const apiBaseUrl = (
  configuredApiUrl && configuredApiUrl.length > 0 ? configuredApiUrl : fallbackApiUrl
).replace(/\/+$/, '');

export type HealthResponse = {
  status: string;
  service: string;
  timestamp: string;
  uptime: number;
};

export class ApiError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export type ApiOptions = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal };

export async function apiRequest<T>(path: `/api/v1/${string}`, options: ApiOptions = {}, token?: string): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 75_000);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as {
        error?: {
          message?: string;
          code?: string;
          details?: { message?: string }[];
        };
      } | null;
      const detail = body?.error?.details?.find((issue) => typeof issue?.message === 'string')?.message;
      throw new ApiError(detail ?? body?.error?.message ?? `The API returned HTTP ${response.status}.`, response.status, body?.error?.code);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError('The server is taking too long to respond. Try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl}/health`, {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new ApiError(`The API returned HTTP ${response.status}.`, response.status);
  }

  return (await response.json()) as HealthResponse;
}
