import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { invoke } from '@tauri-apps/api/core'
import { syncWorkCopy } from '../editor/sync-work-copy'
import { useEPUB } from './epub'
import { useProblems } from './problems'
import { changed, invoke_open_epub, mark_changed } from '@/invoke'
import { planArchive } from '@/utils/archive'
import type { ArchivePlan } from '@/utils/archive'
import type { BookFiles, BookProblem } from '@/utils/book-check'
import { checkBook } from '@/utils/book-check'
import type { EpubContent } from '@/components/types'
import { planRepair } from '@/utils/book-repair'
import type { RepairChange } from '@/utils/book-repair'
import { planConversion } from '@/utils/epub-convert'
import type { ConversionPreview } from '@/utils/epub-convert'

export const useArchive = defineStore('archive', () => {
    const epub = useEPUB()
    const problems = useProblems()
    const visible = ref(false)
    const busy = ref(false)
    const error = ref('')
    const plan = shallowRef<ArchivePlan>()
    const expected = shallowRef<BookFiles>()
    const revision = ref(-1)
    const dir = ref('')
    const backup = ref('')
    const mode = ref<'archive' | 'convert' | 'repair'>('archive')
    const conversionApplied = ref(false)
    const canOpenConversion = computed(() => epub.editable && (epub.version.startsWith('2') || mode.value === 'convert' && conversionApplied.value && !!backup.value))
    const canApply = computed(() => !busy.value && (mode.value === 'convert' ? !conversionApplied.value && epub.version.startsWith('2') : !stale.value && hasChanges.value))
    const repairs = ref<RepairChange[]>([])
    const remaining = ref<BookProblem[]>([])
    const hasChanges = computed(() => !!plan.value && (mode.value === 'convert' ? repairs.value.length > 0 : plan.value.moves.length > 0 || Object.keys(plan.value.texts).length > 0))
    let conversionToken = ''
    const discardConversion = () => { if (conversionToken) { void invoke('discard_conversion', { token: conversionToken }).catch(() => {}); conversionToken = '' } }
    watch(visible, value => { if (!value && !busy.value) discardConversion() })
    let originalPath = ''
    const stale = computed(() => changed.revision !== revision.value || epub.dir !== dir.value)

    watch(() => epub.dir, () => {
        if (!busy.value) {
            visible.value = false
            plan.value = undefined
            backup.value = ''
            conversionApplied.value = false
        }
    })

    async function prepare(operation: 'archive' | 'convert' | 'repair') {
        if (busy.value || epub.is_working || epub.is_saving || !epub.editable) return
        visible.value = true
        busy.value = true
        error.value = ''
        plan.value = undefined
        mode.value = operation
        repairs.value = []
        remaining.value = []
        discardConversion()
        try {
            await syncWorkCopy(epub)
            const startDir = epub.dir
            const startRevision = changed.revision
            const files = await invoke<BookFiles>('book_snapshot', { dir: startDir })
            if (epub.dir !== startDir || changed.revision !== startRevision) throw new Error('書籍已變更，請重新預覽。')
            let conversion: ConversionPreview | undefined
            if (operation === 'convert') {
                conversion = await invoke<ConversionPreview>('preview_conversion', { dir: startDir, expected: files })
                conversionToken = conversion.token
                if (epub.dir !== startDir || changed.revision !== startRevision) { discardConversion(); throw new Error('書籍已變更，請重新預覽。') }
            }
            const repair = operation === 'repair' ? planRepair(files) : conversion ? planConversion(files, conversion) : undefined
            const next = repair ?? planArchive(files)
            repairs.value = repair?.changes ?? []
            if (operation === 'repair') {
                const before = checkBook(files)
                const after = checkBook(next.files)
                remaining.value = after
                if (after.filter(p => p.severity === 'error').length > before.filter(p => p.severity === 'error').length) {
                    throw new Error('修復預演產生新的規格錯誤，已停止套用。')
                }
            }
            plan.value = next
            expected.value = files
            dir.value = startDir
            revision.value = startRevision
        }
        catch (reason) { error.value = String(reason) }
        finally { busy.value = false }
    }
    const preview = () => prepare('archive')
    const previewRepair = () => prepare('repair')
    function previewConversion() {
        if (busy.value || epub.is_working || epub.is_saving || !canOpenConversion.value) return
        if (mode.value !== 'convert' || !conversionApplied.value) {
            discardConversion()
            mode.value = 'convert'
            conversionApplied.value = false
            plan.value = undefined
            repairs.value = []
            error.value = ''
        }
        visible.value = true
    }
    const refreshPreview = () => prepare(mode.value)

    async function apply() {
        if (mode.value === 'convert') {
            if (!canApply.value || epub.is_working || epub.is_saving) return
            await prepare('convert')
            if (error.value) return
        }
        if (busy.value || !hasChanges.value || !plan.value || !expected.value || stale.value) return
        busy.value = true
        epub.is_working = true
        error.value = ''
        originalPath = epub.save_path
        try {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            const result = mode.value === 'convert'
                ? await invoke<{ content: EpubContent, backup: string }>('apply_conversion', { token: conversionToken })
                : await invoke<{ content: EpubContent, backup: string }>('archive_resources', { dir: dir.value, moves: plan.value.moves, texts: plan.value.texts, expected: expected.value, chapters: plan.value.chapters, operation: mode.value })
            if (mode.value === 'convert') conversionToken = ''
            backup.value = result.backup
            if (stale.value) throw new Error('整理期間書籍已變更，已保留原工作內容，請重新預覽。')
            await epub.close_epub()
            await epub.parse(result.content)
            epub.save_path = originalPath
            mark_changed()
            plan.value = undefined
            conversionApplied.value = mode.value === 'convert'
            visible.value = conversionApplied.value
        }
        catch (reason) { error.value = `${String(reason)}${backup.value ? `；整理前備份：${backup.value}` : ''}` }
        finally { epub.is_working = false; busy.value = false }
        if (!error.value && mode.value !== 'archive') await problems.checkFull()
    }

    async function restore() {
        if (!backup.value || busy.value || epub.is_working || epub.is_saving) return
        error.value = ''
        busy.value = true
        epub.is_working = true
        try {

            // Open and validate the backup before discarding the current cache.
            const content = await invoke_open_epub(backup.value)
            await epub.close_epub()
            await epub.parse(content)
            epub.save_path = originalPath
            mark_changed()
            backup.value = ''
            plan.value = undefined
            conversionApplied.value = false
            repairs.value = []
            visible.value = mode.value === 'convert'
        }
        catch (reason) { error.value = `還原失敗：${String(reason)}` }
        finally { epub.is_working = false; busy.value = false }
        if (!error.value && mode.value !== 'archive') await problems.checkFull()
    }

    return { visible, busy, error, plan, stale, backup, mode, repairs, remaining, hasChanges, conversionApplied, canOpenConversion, canApply, preview, previewRepair, previewConversion, refreshPreview, apply, restore }
})
