import type { useEPUB } from '../stores/epub'
import { pending_writes } from '@/editor/pending-writes'
import { dirty_meta } from '@/composables/dirty_meta'

// Commit authored edits to the work copy without running validation or saving the EPUB.
export async function syncWorkCopy(epub: Pick<ReturnType<typeof useEPUB>, 'meta_is_dirty' | 'metadata' | 'opf_is_dirty' | 'save_meta' | 'save_opf'>) {
    await pending_writes.flush()
    if (epub.meta_is_dirty) {
        Object.assign(epub.metadata, dirty_meta.value)
        await epub.save_meta()
        epub.meta_is_dirty = false
    }
    if (epub.opf_is_dirty) await epub.save_opf()
}
