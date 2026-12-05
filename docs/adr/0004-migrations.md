# ADR-0004: Migrations — Kysely Migrator with SQL, types from kysely-codegen

Status: Accepted · 2026-12-05

## Context

M1 needs PostgreSQL tables for subscription state and processed Stripe event IDs (see the design doc), created the same way on a local machine and in production. DB access is Kysely (ADR-0003), which types queries through a `Database` interface; ADR-0003 recorded the risk that this interface drifts away from the real schema. SQL is new to the author, and the time budget is about 4 hours of P9 work per weekly sprint, so every added tool has to earn its place.

## Decision drivers

1. Visible SQL: schema changes are written as SQL (DDL), so writing them teaches SQL, as in ADR-0003.
2. Few dependencies: reuse what Kysely already ships before adding tools.
3. No drift: the `Database` interface cannot silently disagree with the schema the migrations create.

## Options considered

How migrations are written and run:

- **Kysely `Migrator` with raw SQL** — chosen. `Migrator` and `FileMigrationProvider` ship with `kysely`. Each migration is a TypeScript file with `up()` and `down()` that runs SQL through the `` sql`...` `` template. No new dependencies when run from a small script.
- **Kysely `Migrator` with the schema builder** — rejected. Same runner, but tables are described with TypeScript methods (`db.schema.createTable(...).addColumn(...)`), which hides the DDL (driver 1).
- **`node-pg-migrate`** — rejected. A separate PostgreSQL-only tool: one more dependency (driver 2) for what Kysely already provides.

How the `Database` interface stays in sync:

- **Generated with `kysely-codegen`** — chosen. After migrations run, one command introspects the live database and regenerates the interface, so it always matches the schema (driver 3).
- **Written by hand** — rejected. Fine for one or two tables, but a mismatch shows up only when a query fails at runtime.

## Decision

Write migrations as TypeScript files run by Kysely's built-in `Migrator`, with the schema changes in raw SQL; after migrating, regenerate the `Database` interface with `kysely-codegen`.

## Consequences

Positive:
- DDL is written by hand in SQL, which continues the SQL learning from ADR-0003.
- No new runtime dependencies: the runner is part of `kysely`.
- The query types are generated from the real schema, which removes the drift risk recorded in ADR-0003.

Negative:
- `kysely-codegen` is a dev dependency and needs a running database to generate types.
- Migrations run through a small script of my own until a CLI (`kysely-ctl`) is worth adding.
- `down()` migrations are written by hand and are easy to leave untested.

Follow-ups:
- Local workflow: run migrations, then `kysely-codegen`; commit the generated interface.
- A local PostgreSQL instance for development (how to run it is decided with the first migration).
- When and where production migrations run is part of the hosting ADR.
- Dependencies: `kysely-codegen` (dev). Agreed before it is added; versions respect pnpm `minimum-release-age`.

## Links

- https://kysely.dev/docs/migrations
- https://github.com/RobinBlomberg/kysely-codegen
- https://github.com/kysely-org/kysely-ctl
- https://github.com/salsita/node-pg-migrate
