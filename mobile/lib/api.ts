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

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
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
