# Database access

`packages/db` is server-only. Client applications must use the API or RPC; they
must not connect to PostgreSQL directly. This guide covers local development,
tests, and read-only production inspection. For schema changes, repository work,
or production writes, follow the [`hominem-database` skill](../.agents/skills/hominem-database/SKILL.md).

## Local development and tests

The local development database listens on `127.0.0.1:5434` and the test database
on `127.0.0.1:4433`. The checked-in development credentials are for local use
only:

```bash
psql 'postgresql://postgres:postgres@127.0.0.1:5434/hominem'
psql "$(just db test-url)"
```

Each checkout has its own test database, so two checkouts can run tests at the
same time. Test suites create and migrate it themselves. GitHub Actions uses
`hominem-test`. See [`database-url.ts`](../packages/db/src/test/database-url.ts).
A deleted checkout leaves its database behind.

Set `DATABASE_URL` explicitly when running database commands or code that reads
it. Use the test URL for tests; never point a test at development or production.
The `just db` recipes are the repository command interface:

```bash
export DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5434/hominem'
just db status
just db migrate
just db codegen
just db status test
```

`just db migrate test` selects the test database. Do not rely on a fallback URL
when running codegen, migrations, or tests. The actual local databases must be
running before connecting; see the [development runbook](../.agents/skills/hominem-development/SKILL.md)
for service startup and worktree setup.

## Production read-only inspection

Production PostgreSQL is a private Fly service. Its app, region, volume, and
private hostname are maintained in the private Notion production reference and
GitHub `Production` environment. They are not
resolvable from a local machine. Use a temporary `fly proxy` instead of
trying to connect to it directly. Set `FLY_DB_APP_NAME` from the private
production reference before running the commands below.

1. Verify the authenticated Fly account and the target app before connecting:

   ```bash
   fly auth whoami
   fly status -a "$FLY_DB_APP_NAME"
   ```

2. Start a proxy to the explicitly named production database. Use an unused
   local port if `15432` is taken:

   ```bash
   fly proxy 15432:5432 -a "$FLY_DB_APP_NAME"
   ```

   Keep this process running while the database client is connected. The
   database password lives in Fly secrets / your password manager, never in the
   repo. Treat it as a secret: do not paste it into chat, logs, committed files,
   or shell command history. The connection URL is
   `postgresql://postgres:<password>@localhost:15432/hominem`.

3. In a second terminal, enter the URL without echoing it or saving it
   to shell history, then start `psql` with read-only defaults:

   ```bash
   bash -c 'read -rsp "Temporary tunnel URL: " DATABASE_URL; printf "\\n"; export DATABASE_URL; PGOPTIONS="-c default_transaction_read_only=on" psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1'
   ```

   For each inspection, use an explicit read-only transaction and roll it back:

   ```sql
   BEGIN READ ONLY;
   SELECT current_database(), current_user;
   -- Run the bounded inspection query here.
   ROLLBACK;
   ```

   Keep results to the minimum needed for the task. Do not run migrations,
   imports, updates, deletes, or other writes through this read-only workflow.
   Production writes and maintenance have separate backup and approval gates in
   the database skill.

4. Exit `psql` and stop the proxy with `Ctrl+C`. The URL stays inside
   the short-lived shell and should not be reused.

## Production backups

Only a pull request that contains a migration needs a backup before it merges.
`scripts/backup-production.sh` saves a verified dump to
`~/.hominem/backups/prod/`. The dump holds real user data: keep it on this
machine, outside any repository. See the backup gate in the
[`hominem-database` skill](../.agents/skills/hominem-database/SKILL.md).

## Running the dev stack on a copy of production data

`scripts/restore-production-copy.sh` restores the newest production backup into a separate local
database, `hominem_prod_copy`, next to your dev database. Add `--fresh` to take a new verified
backup first, or `--backup <file>` to use a specific dump. Production is only read, and only with
`--fresh`.

The copy is scrubbed. Every sign-in secret is deleted (sessions, signing keys, provider and OAuth
tokens, passwords, passkeys, MCP tokens, API key hashes), and every email and name is replaced.
The data owner becomes `prodcopy@test.hominem.dev`, which the local sign-in helpers accept. There
is no real email, Starling token or Plaid on the copy, so syncing and OTP email do not run on it.

Run the stack on it by putting `DATABASE_URL` in front of the command. A value set in the shell
wins over `.env`, so no file changes:

```bash
DATABASE_URL='postgresql://postgres:postgres@localhost:5434/hominem_prod_copy' pnpm dev
```

Go back by running `pnpm dev` without it. Changes you make on the copy never reach production.
The dump holds real data: keep it and the copy on this machine, outside any repository.

## Query and data boundaries

- Use `@hominem/db` repositories in server-owned application code; do not put
  direct SQL or database credentials in clients.
- Scope production queries to the intended user or tenant. Do not dump full
  tables when a bounded query will answer the question.
- Never run tests against production. Tests use the test database with
  migrations applied.
- Before any schema or production data mutation, read the
  [`hominem-database` skill](../.agents/skills/hominem-database/SKILL.md) and
  follow its migration, backup, and verification requirements.
