-- Anagrafica Price ID Stripe sul catalogo prodotti (nessun Checkout ancora).
alter table public.products
  add column if not exists stripe_price_id text;

alter table public.products
  add column if not exists stripe_price_id_pack4 text;

alter table public.products
  add column if not exists stripe_price_id_pack8 text;

alter table public.products
  add column if not exists stripe_price_id_monthly text;

comment on column public.products.stripe_price_id is
  'Stripe Price ID (price_…) for course/online Checkout; data entry only until payments are wired.';

comment on column public.products.stripe_price_id_pack4 is
  'Stripe Price ID for laboratorio pack of 4 entries.';

comment on column public.products.stripe_price_id_pack8 is
  'Stripe Price ID for laboratorio pack of 8 entries.';

comment on column public.products.stripe_price_id_monthly is
  'Stripe Price ID for laboratorio monthly subscription.';
