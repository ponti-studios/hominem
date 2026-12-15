-- Health domain (see docs/tasks/health-domain.md): symptoms, visits, and the
-- shared kitchen. Replaces the retired standalone Health app's SQLCipher +
-- Supabase storage. Kitchen apply semantics (idempotent operations keyed by
-- a client UUID, meal deduct/undo) port from the Supabase SQL.

-- +goose Up
-- +goose StatementBegin
CREATE TABLE app.health_symptoms (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description text,
  pain_level integer CHECK (pain_level BETWEEN 1 AND 10),
  notes text,
  resolved_at timestamptz,
  createdAt timestamptz NOT NULL DEFAULT now(),
  updatedAt timestamptz NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE app.health_appointments (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  doctor_name text NOT NULL CHECK (length(btrim(doctor_name)) BETWEEN 1 AND 200),
  specialty text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  visit_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'cancelled')),
  notes text,
  createdAt timestamptz NOT NULL DEFAULT now(),
  updatedAt timestamptz NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE app.health_kitchen_stock (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  name_key text NOT NULL,
  unit text NOT NULL CHECK (unit IN ('g', 'ml', 'each', 'packs')),
  quantity numeric(15,3) NOT NULL CHECK (quantity BETWEEN 0 AND 1000000000),
  CONSTRAINT health_kitchen_whole_unless_packs CHECK (unit = 'packs' OR trunc(quantity) = quantity),
  UNIQUE (owner_userId, name_key)
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE app.health_kitchen_operations (
  id uuid PRIMARY KEY,
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  request jsonb NOT NULL,
  createdAt timestamptz NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE app.health_kitchen_meals (
  id text PRIMARY KEY,
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  label text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  operation_id uuid UNIQUE REFERENCES app.health_kitchen_operations(id) ON DELETE CASCADE,
  undone boolean NOT NULL DEFAULT false
);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE app.health_kitchen_meal_entries (
  meal_id text NOT NULL REFERENCES app.health_kitchen_meals(id) ON DELETE CASCADE,
  line integer NOT NULL,
  stock_id bigint REFERENCES app.health_kitchen_stock(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  amount numeric(15,3),
  unit text,
  PRIMARY KEY (meal_id, line)
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS health_symptoms_owner_created_idx ON app.health_symptoms (owner_userId, createdAt DESC);
CREATE INDEX IF NOT EXISTS health_appointments_owner_visit_idx ON app.health_appointments (owner_userId, visit_at);
CREATE INDEX IF NOT EXISTS health_kitchen_stock_owner_idx ON app.health_kitchen_stock (owner_userId, name_key);
CREATE INDEX IF NOT EXISTS health_kitchen_meals_owner_at_idx ON app.health_kitchen_meals (owner_userId, at DESC);

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_kitchen_meal_entries CASCADE;
-- +goose StatementEnd
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_kitchen_meals CASCADE;
-- +goose StatementEnd
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_kitchen_operations CASCADE;
-- +goose StatementEnd
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_kitchen_stock CASCADE;
-- +goose StatementEnd
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_appointments CASCADE;
-- +goose StatementEnd
-- +goose StatementBegin
DROP TABLE IF EXISTS app.health_symptoms CASCADE;
-- +goose StatementEnd
