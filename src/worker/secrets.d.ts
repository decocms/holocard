interface Env {
  MCP_AUTH_TOKEN?: string;
  RATE_LIMIT_SALT?: string;
  ABACATEPAY_API_KEY?: string;
  ABACATEPAY_WEBHOOK_SECRET?: string;
  OPENROUTER_API_KEY?: string;
  SELLER_NAME?: string;
  SELLER_CNPJ?: string;
  SELLER_CONTACT?: string;
}

declare namespace Cloudflare {
  interface Env {
    MCP_AUTH_TOKEN?: string;
    RATE_LIMIT_SALT?: string;
    ABACATEPAY_API_KEY?: string;
    ABACATEPAY_WEBHOOK_SECRET?: string;
    OPENROUTER_API_KEY?: string;
    SELLER_NAME?: string;
    SELLER_CNPJ?: string;
    SELLER_CONTACT?: string;
  }
}
