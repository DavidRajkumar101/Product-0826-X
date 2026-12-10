# nego

Hyperlocal, three-sided commerce marketplace (customers, neighbourhood shops,
delivery partners) with customer-driven price discovery. React/Vite web +
Android (Capacitor), NestJS modular-monolith API, PostgreSQL, Cloudflare
Workers static hosting.

## Harness memory (SIM)

- Every harness edit (a rule, skill, instruction, or plan change) must be
  recorded in `.opencode/harness-memory/SIM.md` — root cause → edit →
  predicted/observed outcome → model — via the `harness-memory` skill.
- **Before changing the policy model**, run the skill's *Consult* pass to decide
  keep/revise/replace/remove per entry instead of re-deriving past decisions.
- Append to existing entries; never delete history.

## Build & verify

- Typecheck after TypeScript changes: `npm run typecheck`
- Pure-logic tests: `npm test -w @nego/domain`
- Full E2E (auth → bid → offer → order → delivery → settlement): `npm run verify`
- Migrations: `npm run db:migrate` · Seed: `npm run db:seed`

## Conventions (from docs/)

- Money is integer **paise** end to end; no floats or strings in arithmetic.
- Timestamps are UTC; order/offer transitions are server-decided via
  `packages/domain/state-machines.ts` — clients propose, never set status.
- Business rules live in `packages/domain` and execute server-side only.
- No ORM: plain SQL through `pg`; schema changes are versioned `.sql` files in
  `services/api/migrations/`, applied in order by the migrate script.
- Geospatial uses `cube` + `earthdistance` (no PostGIS on Windows); a haversine
  helper exists in `packages/domain/geo.ts` for tests and the offline path.
