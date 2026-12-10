---
name: Harness Memory (SIM)
description: Record and consult Self-Improvement Memory for the OpenCode harness — the running log of why each instruction, rule, skill, and plan exists and how it performed. Use when tuning the harness, and especially before/after changing the policy model, to decide keep/revise/replace/remove instead of re-deriving past decisions.
---

# Harness Memory (SIM)

Maintains `.opencode/harness-memory/SIM.md`, the **Self-Improvement Memory** for
this project's OpenCode harness. The harness is everything that wraps the LLM:
`AGENTS.md`, project skills, plans under `docs/superpowers/plans/`,
`opencode.json(c)`, MCP/model configuration.

A SIM entry is one **root cause** (a recurring harness problem) with an
append-only list of **attempts** (edits), each carrying rationale, predicted vs.
observed outcome, and provenance (date + model). The schema and rules live at
the top of `SIM.md` — follow them exactly.

## Actions

### 0. Bootstrap (new project)

If `.opencode/harness-memory/SIM.md` does not exist, create it from the schema in
this skill (title, "When to use", "Model switches" ledger, "Schema", empty
"Index" and "Entries"). Seed it only with entries whose rationale is already
documented in the project; do not invent history.

### 1. Record (a new or changed harness decision)

When the user or the agent adds, changes, or removes a rule, instruction, skill,
or plan:

1. Read `.opencode/harness-memory/SIM.md`.
2. Identify the **root cause** the edit addresses.
   - If an entry already has that root cause, **append a new attempt** to it.
   - Otherwise **create a new entry** (next free `P-NN` id) and add it to the
     Index table.
3. Fill in the attempt: **Modification**, **Rationale**, and **Predicted** now.
   Leave **Observed** and **Decision** for the update step.
4. Set **Model-specific** (`yes`/`no`) and the **Artifact** path.

### 2. Update (after an edit has been tried)

After a harness edit has actually been run and its effect observed:

1. Append/overwrite that attempt's **Observed** line with what happened and on
   which model (e.g. "helped on gemini-3.8-flash, no change on claude-opus-5.5").
2. Set **Decision** to `kept`, `reverted`, or `revised`, with a one-line why.
3. Update the entry **Status** if needed (`active` → `superseded`/`reverted`).
4. Keep the old attempt text; do not delete history.

### 3. Consult (changing the policy model)

Run this **before** switching the LLM, and again **after** to record results.
The goal is a per-entry keep / revise / replace / remove decision driven by
*why the edit exists*, not by guessing. Models are switched **arbitrarily**
(e.g. Kimi ↔ Claude ↔ OpenAI, or anything) — never assume a fixed pair; judge
each entry against the specific *new* model.

1. Read `.opencode/harness-memory/SIM.md` and the current `AGENTS.md`.
2. For each entry with `Status` not `reverted`:
   - **Model-specific = no** → the root cause is model-agnostic; **keep** the
     edit by default, but re-verify it still holds on the new model.
   - **Model-specific = yes** → the root cause may not exist on the new model;
     plan to **revise/remove** unless the same failure reappears.
   - Check **Observed** per-model: an edit that regressed or never worked on
     models like the new one is a **replace/remove** candidate; one that has
     only ever been observed on the *old* model is unproven → **re-verify**.
3. Produce a table and state it to the user:

   | ID | Root cause | Model-specific | Keep? | Action on `<new model>` |
   | --- | --- | --- | --- | --- |
   | P-07 | ... | yes (kimi) | re-verify | likely remove |

4. Apply the agreed changes to the harness, then **record/update** the
   corresponding attempts with the new model in provenance.
5. **Record the switch** in the *Model switches* ledger in `SIM.md` (date, from,
   to, and the outcome summary), even if nothing needed to change.

## Rules

- **Append, never delete.** Preserve prior attempts and their rationale.
- **Merge same root causes.** Do not create duplicate entries.
- **Record failures.** Reverted and regressing edits are evidence, not noise.
- Keep the Index table in `SIM.md` in sync with the entries.
