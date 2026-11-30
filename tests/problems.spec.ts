import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

const mocks = vi.hoisted(() => ({
    invoke: vi.fn(), flush: vi.fn(), open: vi.fn(), editor: { getModel: () => ({ getLineCount: () => 20 }), setPosition: vi.fn(), revealLineInCenter: vi.fn(), focus: vi.fn() },
}))
const book = reactive({ editable: true, dir: 'one', is_working: false, is_saving: false, current: { id: '' }, flat_nodes: {} as Record<string, { id: string }>, open: mocks.open })
const changed = reactive({ revision: 0 })
vi.mock('../src/stores/epub', () => ({ useEPUB: () => book }))
vi.mock('@/invoke', () => ({ changed }))
vi.mock('@/editor/pending-writes', () => ({ pending_writes: { flush: mocks.flush } }))
vi.mock('@/editor', () => ({ get_editor: () => mocks.editor }))
vi.mock('@/utils/book-check', async() => import('../src/utils/book-check'))
vi.mock('@/composables/dirty_meta', () => ({ dirty_meta: { value: [] } }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
const { useProblems } = await import('../src/stores/problems')

beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    book.dir = 'one'
    book.current.id = ''
    book.flat_nodes = {}
    changed.revision = 0
    mocks.flush.mockResolvedValue(undefined)
    mocks.invoke.mockResolvedValue({ mimetype: 'application/epub+zip' })
})

describe('book problems workflow', () => {
    it('runs official EPUBCheck on the current work copy and retains its line and column', async() => {
        mocks.invoke.mockImplementation(async(command: string) => command === 'epubcheck_book'
            ? { version: '5.4.0', problems: [{ path: 'OPS/a.xhtml', line: 12, column: 7, code: 'RSC-005', message: '格式錯誤', severity: 'error' }] }
            : { mimetype: 'application/epub+zip' })
        const store = useProblems()
        await store.checkFull()
        expect(store.engine).toBe('EPUBCheck 5.4.0')
        expect(store.problems).toHaveLength(1)
        expect(store.problems[0].column).toBe(7)
        expect(store.checked).toBe(true)
    })
    it('does not claim official validation passed when the engine fails', async() => {
        mocks.invoke.mockImplementation(async(command: string) => {
            if (command === 'epubcheck_book') throw new Error('engine unavailable')
            return { mimetype: 'application/epub+zip' }
        })
        const store = useProblems()
        await store.checkFull()
        expect(store.checked).toBe(false)
        expect(store.error).toContain('engine unavailable')
    })
    it('waits for unsaved editor writes and marks results stale after edits', async() => {
        const store = useProblems()
        await store.check()
        expect(store.checked).toBe(true)
        expect(store.visible).toBe(true)
        expect(store.stale).toBe(false)
        expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(mocks.invoke.mock.invocationCallOrder[0])
        changed.revision++
        expect(store.stale).toBe(true)
    })
    it('does not claim a successful check if pending writes fail', async() => {
        mocks.flush.mockRejectedValueOnce(new Error('write failed'))
        const store = useProblems()
        await store.check()
        expect(store.checked).toBe(false)
        expect(store.error).toContain('write failed')
        expect(mocks.invoke).not.toHaveBeenCalled()
    })
    it('discards old book results when another book is opened during a check', async() => {
        let finish!: (files: Record<string, string>) => void
        mocks.invoke.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
        const store = useProblems()
        const checking = store.check()
        await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalled())
        book.dir = 'two'
        finish({ mimetype: 'wrong' })
        await checking
        expect(store.problems).toEqual([])
        expect(store.checked).toBe(false)
        expect(store.visible).toBe(false)
    })
    it('opens the exact source file and focuses the reported line', async() => {
        const node = { id: 'OPS/a.xhtml' }
        book.flat_nodes[node.id] = node
        mocks.open.mockImplementationOnce(async() => { book.current.id = node.id })
        const store = useProblems()
        await store.open({ path: node.id, line: 12, code: 'link-missing', message: '失效', severity: 'error' })
        expect(mocks.open).toHaveBeenCalledWith(node, 12)
        expect(mocks.editor.setPosition).toHaveBeenCalledWith({ lineNumber: 12, column: 1 })
        expect(mocks.editor.focus).toHaveBeenCalled()
    })
})
