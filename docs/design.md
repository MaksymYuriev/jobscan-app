# jobscan — design doc

Status: Draft v0 · 2026-12-05

Scope of this version: stage 1, billing. Milestone M1 = Stripe Checkout session, a webhook with signature verification, an idempotent upsert of subscription state in PostgreSQL, deployed at a public URL. Stack decisions: [ADR-0001](adr/0001-runtime.md) Node.js LTS, [ADR-0002](adr/0002-http-framework.md) Hono, [ADR-0003](adr/0003-db-access.md) Kysely.

## Problem & users

**Problem.** A software engineer in an active job search subscribes to job alerts from several boards (LinkedIn, Djinni, DOU, Hacker News "Who is hiring", company career pages). The alerts are free but expensive in time:

- Alert emails are buried among all other mail, so finding them is a daily chore.
- Most alerted roles are irrelevant (wrong stack, seniority or location), yet each one has to be opened to find that out.
- Every relevant-looking posting still has to be read in full to decide whether to apply.

**Why pay.** jobscan replaces the daily alert triage with two things free alerts don't give:

- **One daily digest without duplicates**, merging every source, so the same role posted on three boards appears once.
- **A filter on stack and location**, so only roles that match the user's technologies and where they can actually be hired reach the digest.

**User.** An engineer who has already worked through the leads from friends and former colleagues and is now searching the open market broadly. They receive dozens of job alerts every day and spend more than an hour a day sorting them.

## Goals

Stage 1 (billing), each checkable:

1. A user subscribes through Stripe Checkout (test mode), and their subscription status becomes `active` within N seconds of payment (N: see Open questions).
2. A repeated delivery of the same webhook event changes nothing and returns success (idempotency).
3. Events delivered out of order never roll the state back: for example, a late `created` does not turn a `canceled` subscription back to `active`.
4. After cancellation, access stays until the end of the paid period; then the status becomes `canceled`.

## Non-goals

- Automatic CV generation or tailoring to a role.
- AI features.
- Localization other than English.
- Currencies other than USD.
- Credits or usage-based billing: subscriptions only.
- Admin panel.
- Anything outside billing in stage 1, including reading the user's mailbox.

## User stories

### M1

**S1. Subscribe.** As a job seeker, I want to pay for a monthly subscription so that I get the daily digest.
- The API creates a Stripe Checkout session (subscription mode, USD) and returns its URL; the user pays on the Stripe-hosted page.
- After payment, the subscription is stored with status `active` within N seconds (Goal 1).

**S2. Cancel.** As a subscriber, I want to cancel on my own so that I'm not charged next month.
- The API creates a Stripe Customer Portal session and returns its URL; cancellation happens in the portal.
- The portal is configured to cancel at period end: the subscription stays `active` with "cancels at period end" stored, and becomes `canceled` when the period ends (Goal 4).

**S3. Renewal succeeds.** As a subscriber, I want my subscription to renew without action so that the digest doesn't stop.
- On a successful renewal, the stored current period end moves forward.

**S4. Renewal fails.** As a subscriber whose card was declined, I want a chance to fix it before losing access.
- Retries are owned by Stripe (Smart Retries); the service has no retry code of its own.
- The service stores the status Stripe reports (`past_due`, then `canceled` or `unpaid` per the Stripe retry settings).

**S5. Reliable webhook (system).** As the operator, I want every Stripe event applied exactly once and in the right order so that the stored state matches Stripe.
- A request with an invalid signature is rejected with 400 and writes nothing.
- A duplicate delivery of the same event returns 200 and changes nothing (Goal 2).
- Delivery order does not matter: on every event the service stores the subscription as currently returned by the Stripe API, so a late event cannot roll the state back (Goal 3).

### Later

- Daily digest without duplicates, from all sources.
- Filter on stack and location.
- Subscription status page with live updates (SSE) after the webhook: the user pays in Checkout and sees the status switch to `active` without reloading.
- Source of alerts (mailbox, forwarding or scanning boards directly): see Open questions.

## Non-functional requirements

- **Consistency.** Stripe is the source of truth for subscription state; the database is a projection of it. Each event is applied in one transaction with an atomic upsert (ADR-0003).
- **Idempotency.** Stripe may deliver the same event more than once; the service tracks processed event IDs, as the Stripe docs recommend, instead of relying on timestamps.
- **Ordering.** Stripe does not guarantee delivery order, and an event's `created` has one-second resolution, so distinct events can share it: the docs advise not to use it for ordering or deduplication. Decision (2026-12-05): the event is only a trigger; on every subscription event the service re-fetches the subscription from the Stripe API and stores that snapshot, so the stored state is always Stripe's current state regardless of delivery order. Cost: one Stripe API call per event, negligible at this scale.
- **Webhook latency.** The endpoint must return 2xx quickly, before any slow logic, or Stripe treats the delivery as failed. In live mode Stripe retries a failed delivery for up to three days with exponential backoff; in a sandbox, three times over a few hours.
- **Security.** Every webhook request is verified against the `Stripe-Signature` header with the endpoint's `whsec_` secret, using the raw request body (ADR-0002). Secrets come from 1Password and are never committed. Stripe stays in test mode.
- **Privacy.** The service stores only Stripe IDs and subscription state; card data never touches it (Stripe-hosted Checkout and Portal).
- **Availability and cost.** One small instance plus managed PostgreSQL within a budget of a few dollars a month (exact limit: see Open questions). Short downtime is tolerable because Stripe retries deliveries.

## Open questions

1. **N** in Goal 1: within how many seconds after payment must the status become `active`?
2. ~~Ordering mechanism~~: decided 2026-12-05, re-fetch the subscription on every event (see NFR, Ordering). Rejected: tracking the last applied event per subscription, which depends on timestamps Stripe advises against.
3. **Access rule:** which statuses grant access to the digest (`active` only, or also `past_due` while Stripe retries)?
4. **Hosting** and its monthly cost limit: separate ADR before deploy.
5. **Subscription price** (for example $10 a month).
6. **Source of alerts** for the digest (stage 2): reading the mailbox (Gmail read scopes are likely restricted and need Google verification; unverified), a forwarding filter to a per-user inbound address, or scanning job boards directly.
7. **Adaptive Pricing:** on 2026-12-12 the sandbox Checkout showed the $10 price as UAH 471.24 with a UAH/USD switch, which conflicts with the non-goal "currencies other than USD". Stripe likely converts to the buyer's local currency by default; `adaptive_pricing` exists in `SessionCreateParams` (stripe 23.3.0). Decide whether to turn it off per session or in Dashboard settings; the default and the reason it was on are unverified.
