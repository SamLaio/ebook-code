import { invoke } from '@tauri-apps/api/core'
import { syncWorkCopy } from './sync-work-copy'
import { changed, mark_changed } from '@/invoke'
import { planResourceImport } from '@/utils/resource-import'
import type { BookFiles } from '@/utils/book-check'
import type { EpubContent } from '@/components/types'
import type { useEPUB } from '@/stores/epub'

export async function importExternalResources(epub: ReturnType<typeof useEPUB>, paths: string[], fallback = '') {
    if (!epub.editable || epub.is_working || epub.is_saving) throw new Error('書籍目前無法加入資源，請稍後再試。')
    await syncWorkCopy(epub)
    epub.is_working = true
    const dir = epub.dir,
        revision = changed.revision,
        path = epub.save_path
    const tabs = epub.tabs.map(node => node.id),
        current = epub.current.id
    try {
        const files = await invoke<BookFiles>('book_snapshot', { dir })
        const plan = planResourceImport(files, paths, fallback)
        const result = await invoke<{ content: EpubContent, backup: string }>('import_resources', { dir, expected: files, ...plan })
        if (epub.dir !== dir || changed.revision !== revision) throw new Error(`書籍已變更，保留原內容；備份：${result.backup}`)
        await epub.close_epub()
        await epub.parse(result.content)
        epub.save_path = path
        mark_changed()
        epub.is_working = false
        for (const id of [...tabs.filter(id => id !== current), current]) {
            const node = epub.flat_nodes[id]
            if (node && node.type !== 'folder') await epub.open(node)
        }

        return plan.items
    }
    finally { epub.is_working = false }
}
