-- LOCKNET database, version 2.
-- A refund or dispute can reach us before the purchase it is about: Stripe sends charge.refunded and
-- checkout.session.completed independently, and either may arrive first. The refund is kept here by the
-- payment reference (Stripe: the payment intent), so that a purchase recorded later with the same
-- reference is born revoked. It holds a payment id and a time: no personal data, kept like purchases.
CREATE TABLE refund_tombstones (
  platform    TEXT NOT NULL CHECK (platform IN ('apple', 'google', 'stripe')),
  ref         TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (platform, ref)
);
