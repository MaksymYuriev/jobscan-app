# ADR-0003: DB access — Kysely

Status: Accepted · 2026-12-05

## Context
PostgreSQL database used, M1 requires atomic upsert of subscription state to support Stripe webhooks. SQL is new for me. 

## Decision drivers

1. Atomic upsert in a transaction: the layer can express `INSERT … ON CONFLICT … DO UPDATE` (including a `WHERE` on the update) inside a transaction, as one statement, with no read-then-write gap.
2. Visible SQL: the code reads close to the SQL it runs, so I learn SQL itself rather than a library's abstraction.
3. Type safety: a wrong table or column name, or a wrong value type, fails at compile time, not at runtime.

## Options considered

- **Raw driver (`pg`)** — rejected. Shows all SQL (driver 2), but queries are plain strings and result types are written by hand, so driver 3 fails; too slow for a first backend within the time budget.
- **Prisma** — rejected. Schema in a separate DSL plus codegen, and the SQL it generates is hidden (driver 2). Whether its `upsert` compiles to a single `ON CONFLICT` statement was not verified (driver 1).
- **Kysely** — finalist. Query builder whose methods mirror SQL keywords and order (`insertInto` → `onConflict` → `doUpdateSet` → `where`). Types come from a `Database` interface, written by hand or generated with `kysely-codegen`; references, including `excluded.*`, are type-checked. Transactions via `db.transaction().execute(...)` with automatic rollback. Details in Notes.
- **Drizzle** — finalist. Schema declared in TypeScript (`pgTable`) is the single source of truth for types and generated migrations. Upsert is one config object (`onConflictDoUpdate({ target, set, setWhere })`), and `excluded` needs `sql.raw`, which is type-checked only with the `${table.column.name}` pattern. More popular than Kysely. Details in Notes.

## Decision
Use Kysely, because it's closest to SQL (driver 2) with built-in type safety (driver 3); ties with Drizzle on driver 1. Drizzle on the other hand is more popular according to AI, so it's a minus.

## Consequences

Positive:
- Queries read in the same order and with the same keywords as the SQL they run (`insertInto` → `onConflict` → `doUpdateSet` → `where`), so writing them teaches SQL.
- Table and column references are type-checked, including `excluded.*` in upserts: a misspelled column fails at compile time.
- The webhook upsert and any related writes can run in `db.transaction().execute(...)`, which rolls back automatically when the callback throws.

Negative:
- The schema lives in two places: the migrations that create the tables and the `Database` interface that types the queries. They can drift apart unless kept in sync.
- Smaller community than Drizzle: fewer examples and answers for edge cases.

Follow-ups:
- ADR-0004 decides how migrations are written and how the `Database` interface stays in sync with them (by hand or generated with `kysely-codegen`).
- Dependencies: `kysely`, `pg`. Each is agreed before it is added; versions respect pnpm `minimum-release-age`.
- Revisit if keeping the interface in sync becomes a recurring source of bugs.


## Links
https://kysely.dev/docs/intro
https://kysely.dev/docs/getting-started
https://kysely-org.github.io/kysely-apidoc/classes/InsertQueryBuilder.html#onConflict
https://kysely.dev/docs/examples/transactions/controlled-transaction

https://orm.drizzle.team/docs/get-started
https://orm.drizzle.team/docs/sql-schema-declaration
https://orm.drizzle.team/docs/guides/upsert

## Notes

Kysely:
1. Type safety and autocompletion require a `Database` interface. It is either written by hand or generated from an existing database with `kysely-codegen`.
2. Dialects connect Kysely to a specific database. For PostgreSQL it uses the `pg` driver (`pnpm add pg`).
3. Upsert: `.onConflict((oc) => oc.column(...).doUpdateSet(...))`. The conflicting row is referenced as `eb.ref('excluded.species')`.
4. A `WHERE` on the update part is chained on the conflict builder: `.where('excluded.name', '!=', 'Catto')`. Docs example (without `where`): `db.insertInto('pet').values({ name: 'Catto', species: 'cat', owner_id: 3 }).onConflict((oc) => oc.constraint('pet_name_key').doUpdateSet((eb) => ({ species: eb.ref('excluded.species') }))).execute()`
5. Transactions, two styles: `db.transaction().execute(async (trx) => { ... })` commits on success and rolls back automatically if the callback throws; `db.startTransaction().execute()` is a controlled transaction where commit and rollback (`trx.rollback().execute()`) are called manually.
6. `'excluded.species'` looks like a plain string but is typed through template literal types: a misspelled column fails at compile time (checked with `tsc --strict`, kysely 0.29.9: `eb.ref('excluded.speciez')` → TS2345).

Drizzle:
1. The database is described as TypeScript schemas (`pgTable`), the single source of truth for queries and migrations; TS keys map to DB columns. Types are inferred from the schema, with no separate interface.
2. `drizzle.config.ts` configures `drizzle-kit` (migrations); the runtime client is created in code.
3. `drizzle-kit push` applies schema changes to the database directly, without migration files: useful for local prototyping. Whether it is safe for production belongs to ADR-0004.
4. Upsert: `.onConflictDoUpdate({ target, set, setWhere })`. The conflicting row is referenced with `` sql.raw(`excluded.${table.column.name}`) ``.
5. A `WHERE` on the update part goes into the `setWhere` property of `onConflictDoUpdate`.
6. Type safety around `excluded` depends on the pattern: `` sql.raw(`excluded.${products.lastUpdated.name}`) `` fails at compile time on a misspelled property (TS2551), while a plain string `` sql.raw(`excluded.lastUpdatd`) `` compiles and fails only at runtime (checked with `tsc --strict`, drizzle-orm 0.45.4). Docs example: `db.insert(products).values(data).onConflictDoUpdate({ target: products.id, set: { price: excludedPrice, stock: excludedStock, lastUpdated: sql.raw(`excluded.${products.lastUpdated.name}`) }, setWhere: or(sql`${products.stock} != ${excludedStock}`, sql`${products.price} != ${excludedPrice}`) })`
7. Transactions: `db.transaction(async (tx) => { ... })` commits on success and rolls back if the callback throws; `tx.rollback()` throws to roll back on a business condition (for example, insufficient balance).
