-- Anagrafica Price ID Stripe sul catalogo prodotti (nessun Checkout ancora).
alter table public.products
  add column if not exists stripe_price_id text;

comment on column public.products.stripe_price_id is
  'Stripe Price ID (price_…) for future Checkout; data entry only until payments are wired.';
