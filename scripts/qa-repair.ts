import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { planRepair } from '../src/utils/book-repair'
import { checkBook } from '../src/utils/book-check'

const [, , snapshot, output] = process.argv
if (!snapshot || !output) throw new Error('Usage: esno scripts/qa-repair.ts snapshot.json plan.json')
const files = JSON.parse(readFileSync(snapshot, 'utf8'))
const plan = planRepair(files)
assert.equal(planRepair(plan.files).changes.length, 0)
assert.deepEqual(Object.keys(plan.files).sort(), Object.keys(files).sort())
writeFileSync(output, JSON.stringify(plan))
process.stdout.write(`${JSON.stringify({ changes: plan.changes.map(({ path, description }) => ({ path, description })), remainingQuickProblems: checkBook(plan.files) }, null, 2)}\n`)
