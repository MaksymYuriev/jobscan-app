# ADR-0002: HTTP framework — Hono

Status: Accepted · 2026-12-05

## Context

We are building the billing part of jobscan. Milestone M1 covers a Stripe Checkout session, a subscription webhook and a deploy at a public URL; it was due 2026-12-04. This is the author's first backend project: server-side experience is limited to Next.js route handlers. Stripe computes the webhook signature over the exact bytes of the request body, so the webhook route must receive the raw body; a parsed and re-serialized JSON body fails the check. The runtime is Node.js LTS (ADR-0001); the DB access decision (ADR-0003) is still open. The time budget is about 4 hours of P9 work per weekly sprint.

## Decision drivers

1. One route can read the raw request body (bytes) while other routes receive parsed JSON.
2. Job market relevance: the framework is common in job postings and production codebases.
3. Low magic: the request → handler → response path is visible in the code, with few decorators, no DI container and no codegen.

## Options considered

- **NestJS** — rejected. Angular-like structure where decorators and DI hide the HTTP layer (driver 3). Valuable in enterprise codebases, but not for this project's goal. Revisit later: I want to learn decorators and DI as a separate goal.
- **`node:http` (no framework)** — rejected. Wins on driver 3, but manual routing and body parsing would stretch the timeline beyond the time budget.
- **Fastify** — rejected. Its main advantage, built-in schema validation, does not apply because the project uses Zod. Without it, Fastify offers roughly what Express does, with a smaller user base.
- **Hono** — finalist.
  - Pros: runs on any runtime; handlers use web-standard `Request`/`Response`, as in Next.js route handlers. The webhook reads the raw body with `c.req.text()`; Hono parses nothing on its own, so there is no parser-ordering trap. The docs include a detailed Stripe webhook example. TypeScript types are built in. Minimal, convenient API with low magic.
  - Cons: less widespread in existing codebases.
- **Express 5.3** — finalist.
  - Pros: the raw body is available through the built-in `express.raw()` (based on `body-parser`), and parsers can be set per route. The most widespread Node.js framework. Low magic; Node.js `req`/`res` model.
  - Cons: more verbose API; no Stripe-specific guide in the docs; TypeScript types come from a separate package (`@types/express`). Reading the raw body on one route requires the right middleware order and the `type` option on `express.raw()`.

## Decision

Use **Hono**.

Hono and Express tie on drivers 1 and 3. On driver 2 Express wins; however, I believe the market values understanding of HTTP fundamentals more than a specific framework, and those fundamentals carry over. Beyond the drivers, Hono has a smaller dependency tree (zero runtime dependencies, plus the `@hono/node-server` adapter for Node.js, versus ~28 direct dependencies in Express), a more convenient API, and no raw-body parsing traps. That means fewer failure points for me and for any future contributors, and a faster path within the time budget.

## Consequences

Positive:
- The Stripe webhook reads the raw body with `c.req.text()`; Hono parses nothing on its own, so no global parser can consume the body before the signature check.
- Handlers use web-standard `Request`/`Response`, the same model as Next.js route handlers: less new API to learn on the first backend.
- Small dependency tree: `hono` and `@hono/node-server` have zero runtime dependencies; types are built in.

Negative:
- No hands-on practice with Express's `req`/`res` model, which most existing Node.js codebases use. To close at least at the knowledge level: how Express middleware ordering works, and how the same raw-body webhook is solved there (`express.raw({ type: 'application/json' })` on the webhook route, registered before any global `express.json()`).
- Smaller community than Express: fewer answers and examples for edge cases.

Follow-ups:
- Dependencies: `hono`, `@hono/node-server` (Node.js adapter). Versions respect pnpm `minimum-release-age`.
- Revisit if P9 grows into a codebase where a team expects Express, or if Hono's Node.js adapter blocks something M1/M2 needs.

## Links

Express:
- https://expressjs.com/en/5x/starter/installing/
- https://expressjs.com/en/5x/starter/hello-world/
- https://expressjs.com/en/resources/middleware/body-parser/

Hono:
- https://hono.dev/docs/
- https://hono.dev/docs/getting-started/nodejs
- https://hono.dev/docs/guides/middleware
- https://hono.dev/examples/stripe-webhook

Stripe signature failures caused by a parsed body:
- https://github.com/stripe/stripe-node/issues/2078
- https://github.com/stripe/stripe-node/issues/2337
