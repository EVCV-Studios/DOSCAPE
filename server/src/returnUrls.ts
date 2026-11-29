// Where Stripe sends the player back to after Checkout. This is half of a contract with the game
// (src/billing/stripe.ts, handleReturn reads it), so it lives alone in a file with no imports of its
// own: the game's tests load it to prove that the address built here is one the game understands.
//
//   success:  <returnUrl>?checkout=success&product=<id>&session_id={CHECKOUT_SESSION_ID}
//   cancel:   <returnUrl>?checkout=cancel
//
// `{CHECKOUT_SESSION_ID}` is Stripe's own template: Stripe swaps it for the session id (cs_...) when
// it redirects. It has to reach Stripe with the braces as they are, so it is added by hand: a URL
// builder would turn them into %7B and %7D and Stripe would send that text back as it is.

/** The text Stripe replaces with the Checkout Session id. */
export const SESSION_TEMPLATE = '{CHECKOUT_SESSION_ID}';

/** The query keys of the contract. */
export const RETURN_KEYS = { state: 'checkout', session: 'session_id', product: 'product' } as const;

export interface ReturnUrls { success: string; cancel: string }

/** The two addresses to give Stripe for a player who is to come back to `ret` (an address the caller has already checked). */
export function checkoutReturnUrls(ret: URL, productId: string): ReturnUrls {
  const base = new URL(ret.toString());
  for (const k of Object.values(RETURN_KEYS)) base.searchParams.delete(k); // ours, not the page's: never twice
  const hash = base.hash;
  base.hash = '';
  const page = base.toString();
  const join = base.search ? '&' : '?';
  return {
    success: `${page}${join}${RETURN_KEYS.state}=success&${RETURN_KEYS.product}=${encodeURIComponent(productId)}&${RETURN_KEYS.session}=${SESSION_TEMPLATE}${hash}`,
    cancel: `${page}${join}${RETURN_KEYS.state}=cancel${hash}`,
  };
}
