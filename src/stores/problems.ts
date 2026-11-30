import { invoke } from '@tauri-apps/api/core'
import { defineStore } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import { useEPUB } from './epub'
import { changed } from '@/invoke'
import { pending_writes } from '@/editor/pending-writes'
import { checkBook } from '@/utils/book-check'
import type { BookFiles, BookProblem } from '@/utils/book-check'
import { get_editor } from '@/editor'
import { dirty_meta } from '@/composables/dirty_meta'

export const useProblems = defineStore('problems', () => {
    const epub = useEPUB()
    const visible = ref(false)
    const running = ref(false)
    const checked = ref(false)
    const problems = ref<BookProblem[]>([])
    const error = ref('')
    const revision = ref(-1)
    const checkedDir = ref('')
    const stale = computed(() => checked.value && (revision.value !== changed.revision || checkedDir.value !== epub.dir))
    const errors = computed(() => problems.value.filter(p => p.severity === 'error').length)
    const warnings = computed(() => problems.value.length - errors.value)

    watch(() => epub.dir, () => {
        checked.value = false
        problems.value = []
        error.value = ''
        visible.value = false
    }, { flush: 'sync' })

    async function check() {
        if (!epub.editable || running.value || epub.is_working || epub.is_saving) {
            return
        }
        visible.value = true
        running.value = true
        checked.value = false
        problems.value = []
        error.value = ''
        const dir = epub.dir
        try {

            // Apply authored edits to the cache only; never save the EPUB or repair its contents.
            await pending_writes.flush()
            if (epub.meta_is_dirty) {
                Object.assign(epub.metadata, dirty_meta.value)
                await epub.save_meta()
                epub.meta_is_dirty = false
            }
            if (epub.opf_is_dirty) {
                await epub.save_opf()
            }
            const startRevision = changed.revision
            const files = await invoke<BookFiles>('book_snapshot', { dir })
            if (dir !== epub.dir) {
                return
            }
            problems.value = checkBook(files)
            revision.value = startRevision
            checkedDir.value = dir
            checked.value = true
        }
        catch (reason) {
            if (dir === epub.dir) {
                error.value = `檢查未完成：${String(reason)}`
            }
        }
        finally {
            running.value = false
        }
    }

    async function open(problem: BookProblem) {
        let node = epub.flat_nodes[problem.path] ?? { id: problem.path, name: problem.path, type: 'other' }
        if (problem.path === 'mimetype' || /\.svg$/i.test(problem.path)) {
            node = { ...node, type: 'source' }
        }

        // Missing target diagnostics point to their referring source, never create a file.
        try {
            await epub.open(node, problem.line)
            await nextTick()
            if (epub.current.id === problem.path) {
                const editor = get_editor()
                const line = Math.min(problem.line, editor.getModel()?.getLineCount() ?? 1)
                editor.setPosition({ lineNumber: line, column: 1 })
                editor.revealLineInCenter(line)
                editor.focus()
            }
        }
        catch (reason) {
            error.value = `無法開啟 ${problem.path}：${String(reason)}`
        }
    }

    return { visible, running, checked, problems, error, stale, errors, warnings, check, open }
})
