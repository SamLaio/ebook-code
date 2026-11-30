import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { planArchive } from '../src/utils/archive'
import { checkBook } from '../src/utils/book-check'
import type { BookFiles } from '../src/utils/book-check'

// Local EPUB snapshots contain copyrighted book content; keep them outside Git.
const [, , snapshot, reference, output] = process.argv
if (!snapshot) throw new Error('Usage: esno scripts/qa-archive.ts snapshot.json [expected-original.json] [plan.json]')
const files: BookFiles = JSON.parse(readFileSync(snapshot, 'utf8'))
const plan = planArchive(files)
if (reference) {
    const expected: BookFiles = JSON.parse(readFileSync(reference, 'utf8'))
    const different = [...new Set([...Object.keys(plan.files), ...Object.keys(expected)])].filter(path => plan.files[path] !== expected[path])
    if (different.length) throw new Error(`Archive comparison differs in ${different.length} files: ${different.slice(0, 10).join(', ')}`)
}
if (output) writeFileSync(output, JSON.stringify(plan))
const counts = (source: BookFiles) => checkBook(source).reduce((all, item) => {
    all[item.code] = (all[item.code] ?? 0) + 1
    return all
}, {} as Record<string, number>)
assert.deepEqual(counts(plan.files), counts(files))
assert.equal(planArchive(plan.files).moves.length, 0)
process.stdout.write(`${JSON.stringify({ files: Object.keys(files).length, moves: plan.moves.length, rewrites: Object.keys(plan.texts).length, skipped: plan.skipped ?? [], existingIssues: counts(files), roundTripMatchesReference: !!reference }, null, 2)  }\n`)
