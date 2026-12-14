/**
 * Isolated platform mode boundary for Test/Dev Mode vs Live Callex production mode.
 * To strip Test/Dev Mode completely for production, set ENABLE_SIGNUP_TEST_MODE = false
 * and optionally remove the guarded block in RegisterPage.tsx.
 */
export const PLATFORM_MODE_CONFIG = {
  ENABLE_SIGNUP_TEST_MODE: false,
  DEFAULT_ACCOUNT_MODE: 'live' as 'live' | 'test',
  CALLEX_PROXY_STATUS_URL: '/api/exchange/status',
  CALLEX_PROXY_SUMMARY_URL: '/api/exchange/user-summary',
  CALLEX_PROXY_BATCH_SYNC_URL: '/api/exchange/sync-users',
} as const;

export type AccountMode = 'live' | 'test';
