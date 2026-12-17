-- A subscription can renew under many payment intents. Keep the paid periods
-- independent of checkout so invoice and refund events can arrive first.
CREATE TABLE stripe_payments (
  subscription_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  intent TEXT NOT NULL,
  period_end INTEGER NOT NULL,
  PRIMARY KEY (subscription_id, invoice_id, intent)
);
CREATE INDEX stripe_payments_intent ON stripe_payments(intent);
