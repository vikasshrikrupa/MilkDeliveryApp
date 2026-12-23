/**
 * Global configuration for the Milk Delivery PWA.
 * Toggle USE_MOCK_DATA to false and set API_URL to your deployed
 * Google Apps Script Web App URL when going live.
 */
window.APP_CONFIG = {
  APP_NAME: 'Sangam Milk Farm, Karad',
  TAGLINE: 'Farm-fresh morning milk & dairy, delivered by 7 AM',
  USE_MOCK_DATA: false,
  API_URL: 'https://script.google.com/macros/s/AKfycbyCfcBJV0TgIJHj9GOd0mo3hZO4GfxAelH55GKFSwby-h1m8f2u2U_bhbQlTf6uMcgJgw/exec',

  // Currency & formatting
  CURRENCY: '₹',
  COUNTRY_CODE: '91',

  // Caching & Resilience
  CACHE_TTL_MS: 15 * 60 * 1000, // 15 minutes for Products, Zones, Config
  API_MAX_RETRIES: 3,
  API_RETRY_BASE_MS: 600,

  // Business defaults (overridden by Config sheet when loaded)
  DEFAULT_CUTOFF_TIME: '21:00',
  DEFAULT_DELIVERY_FEE: 15,
  FREE_DELIVERY_ABOVE: 150,
  NEGATIVE_GRACE_LIMIT: -100,
  ADMIN_UPI_ID: 'sangammilk@upi',
  ADMIN_UPI_NAME: 'Sangam Milk Farm, Karad',
  SUPPORT_WHATSAPP: '919876543210'
};
