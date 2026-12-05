# ADR-0001: Runtime —  Node.js LTS

Status: Proposed · 2026-12-02

## Context
Building the jobscan app as backend practice, with payment service on Stripe test account. M1 due 2026-12-04. Author has no backend experience except Next.js route handlers. Framework decision blocked by runtime decision. Any unknown additional layer with not standard runtime can cause unknown errors and time.  

## Decision drivers
1. Most vacancies have Node.js in requirements
2. Node.js is standart all SDK's are tested against, so it's safer basic option for my projects purposes
3. As it's learning / portfolio project, most of Bun's and Deno's features like formatters and bundlers are good to have but not essential

## Options
Bun, Deno and Node.js

## Decision
Node.js

## Consequences

Cons: More manual controls and setup is required to include QOL features similar to Bun's and Deno's
Less 'out of the box' features
Slower runtime
Lower safety 

Pros: 
Standart runtime for SDK's
No additional layers which can introduce issues