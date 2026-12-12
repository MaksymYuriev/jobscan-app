# jobscan

A daily job-alert digest as a paid service: one digest without duplicates across job boards, filtered by stack and location. This repo is a learning project; stage 1 is billing with Stripe (test mode only). Problem, goals and decisions: [design doc](docs/design.md) and [ADRs](docs/adr/).

## Status

- [x] `POST /checkout-sessions`: creates a Stripe Checkout session (subscription) and returns its URL
- [ ] Stripe webhook with signature verification and idempotent subscription upsert in PostgreSQL
- [ ] Deploy

## Stack

Node.js 24, TypeScript, [Hono](https://hono.dev), Stripe Node SDK, Zod. PostgreSQL with Kysely is planned ([ADR-0003](docs/adr/0003-db-access.md)).

## Run locally

Requires Node.js 24+, pnpm, a Stripe sandbox account with a recurring Price.

```sh
pnpm install
```

With the 1Password CLI, put your own references in `op.env` and run:

```sh
pnpm dev
```

Without 1Password, pass the variables directly:

```sh
STRIPE_SECRET_KEY=sk_test_... STRIPE_PRICE_ID=price_... pnpm exec tsx src/index.ts
```

The server listens on `PORT` (default 3000) and fails at startup if a Stripe variable is missing.

## API

```sh
curl -i -X POST localhost:3000/checkout-sessions \
  -H 'content-type: application/json' \
  -d '{"userId":"u1"}'
```

- `200 { "url": "https://checkout.stripe.com/..." }`: open it and pay with the test card `4242 4242 4242 4242`.
- `400 { "error": { "code": "invalid_json" | "invalid_body", ... } }`: the request is wrong.
- `502 { "error": { "code": "checkout_failed", ... } }`: Stripe rejected the call; details are in the server log.
