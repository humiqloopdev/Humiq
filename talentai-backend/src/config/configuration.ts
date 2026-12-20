// Central, typed access to all runtime configuration. Every value is env-driven
// so endpoints (prefix, version, CORS, upload limits, AI defaults, fees) can be
// reconfigured per environment without touching code.
export default () => ({
  port: parseInt(process.env.PORT || '4000', 10),
  apiPrefix: process.env.API_PREFIX || 'api',
  apiVersion: process.env.API_VERSION || 'v1',
  // Public address of the web app; used to build the interview links that go into invitation emails.
  // No built-in addresses: set these in .env (development) or the server environment (production).
  frontendUrl: (process.env.FRONTEND_URL || '').replace(/\/+$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),

  database: {
    url: process.env.DATABASE_URL,
  },

  auth: {
    secret: process.env.AUTH_SECRET,
    url: process.env.AUTH_URL || '',
    trustHost: (process.env.AUTH_TRUST_HOST || 'true') === 'true',
  },

  uploads: {
    dir: process.env.FILE_UPLOAD_DIR || './uploads',
    resumeMaxSizeMb: parseInt(process.env.RESUME_MAX_SIZE_MB || '5', 10),
  },

  ai: {
    defaultProvider: process.env.DEFAULT_LLM_PROVIDER || 'gemini',
    defaultModel: process.env.DEFAULT_LLM_MODEL || 'gemini-3.1-flash-lite',
    defaultEndpoint: process.env.DEFAULT_LLM_ENDPOINT || 'https://generativelanguage.googleapis.com',
    defaultApiKey: process.env.DEFAULT_LLM_API_KEY || '',
  },

  payroll: {
    platformFeePercent: parseFloat(process.env.PLATFORM_FEE_PERCENT || '10'),
    paymentProvider: process.env.PAYMENT_PROVIDER || 'none',
    paymentProviderApiKey: process.env.PAYMENT_PROVIDER_API_KEY || '',
  },
});
