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

<!-- ASTRYX:START -->
Astryx v0.7.26 · 179 components
CLI: run every command as `npx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
