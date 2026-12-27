interface Env {
  MCP_AUTH_TOKEN?: string;
  RATE_LIMIT_SALT?: string;
  ABACATEPAY_API_KEY?: string;
  ABACATEPAY_WEBHOOK_SECRET?: string;
  OPENROUTER_API_KEY?: string;
  /** Local runs only: a stand-in for OpenRouter that replays saved answers. */
  OPENROUTER_BASE_URL?: string;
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
    OPENROUTER_BASE_URL?: string;
    SELLER_NAME?: string;
    SELLER_CNPJ?: string;
    SELLER_CONTACT?: string;
  }
}
