interface Env {
  MCP_AUTH_TOKEN?: string;
  RATE_LIMIT_SALT?: string;
  ABACATEPAY_API_KEY?: string;
  ABACATEPAY_WEBHOOK_SECRET?: string;
}

declare namespace Cloudflare {
  interface Env {
    MCP_AUTH_TOKEN?: string;
    RATE_LIMIT_SALT?: string;
    ABACATEPAY_API_KEY?: string;
    ABACATEPAY_WEBHOOK_SECRET?: string;
  }
}
