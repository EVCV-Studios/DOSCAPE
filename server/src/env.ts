// What the Worker is given: the database, plain settings (the [vars] of wrangler.toml) and secrets
// (`wrangler secret put`). Everything optional is optional on purpose: a Worker with no Stripe
// key simply answers "not configured" to Stripe calls.

export interface Env {
  LOCKNET_DB: D1Database;

  // Plain settings
  /** Browser origins allowed to call the API, comma separated. */
  ALLOWED_ORIGINS: string;
  /** "true" accepts sandbox/test purchases (Apple Sandbox, Stripe test mode, Google test purchases). */
  ACCEPT_TEST_PURCHASES: string;
  APPLE_BUNDLE_ID: string;
  /** Base64 of the DER file AppleRootCA-G3.cer. */
  APPLE_ROOT_CA_G3_BASE64: string;
  GOOGLE_PACKAGE_NAME: string;
  /** JSON object: product id -> Stripe price id. */
  STRIPE_PRICES: string;
  /** Who works out tax at checkout: "none", "stripe_tax" or "managed_payments". With a live key it must be set. See stripe.ts and docs/STRIPE-SETUP.md. */
  STRIPE_TAX_MODE?: string;
  /** The website (default https://playdoscape.com): where the Terms link in Stripe's confirmation box points. */
  SITE_URL?: string;
  /** Optional: the id (bpc_...) of the customer portal configuration `scripts/stripe-setup.ts` made. Empty uses Stripe's default one. */
  STRIPE_PORTAL_CONFIG?: string;
  /** Comma separated product ids that are out now; the Box Set grants these when it is bought. */
  RELEASED_PRODUCTS: string;

  // Secrets
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_RTDN_SECRET?: string;
}

/** Things the Worker takes from the outside world, so tests can replace them. */
export interface Deps {
  now(): number;
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export const realDeps: Deps = {
  now: () => Date.now(),
  fetch: (input, init) => fetch(input, init),
};

/** Everything a request handler is given. */
export interface Ctx {
  env: Env;
  deps: Deps;
  req: Request;
  url: URL;
  /** The caller's address, only ever used (hashed) for rate limits. */
  ip: string;
}
