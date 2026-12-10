import type { AuthResponse } from '@/types/api';

export function normalizeApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '/api/v1';
  }
  if (trimmed.endsWith('/api/v1')) {
    return trimmed;
  }
  return `${trimmed}/api/v1`;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    request_id?: string;
  };
}

export class ApiError extends Error {
  status: number;
  code: string;
  requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

// Keep access token strictly in memory (never localStorage) per security guidelines.
let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;
let onSessionExpiredHandler: (() => void) | null = null;

export function setOnSessionExpired(handler: (() => void) | null) {
  onSessionExpiredHandler = handler;
}

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export async function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) {
          setAccessToken(null);
          return null;
        }
        const data = (await res.json()) as AuthResponse;
        setAccessToken(data.access_token);
        return data;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit & { skipAuthRefresh?: boolean },
): Promise<T> {
  const execute = async () => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (inMemoryAccessToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
    }

    return fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  };

  let res = await execute();

  if (res.status === 401 && !init?.skipAuthRefresh && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await execute();
    } else {
      onSessionExpiredHandler?.();
    }
  }

  if (!res.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await res.json()) as ApiErrorPayload;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(
      res.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      payload?.error?.message ?? res.statusText,
      payload?.error?.request_id,
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
