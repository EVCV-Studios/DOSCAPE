// The parameters of a Stripe Checkout Session, built in one place and with no imports of its own, so that the Worker
// (stripe.ts, POST /v1/stripe/checkout) and `scripts/stripe-setup.ts --check` send Stripe exactly the same thing:
// the check then proves what the shop will really ask for (a missing Terms of Service URL, Managed Payments not approved...).

/**
 * Who works out the tax (STRIPE_TAX_MODE):
 *   none              prices are final and Stripe calculates nothing (an explicit choice: right only where you owe no VAT)
 *   stripe_tax        Checkout is told to calculate tax with Stripe Tax (you must have set up Stripe Tax and your registrations)
 *   managed_payments  Stripe is the merchant of record and handles tax, invoices and disputes (docs/STRIPE-SETUP.md)
 */
export type TaxMode = 'none' | 'stripe_tax' | 'managed_payments';
export const TAX_MODES: readonly TaxMode[] = ['none', 'stripe_tax', 'managed_payments'];

/** Where the Terms live, for the link in the checkout's confirmation box. Fixed by the Worker's SITE_URL, never taken from a request. */
export const DEFAULT_SITE_URL = 'https://playdoscape.com';
export const termsUrl = (siteUrl: string): string => new URL('/legal/terms-of-service', siteUrl).toString();

export interface CheckoutInput {
  productId: string;
  subscription: boolean;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  /** The LOCKNET account, if the buyer is signed in. */
  accountId: string | null;
  taxMode: TaxMode;
  termsUrl: string;
}

export function checkoutForm(i: CheckoutInput): URLSearchParams {
  const form = new URLSearchParams();
  form.set('mode', i.subscription ? 'subscription' : 'payment');
  form.set('line_items[0][price]', i.priceId);
  form.set('line_items[0][quantity]', '1');
  form.set('success_url', i.successUrl);
  form.set('cancel_url', i.cancelUrl);
  form.set('metadata[productId]', i.productId);
  if (i.accountId) { form.set('metadata[accountId]', i.accountId); form.set('client_reference_id', i.accountId); }
  // The same ids on the payment and the subscription, so the Stripe dashboard shows what was bought without opening the session.
  const carried = i.subscription ? 'subscription_data' : 'payment_intent_data';
  form.set(`${carried}[metadata][productId]`, i.productId);
  if (i.accountId) form.set(`${carried}[metadata][accountId]`, i.accountId);

  if (i.taxMode === 'managed_payments') {
    form.set('managed_payments[enabled]', 'true'); // Stripe is the seller: it collects tax and shows its own terms (custom text is not allowed)
  } else {
    if (i.taxMode === 'stripe_tax') form.set('automatic_tax[enabled]', 'true');
    // The UK rule for digital content (Consumer Contracts Regulations): the buyer asks for it straight away and accepts losing the
    // 14-day right to cancel. docs/STRIPE-SETUP.md: the Terms of Service URL must be set in Stripe's public details for this to work.
    form.set('consent_collection[terms_of_service]', 'required');
    form.set('custom_text[terms_of_service_acceptance][message]',
      `I want my order delivered straight away, and I understand that I lose my right to cancel once it is delivered. I agree to the [Terms of Service](${i.termsUrl}).`);
  }
  return form;
}
