import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), open: vi.fn(), flush: vi.fn(), check: vi.fn(), checkFull: vi.fn(), parse: vi.fn(), close: vi.fn() }))
const book = reactive({ editable: true, version: '2.0', dir: 'one', save_path: 'original.epub', is_working: false, is_saving: false, meta_is_dirty: false, opf_is_dirty: false, metadata: [], save_meta: vi.fn(), save_opf: vi.fn(), close_epub: mocks.close, parse: mocks.parse })
const changed = reactive({ revision: 0, dirty: false })
vi.mock('../src/stores/epub', () => ({ useEPUB: () => book }))
vi.mock('../src/stores/problems', () => ({ useProblems: () => ({ check: mocks.check, checkFull: mocks.checkFull, error: '既有檢查錯誤' }) }))
vi.mock('@/invoke', () => ({ changed, mark_changed: () => { changed.revision++; changed.dirty = true }, invoke_open_epub: mocks.open }))
vi.mock('@/editor/pending-writes', () => ({ pending_writes: { flush: mocks.flush } }))
vi.mock('@/composables/dirty_meta', () => ({ dirty_meta: { value: [] } }))
vi.mock('@/utils/archive', async() => import('../src/utils/archive'))
vi.mock('@/utils/book-check', async() => import('../src/utils/book-check'))
vi.mock('@/utils/book-repair', async() => import('../src/utils/book-repair'))
vi.mock('@/utils/epub-convert', async() => import('../src/utils/epub-convert'))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
const { useArchive } = await import('../src/stores/archive')

const files = {
    'mimetype': 'application/epub+zip',
    'META-INF/container.xml': '<container><rootfile full-path="OPS/book.opf"/></container>',
    'OPS/book.opf': '<package version="2.0"><manifest><item id="c" href="a.xhtml" media-type="application/xhtml+xml"/><item id="missing" href="lost.png" media-type="image/png"/></manifest><spine><itemref idref="c"/></spine></package>',
    'OPS/a.xhtml': '<html><body><p id="duplicate">甲</p><p id="duplicate">乙</p><a href="a.xhtml#unknown">失效錨點</a><img src="lost.png"/></body></html>',
}

beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    book.dir = 'one'
    book.version = '2.0'
    mocks.parse.mockReset()
    book.save_path = 'original.epub'
    book.is_working = false
    changed.revision = 0
    changed.dirty = false
    mocks.flush.mockResolvedValue(undefined)
    mocks.invoke.mockImplementation(async(command: string) => command === 'book_snapshot' ? files : { content: {}, backup: 'before.epub' })
})

describe('archiving independently of book validation', () => {
    it('keeps failed conversion retryable and does not expose restore for another book', async() => {
        const store = useArchive()
        store.previewConversion()
        mocks.invoke.mockRejectedValue(new Error('conversion failed'))
        await store.apply()
        expect(store.error).toContain('conversion failed')
        expect(store.visible).toBe(true)
        expect(store.canApply).toBe(true)
        expect(store.conversionApplied).toBe(false)
        expect(mocks.invoke).not.toHaveBeenCalledWith('apply_conversion', expect.anything())
        store.backup = 'old-book.epub'
        store.conversionApplied = true
        book.dir = 'another-book'
        book.version = '3.0'
        await nextTick()
        expect(store.backup).toBe('')
        expect(store.canOpenConversion).toBe(false)
    })
    it('opens without converting, converts on apply, and preserves a reopenable restore result', async() => {
        const source = { ...files, 'OPS/book.opf': files['OPS/book.opf'].replace('<manifest>', '<metadata><dc:title>書</dc:title><dc:language>zh-TW</dc:language></metadata><manifest>') }
        mocks.invoke.mockImplementation(async(command: string) => command === 'book_snapshot' ? source : command === 'preview_conversion' ? { token: 'conversion-token', files: { ...source, 'OPS/nav.xhtml': '<nav epub:type="toc"/>' }, chapters: ['OPS/a.xhtml'], changes: [{ path: 'OPS/nav.xhtml', before: 0, after: 24 }] } : { content: {}, backup: 'before-convert.epub' })
        const store = useArchive()
        await store.previewConversion()
        expect(mocks.invoke).not.toHaveBeenCalled()
        expect(store.visible).toBe(true)
        expect(store.canApply).toBe(true)
        mocks.parse.mockImplementation(async() => { book.dir = 'converted'; book.version = '3.0' })
        expect(store.error).toBe('')
        vi.stubGlobal('document', { activeElement: null })
        vi.stubGlobal('HTMLElement', class {})
        await store.apply()
        expect(store.repairs.some(change => change.path === 'OPS/nav.xhtml')).toBe(true)
        expect(store.conversionApplied).toBe(true)
        expect(store.visible).toBe(true)
        expect(store.canApply).toBe(false)
        expect(store.canOpenConversion).toBe(true)
        store.visible = false
        mocks.invoke.mockClear()
        await store.previewConversion()
        expect(store.visible).toBe(true)
        expect(store.backup).toBe('before-convert.epub')
        expect(mocks.invoke).not.toHaveBeenCalled()
        expect(book.save_path).toBe('original.epub')
        expect(changed.dirty).toBe(true)
        expect(mocks.checkFull).toHaveBeenCalledOnce()
        mocks.parse.mockImplementation(async() => { book.dir = 'restored'; book.version = '2.0' })
        mocks.open.mockResolvedValue({})
        await store.restore()
        expect(mocks.open).toHaveBeenCalledWith('before-convert.epub')
        expect(book.save_path).toBe('original.epub')
        expect(store.conversionApplied).toBe(false)
        expect(store.visible).toBe(true)
        vi.unstubAllGlobals()
    })
    it('applies available repairs with remaining manual problems and runs official validation afterwards', async() => {
        const repairable = { ...files, 'OPS/a.xhtml': files['OPS/a.xhtml'].replace('<body>', '<head><title/><title/></head><body>') }
        mocks.invoke.mockImplementation(async(command: string) => command === 'book_snapshot' ? repairable : { content: {}, backup: 'before-repair.epub' })
        const store = useArchive()
        await store.previewRepair()
        expect(store.hasChanges).toBe(true)
        expect(store.remaining.length).toBeGreaterThan(0)
        expect(store.error).toBe('')
        vi.stubGlobal('document', { activeElement: null })
        vi.stubGlobal('HTMLElement', class {})
        await store.apply()
        expect(store.backup).toBe('before-repair.epub')
        expect(mocks.checkFull).toHaveBeenCalledOnce()
        vi.unstubAllGlobals()
    })
    it('previews and applies valid resource moves despite missing resources, anchors and duplicate IDs', async() => {
        const store = useArchive()
        await store.preview()
        expect(store.error).toBe('')
        expect(store.plan?.moves).toContainEqual({ from: 'OPS/a.xhtml', to: 'OPS/Text/a.xhtml' })
        expect(store.plan?.texts['OPS/Text/a.xhtml']).toContain('href="a.xhtml#unknown"')
        expect(store.plan?.texts['OPS/Text/a.xhtml']).toContain('src="../lost.png"')
        expect(mocks.check).not.toHaveBeenCalled()
        expect(mocks.flush).toHaveBeenCalled()
        vi.stubGlobal('document', { activeElement: null })
        vi.stubGlobal('HTMLElement', class {})
        await store.apply()
        expect(store.backup).toBe('before.epub')
        expect(mocks.check).not.toHaveBeenCalled()
        expect(book.save_path).toBe('original.epub')
        expect(changed.dirty).toBe(true)
        vi.unstubAllGlobals()
    })
    it('reports already organized resources without requiring a check', async() => {
        const organized = { ...files, 'OPS/book.opf': files['OPS/book.opf'].replace('href="a.xhtml"', 'href="Text/a.xhtml"'), 'OPS/Text/a.xhtml': files['OPS/a.xhtml'] }
        delete (organized as Record<string, unknown>)['OPS/a.xhtml']
        mocks.invoke.mockResolvedValue(organized)
        const store = useArchive()
        await store.preview()
        expect(store.error).toBe('')
        expect(store.hasChanges).toBe(false)
        expect(mocks.check).not.toHaveBeenCalled()
    })
})
