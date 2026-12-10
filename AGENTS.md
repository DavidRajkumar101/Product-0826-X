# nego

Hyperlocal, three-sided commerce marketplace (customers, neighbourhood shops,
delivery partners) with customer-driven price discovery. React/Vite web +
Android (Capacitor), NestJS modular-monolith API, PostgreSQL, Cloudflare
Workers static hosting.

## Harness memory (SIM) — follow in every session

Self-Improvement Memory lives at `.opencode/harness-memory/SIM.md` and records
*why* each harness rule, skill, instruction, or plan exists and how it actually
performed, so the harness can be re-tuned deliberately instead of blind when the
policy model changes. Load the `harness-memory` skill and follow it throughout.

1. **Record** every harness edit (a rule, skill, instruction, or plan change)
   into SIM — root cause → edit → predicted/observed outcome → model. Append to
   existing entries; never delete history.
2. **Consult** SIM before and after any policy-model change. If the user says
   they are switching models (e.g. Kimi → Claude, Claude → OpenAI, or anything),
   or the session's model differs from the latest *Model switches* ledger entry,
   run the consult pass and report the keep/revise/replace/remove table.
3. **Log** every model switch in the *Model switches* ledger, even if nothing
   needed to change.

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
