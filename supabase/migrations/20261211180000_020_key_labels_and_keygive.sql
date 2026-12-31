-- Add typed labels and giveaway licenses without changing existing keys.
BEGIN;

ALTER TABLE public.license_keys
  ADD COLUMN IF NOT EXISTS key_type text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS key_label text NOT NULL DEFAULT 'NORMAL';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'license_keys_key_type_check') THEN
    ALTER TABLE public.license_keys ADD CONSTRAINT license_keys_key_type_check
      CHECK (key_type IN ('standard', 'giveaway'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'license_keys_key_label_check') THEN
    ALTER TABLE public.license_keys ADD CONSTRAINT license_keys_key_label_check
      CHECK (key_label IN ('NORMAL', 'VIP', 'TEST', 'BETA', 'TRANSFER', 'KEYGIVE'));
  END IF;
END $$;

UPDATE public.license_keys SET key_label = 'KEYGIVE' WHERE key_type = 'giveaway';

CREATE TABLE IF NOT EXISTS public.license_key_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL REFERENCES public.license_keys(id) ON DELETE CASCADE,
  from_product_ids text[] NOT NULL,
  to_product_ids text[] NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT license_key_transfers_from_nonempty CHECK (cardinality(from_product_ids) > 0),
  CONSTRAINT license_key_transfers_to_nonempty CHECK (cardinality(to_product_ids) > 0)
);

CREATE INDEX IF NOT EXISTS idx_license_key_transfers_license_created
  ON public.license_key_transfers (license_id, created_at DESC);
ALTER TABLE public.license_key_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.license_key_transfers FROM anon, authenticated;

COMMIT;
