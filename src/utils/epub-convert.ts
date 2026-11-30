import { createPatch } from 'diff'
import type { BookFiles } from './book-check'
import type { ArchivePlan } from './archive'
import type { RepairChange } from './book-repair'

export interface ConversionPreview {
    token: string
    files: BookFiles
    chapters: string[]
    changes: { path: string, before: number, after: number }[]
}

// Conversion rules live in the bundled epub223 core; the UI only renders its actual output.
export function planConversion(before: BookFiles, result: ConversionPreview): ArchivePlan & { changes: RepairChange[] } {
    const changes = result.changes.map(({ path, before: oldSize, after }) => ({
        path,
        description: path in result.files ? path in before ? `更新（${oldSize} → ${after} 位元組）` : '新增（epub223 核心）' : '移除（epub223 核心）',
        diff: typeof before[path] === 'string' || typeof result.files[path] === 'string'
            ? createPatch(path, before[path] ?? '', result.files[path] ?? '', '轉換前', 'epub223 轉換後')
            : '二進位資源變更，原始資源會保留於套用前備份。',
    }))
    const texts = Object.fromEntries(result.changes.filter(c => typeof result.files[c.path] === 'string').map(c => [c.path, result.files[c.path]!]))

    return { moves: [], texts, files: result.files, chapters: result.chapters, changes }
}
