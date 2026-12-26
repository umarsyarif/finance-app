export default {
  redisCacheExpiresIn: 43200, // 30 days in minutes
  refreshTokenExpiresIn: 43200, // 30 days in minutes
  accessTokenExpiresIn: 120, // 2 hours in minutes
  origin: 'http://localhost:5173',
  // AI capture: empty key disables the capture endpoints (503)
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite,gemini-3.1-flash-lite',
  // Optional OpenAI-compatible router (base URL ending in /v1), asked before Gemini; empty = off
  aiRouterUrl: '',
  aiRouterKey: '',
  aiRouterTextModel: 'finance-text',
  aiRouterImageModel: 'finance-image',
  // Asset sync secrets (AES-256-GCM key, base64 32 bytes); empty = asset sync disabled
  assetsEncryptionKey: '',
  vapidPublicKey: '',
  vapidPrivateKey: '',
  vapidSubject: '',
};
