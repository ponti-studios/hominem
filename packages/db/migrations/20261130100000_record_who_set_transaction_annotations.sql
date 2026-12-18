-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.finance_transactions
  ADD COLUMN IF NOT EXISTS category_set_by text,
  ADD COLUMN IF NOT EXISTS notes_set_by text,
  ADD COLUMN IF NOT EXISTS tags_set_by text;

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS app_finance_transactions_category_set_by_check,
  DROP CONSTRAINT IF EXISTS app_finance_transactions_notes_set_by_check,
  DROP CONSTRAINT IF EXISTS app_finance_transactions_tags_set_by_check,
  ADD CONSTRAINT app_finance_transactions_category_set_by_check
    CHECK (category_set_by IN ('person', 'rule', 'import')),
  ADD CONSTRAINT app_finance_transactions_notes_set_by_check
    CHECK (notes_set_by IN ('person', 'rule', 'import')),
  ADD CONSTRAINT app_finance_transactions_tags_set_by_check
    CHECK (tags_set_by IN ('person', 'rule', 'import'));

UPDATE app.finance_transactions AS t
SET category_set_by = 'person'
FROM app.finance_categories AS c
WHERE c.id = t.category_id
  AND lower(c.name) <> 'uncategorized'
  AND t.category_set_by IS NULL;

UPDATE app.finance_transactions
SET notes_set_by = 'person'
WHERE btrim(coalesce(notes, '')) <> ''
  AND notes_set_by IS NULL;

UPDATE app.finance_transactions AS t
SET tags_set_by = CASE
  WHEN EXISTS (
    SELECT 1
    FROM app.tag_assignments AS a
    WHERE a.entity_table = 'app.finance_transactions'::regclass
      AND a.entity_id = t.id
      AND a.removed_at IS NULL
      AND a.assignment_source IN ('user', 'agent')
  ) THEN 'person'
  ELSE 'import'
END
WHERE t.tags_set_by IS NULL
  AND EXISTS (
    SELECT 1
    FROM app.tag_assignments AS a
    WHERE a.entity_table = 'app.finance_transactions'::regclass
      AND a.entity_id = t.id
      AND a.removed_at IS NULL
  );

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS app_finance_transactions_category_set_by_check,
  DROP CONSTRAINT IF EXISTS app_finance_transactions_notes_set_by_check,
  DROP CONSTRAINT IF EXISTS app_finance_transactions_tags_set_by_check,
  DROP COLUMN IF EXISTS category_set_by,
  DROP COLUMN IF EXISTS notes_set_by,
  DROP COLUMN IF EXISTS tags_set_by;

-- +goose StatementEnd
