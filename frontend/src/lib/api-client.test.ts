import { describe, expect, it } from 'vitest';
import { ApiError, getAccessToken, normalizeApiBaseUrl, setAccessToken } from './api-client';

describe('normalizeApiBaseUrl', () => {
  it('appends /api/v1 when given a bare Render origin', () => {
    expect(normalizeApiBaseUrl('https://fintrack-api.onrender.com')).toBe(
      'https://fintrack-api.onrender.com/api/v1',
    );
    expect(normalizeApiBaseUrl('https://fintrack-api.onrender.com/')).toBe(
      'https://fintrack-api.onrender.com/api/v1',
    );
  });

  it('preserves /api/v1 when already present and falls back to /api/v1', () => {
    expect(normalizeApiBaseUrl('https://fintrack-api.onrender.com/api/v1/')).toBe(
      'https://fintrack-api.onrender.com/api/v1',
    );
    expect(normalizeApiBaseUrl('')).toBe('/api/v1');
    expect(normalizeApiBaseUrl(undefined)).toBe('/api/v1');
  });
});

describe('api-client token storage', () => {
  it('stores access token strictly in memory', () => {
    setAccessToken(null);
    expect(getAccessToken()).toBeNull();

    setAccessToken('jwt.token.example');
    expect(getAccessToken()).toBe('jwt.token.example');

    setAccessToken(null);
    expect(getAccessToken()).toBeNull();
  });

  it('preserves structured metadata on ApiError', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'amount must be positive', 'req_123');
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.message).toBe('amount must be positive');
    expect(err.requestId).toBe('req_123');
  });
});
