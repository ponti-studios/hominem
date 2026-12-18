-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.uuidv7()
RETURNS uuid
AS $$
DECLARE
  timestamp_ms bigint;
  timestamp_parts text;
  random_parts text;
BEGIN
  timestamp_ms := (EXTRACT(EPOCH FROM now()) * 1000)::bigint;

  timestamp_parts := LPAD(TO_HEX(timestamp_ms), 12, '0');

  random_parts := ENCODE(gen_random_bytes(10), 'hex');

  RETURN (
    SUBSTRING(timestamp_parts, 1, 8) || '-' ||
    SUBSTRING(timestamp_parts, 9, 4) || '-' ||
    '7' || SUBSTRING(random_parts, 2, 3) || '-' ||
    '8' || SUBSTRING(random_parts, 5, 3) || '-' ||
    SUBSTRING(random_parts, 8, 12)
  )::uuid;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION IF EXISTS public.uuidv7();
