-- +goose Up
-- +goose StatementBegin

UPDATE app.career_applications
SET salary_expectation = ROUND(salary_expectation / 100.0)::integer
WHERE salary_expectation IS NOT NULL;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

UPDATE app.career_applications
SET salary_expectation = salary_expectation * 100
WHERE salary_expectation IS NOT NULL;

-- +goose StatementEnd
