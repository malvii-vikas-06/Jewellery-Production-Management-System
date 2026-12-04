const CONFIG = {
  API_BASE_URL: window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1')
    ? `${window.location.origin}/api`
    : '/api',
  DEFAULT_PURITY: 92.0,
  APP_NAME: 'Shree Sarthi Jewels',
  POLL_INTERVAL_MS: 30000 // 30 seconds auto-refresh
};
