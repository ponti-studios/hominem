-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.places
  ADD COLUMN google_maps_id text,
  ADD COLUMN description text,
  ADD COLUMN image_url text,
  ADD COLUMN photos jsonb,
  ADD COLUMN types jsonb,
  ADD COLUMN rating numeric(2, 1),
  ADD COLUMN price_level smallint,
  ADD COLUMN business_status text,
  ADD COLUMN opening_hours text,
  ADD COLUMN website_uri text,
  ADD COLUMN phone_number text;

ALTER TABLE app.places
  ADD CONSTRAINT app_places_photos_array CHECK (photos IS NULL OR jsonb_typeof(photos) = 'array'),
  ADD CONSTRAINT app_places_types_array CHECK (types IS NULL OR jsonb_typeof(types) = 'array');

CREATE UNIQUE INDEX app_places_owner_google_maps_id_idx
  ON app.places (owner_userId, google_maps_id)
  WHERE google_maps_id IS NOT NULL;

ALTER TABLE app.place_visits
  ADD COLUMN title text,
  ADD COLUMN description text,
  ADD COLUMN visit_rating smallint CHECK (visit_rating BETWEEN 1 AND 5),
  ADD COLUMN visit_review text,
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN people text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN updatedat timestamptz NOT NULL DEFAULT now();

CREATE TRIGGER app_place_visits_set_updated_at
  BEFORE UPDATE ON app.place_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE app.place_lists (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  description text,
  is_public boolean NOT NULL DEFAULT false,
  createdAt timestamptz NOT NULL DEFAULT now(),
  updatedAt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_place_lists_owner_idx ON app.place_lists (owner_userId);
CREATE TRIGGER app_place_lists_set_updated_at
  BEFORE UPDATE ON app.place_lists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE app.place_list_items (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  list_id uuid NOT NULL REFERENCES app.place_lists(id) ON DELETE CASCADE,
  place_id uuid NOT NULL REFERENCES app.places(id) ON DELETE CASCADE,
  description text,
  added_by_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  createdAt timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, place_id)
);
CREATE INDEX app_place_list_items_list_idx ON app.place_list_items (list_id);
CREATE INDEX app_place_list_items_place_idx ON app.place_list_items (place_id);

CREATE TABLE app.place_list_collaborators (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  list_id uuid NOT NULL REFERENCES app.place_lists(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  createdAt timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, user_id)
);
CREATE INDEX app_place_list_collaborators_user_idx ON app.place_list_collaborators (user_id);

CREATE TABLE app.place_list_invites (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  list_id uuid NOT NULL REFERENCES app.place_lists(id) ON DELETE CASCADE,
  inviting_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  invited_userId text REFERENCES "user"(id) ON DELETE SET NULL,
  invited_email text NOT NULL,
  token text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  createdAt timestamptz NOT NULL DEFAULT now(),
  updatedAt timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, invited_email)
);
CREATE INDEX app_place_list_invites_list_idx ON app.place_list_invites (list_id);
CREATE INDEX app_place_list_invites_invited_email_idx
  ON app.place_list_invites (lower(invited_email));
CREATE INDEX app_place_list_invites_invited_user_idx ON app.place_list_invites (invited_userId);
CREATE TRIGGER app_place_list_invites_set_updated_at
  BEFORE UPDATE ON app.place_list_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.place_list_invites;
DROP TABLE IF EXISTS app.place_list_collaborators;
DROP TABLE IF EXISTS app.place_list_items;
DROP TABLE IF EXISTS app.place_lists;

DROP TRIGGER IF EXISTS app_place_visits_set_updated_at ON app.place_visits;
ALTER TABLE app.place_visits
  DROP COLUMN IF EXISTS people,
  DROP COLUMN IF EXISTS tags,
  DROP COLUMN IF EXISTS visit_review,
  DROP COLUMN IF EXISTS visit_rating,
  DROP COLUMN IF EXISTS description,
  DROP COLUMN IF EXISTS title,
  DROP COLUMN IF EXISTS updatedat;

DROP INDEX IF EXISTS app.app_places_owner_google_maps_id_idx;
ALTER TABLE app.places
  DROP CONSTRAINT IF EXISTS app_places_types_array,
  DROP CONSTRAINT IF EXISTS app_places_photos_array,
  DROP COLUMN IF EXISTS phone_number,
  DROP COLUMN IF EXISTS website_uri,
  DROP COLUMN IF EXISTS opening_hours,
  DROP COLUMN IF EXISTS business_status,
  DROP COLUMN IF EXISTS price_level,
  DROP COLUMN IF EXISTS rating,
  DROP COLUMN IF EXISTS types,
  DROP COLUMN IF EXISTS photos,
  DROP COLUMN IF EXISTS image_url,
  DROP COLUMN IF EXISTS description,
  DROP COLUMN IF EXISTS google_maps_id;
-- +goose StatementEnd
