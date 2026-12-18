-- +goose Up
-- +goose StatementBegin
CREATE TABLE app.finance_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 100,
  match_mode text NOT NULL DEFAULT 'contains'
    CHECK (match_mode IN ('exact', 'contains', 'regex')),
  match_pattern text NOT NULL CHECK (length(btrim(match_pattern)) > 0),
  action_category_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_rules_category_owner_fk
    FOREIGN KEY (action_category_id, user_id)
    REFERENCES app.finance_categories(id, user_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX finance_rules_user_name_key ON app.finance_rules (user_id, lower(name));
CREATE INDEX finance_rules_action_category_idx ON app.finance_rules (action_category_id);
CREATE INDEX finance_rules_user_enabled_idx ON app.finance_rules (user_id, enabled, priority);

CREATE TRIGGER finance_rules_set_updated_at
  BEFORE UPDATE ON app.finance_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_snake();

ALTER TABLE app.finance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.finance_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY finance_rules_owner_policy ON app.finance_rules
  FOR ALL USING (auth.is_service_role() OR user_id = auth.current_user_id())
  WITH CHECK (auth.is_service_role() OR user_id = auth.current_user_id());

ALTER TABLE app.tag_assignments
  DROP CONSTRAINT app_tag_assignments_assignment_source_check,
  ADD CONSTRAINT app_tag_assignments_assignment_source_check CHECK (
    assignment_source IN ('user', 'agent', 'import', 'rule', 'merge')
  );
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
UPDATE app.tag_assignments
  SET assignment_source = 'user'
  WHERE assignment_source = 'merge';

ALTER TABLE app.tag_assignments
  DROP CONSTRAINT app_tag_assignments_assignment_source_check,
  ADD CONSTRAINT app_tag_assignments_assignment_source_check CHECK (
    assignment_source IN ('user', 'agent', 'import', 'rule')
  );

DROP TABLE IF EXISTS app.finance_rules;
-- +goose StatementEnd
