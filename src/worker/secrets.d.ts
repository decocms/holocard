interface Env {
  MCP_AUTH_TOKEN?: string;
  RATE_LIMIT_SALT?: string;
  TYXTER_API_KEY?: string;
  TYXTER_WEBHOOK_SECRET?: string;
  WHATSAPP_HASH_SECRET?: string;
}

declare namespace Cloudflare {
  interface Env {
    MCP_AUTH_TOKEN?: string;
    RATE_LIMIT_SALT?: string;
    TYXTER_API_KEY?: string;
    TYXTER_WEBHOOK_SECRET?: string;
    WHATSAPP_HASH_SECRET?: string;
  }
}
