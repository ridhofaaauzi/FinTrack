import { describe, expect, it } from 'vitest';
import { ApiError, getAccessToken, setAccessToken } from './api-client';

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
