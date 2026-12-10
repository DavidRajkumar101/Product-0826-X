// Validates the structure of `.opencode/harness-memory/SIM.md`.
// Usage: node .opencode/harness-memory/validate.mjs [path-to-SIM.md]
// Exits 0 when the memory is structurally valid, 1 otherwise.

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const file = process.argv[2] ?? join(here, "SIM.md")
const text = readFileSync(file, "utf8")

const sections = ["## When to use", "## Model switches", "## Schema", "## Index", "## Entries"]
const requiredEntryFields = ["**Root cause:**", "**Model-specific:**", "**Status:**", "**Artifact:**"]
const requiredAttemptFields = ["**Modification:**", "**Rationale:**", "**Predicted:**", "**Observed:**", "**Decision:**"]

let pass = 0
let fail = 0
function check(name, ok, detail) {
  if (ok) {
    pass++
    console.log(`  PASS  ${name}`)
  } else {
    fail++
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`)
  }
}

console.log(`=== SIM.md validation: ${file} ===\n`)

for (const s of sections) check(`has section ${s}`, text.includes(s))

const entries = [...text.matchAll(/^### P-\d+.*$/gm)].map((m) => m[0])
check("entries present", entries.length > 0, `${entries.length} found`)

const blocks = text.split(/^### P-\d+/gm).slice(1)
check("block count == entry count", blocks.length === entries.length, `${blocks.length} vs ${entries.length}`)

entries.forEach((title, i) => {
  const body = blocks[i] || ""
  for (const f of requiredEntryFields) check(`${title} has ${f}`, body.includes(f))
  check(`${title} has "#### Attempts"`, body.includes("#### Attempts"))
  for (const f of requiredAttemptFields) check(`${title} has ${f}`, body.includes(f))
})

const indexRows = [...text.matchAll(/^\| P-\d+ \|/gm)].map((m) => m[0])
check("index rows == entries", indexRows.length === entries.length, `${indexRows.length} vs ${entries.length}`)

const ids = entries.map((e) => e.match(/P-\d+/)[0])
check("no duplicate entry IDs", new Set(ids).size === ids.length)

const ledger = text.match(/## Model switches([\s\S]*?)(?=\n## |\n---|\n*$)/)
check("ledger table has header", ledger ? ledger[1].includes("| Date | From | To |") : false)

console.log(`\n=== result: ${pass} passed, ${fail} failed ===`)
process.exit(fail === 0 ? 0 : 1)
