import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import type * as Monaco from 'monaco-editor'
import type { useEPUB } from '../src/stores/epub'
import type { useOption } from '../src/stores/option'

const io = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: io.read }))
vi.mock('../src/notif', () => ({ notif_warning: vi.fn() }))
vi.mock('emmet-monaco-es', () => ({
    emmetHTML: (monaco: typeof Monaco) => monaco.languages.registerCompletionItemProvider('html', { provideCompletionItems: () => ({ suggestions: [{ insertText: '<div></div>' } as Monaco.languages.CompletionItem] }) }),
    emmetCSS: vi.fn(),
}))
const { registerBookCompletion } = await import('../src/editor/completion-provider')
const { bookCompletionIndex } = await import('../src/editor/completion')

function setup() {
    vi.stubGlobal('window', new EventTarget())
    let provider!: Monaco.languages.CompletionItemProvider
    const providers: Monaco.languages.CompletionItemProvider[] = []
    let dispose!: ()=> void
    let compositionStart!: ()=> void
    let compositionEnd!: ()=> void
    let change!: (e: Monaco.editor.IModelContentChangedEvent)=> void
    let keydown!: (e: Monaco.IKeyboardEvent)=> void
    let content = '<img src="../Images/封',
        revision = 1
    const action = { dispose: vi.fn() }
    const model = {
        getLanguageId: () => 'html',
        getValue: () => content,
        getVersionId: () => revision,
        getOffsetAt: () => content.length,
        getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
    }
    const epub = reactive({ dir: 'book', version: '3.0', is_working: false, current: { id: 'OPS/Text/a.xhtml' }, flat_nodes: {} })
    const option = reactive({ value: { auto_completion: true, completion_shortcut: 'Alt+/' } })
    const editor = {
        getModel: () => model,
        getPosition: () => ({ lineNumber: 1, column: content.length + 1 }),
        updateOptions: vi.fn(),
        hasTextFocus: () => true,
        trigger: vi.fn(),
        onDidCompositionStart: (fn: ()=> void) => {
            compositionStart = fn

            return action
        },
        onDidCompositionEnd: (fn: ()=> void) => {
            compositionEnd = fn

            return action
        },
        onDidChangeModelContent: (fn: typeof change) => {
            change = fn

            return action
        },
        onKeyDown: (fn: typeof keydown) => {
            keydown = fn

            return action
        },
        addAction: vi.fn(() => action),
        onDidDispose: (fn: ()=> void) => { dispose = fn },
    }
    const monaco = {
        languages: {
            CompletionTriggerKind: { Invoke: 0 },
            CompletionItemKind: {},
            CompletionItemInsertTextRule: {},
            registerCompletionItemProvider: (_language: string, p: typeof provider) => {
                provider = p
                providers.push(p)

                return action
            },
            html: { htmlDefaults: { modeConfiguration: {}, setModeConfiguration: vi.fn() } },
        },
        Range: class { constructor(public a: number, public b: number, public c: number, public d: number) {} },
        KeyMod: { Alt: 1, CtrlCmd: 2, Shift: 4 },
        KeyCode: { Slash: 8, Space: 16 },
    }
    registerBookCompletion(monaco as unknown as typeof Monaco, editor as unknown as Monaco.editor.IStandaloneCodeEditor, epub as unknown as ReturnType<typeof useEPUB>, option as unknown as ReturnType<typeof useOption>)
    const complete = () => provider.provideCompletionItems(model as unknown as Monaco.editor.ITextModel, { lineNumber: 1, column: content.length + 1 } as Monaco.Position, {} as Monaco.languages.CompletionContext, { isCancellationRequested: false } as Monaco.CancellationToken)

    return {
        epub,
        option,
        editor,
        complete,
        emmetComplete: () => providers[0].provideCompletionItems(model as unknown as Monaco.editor.ITextModel, { lineNumber: 1, column: content.length + 1 } as Monaco.Position, { triggerKind: 0 }, { isCancellationRequested: false } as Monaco.CancellationToken),
        dispose: () => dispose(),
        compositionStart: () => compositionStart(),
        compositionEnd: () => compositionEnd(),
        type: (value: string) => { content = value; revision++; change({ changes: [{ text: 'a' }] } as Monaco.editor.IModelContentChangedEvent) },
        manualKey: () => keydown({ browserEvent: { key: '/', code: 'Slash', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false }, preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as Monaco.IKeyboardEvent),
    }
}
describe('補全接線與狀態隔離', () => {
    beforeEach(() => {
        io.read.mockReset()
        io.read.mockResolvedValue({ 'OPS/Images/封面.png': null })
    })
    it('屬性路徑內不提供 Emmet 標記，避免 Tab 插入錯誤內容', async() => {
        const s = setup(),
            result = await s.emmetComplete()
        expect(result?.suggestions).toEqual([])
        s.dispose()
    })
    it('實際取代範圍與中文路徑篩選文字可交給 Monaco，讀取不標記修改', async() => {
        const s = setup(),
            result = await s.complete()
        expect(result?.suggestions[0].insertText).toBe('../Images/%E5%B0%81%E9%9D%A2.png')
        expect(result?.suggestions[0].filterText).toContain('../Images/封')
        expect(io.read).toHaveBeenCalledTimes(1)
        await s.complete()
        expect(io.read).toHaveBeenCalledTimes(1)
        s.dispose()
    })
    it('換書時立即隔離舊結果，尚未完成的建議不進入新書', async() => {
        let finish!: (value: object)=> void
        io.read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
        const s = setup(),
            pending = s.complete()
        s.epub.dir = 'other'
        finish({ 'OPS/Images/old.png': null })
        const stale = await pending
        expect(stale?.suggestions).toEqual([])
        await nextTick()
        expect(bookCompletionIndex.paths).not.toContain('OPS/Images/old.png')
        s.dispose()
    })
    it('組字期間不建議，關閉自動提示後手動補全仍可用', async() => {
        vi.useFakeTimers()
        const s = setup()
        s.compositionStart()
        s.type('<img src="../Images/封')
        await vi.advanceTimersByTimeAsync(150)
        expect(s.editor.trigger).not.toHaveBeenCalledWith('epub', 'editor.action.triggerSuggest', {})
        const composing = await s.complete()
        expect(composing?.suggestions).toEqual([])
        s.compositionEnd(); s.option.value.auto_completion = false
        s.type('<img src="../Images/封')
        await vi.advanceTimersByTimeAsync(150)
        const manual = await s.complete()
        expect(manual?.suggestions).toHaveLength(1)
        s.manualKey()
        expect(s.editor.trigger).toHaveBeenCalledWith('epub', 'editor.action.triggerSuggest', {})
        s.editor.trigger.mockClear()
        window.dispatchEvent(new Event('ebookcode-complete-alt'))
        expect(s.editor.trigger).toHaveBeenCalledWith('epub', 'editor.action.triggerSuggest', {})
        s.dispose(); vi.useRealTimers()
    })
    it('輸入觸發使用 Monaco 自動模式，空清單不顯示無建議面板', async() => {
        vi.useFakeTimers()
        const s = setup()
        s.type('<img alt="說明')
        await vi.advanceTimersByTimeAsync(150)
        expect(s.editor.trigger).toHaveBeenCalledWith('epub', 'editor.action.triggerSuggest', { auto: true })
        s.dispose(); vi.useRealTimers()
    })
    it('同書的新讀取開始後，前一個等待中的補全不回傳舊索引', async() => {
        let first!: (files: object)=> void,
            second!: (files: object)=> void
        io.read.mockImplementationOnce(() => new Promise(resolve => { first = resolve }))
        io.read.mockImplementationOnce(() => new Promise(resolve => { second = resolve }))
        const s = setup()
        bookCompletionIndex.update('OPS/Images/封舊.png', '')
        const pending = s.complete()
        bookCompletionIndex.onInvalidate!()
        first({})
        const stale = await pending
        expect(stale?.suggestions).toEqual([])
        second({})
        await nextTick()
        s.dispose()
    })
    it('換書時原樹尚未更新且快照讀取失敗，不保留前書檔名', async() => {
        vi.useFakeTimers()
        const s = setup()
        await s.complete()
        Object.assign(s.epub.flat_nodes, { 'OPS/Images/前書.png': { id: 'OPS/Images/前書.png', type: 'image' } })
        io.read.mockRejectedValue(new Error('讀取失敗'))
        s.epub.dir = 'other'
        for (const path of Object.keys(s.epub.flat_nodes)) Reflect.deleteProperty(s.epub.flat_nodes, path)
        Object.assign(s.epub.flat_nodes, { 'OPS/Images/新書.png': { id: 'OPS/Images/新書.png', type: 'image' } })
        await vi.advanceTimersByTimeAsync(100)
        expect(bookCompletionIndex.paths).not.toContain('OPS/Images/前書.png')
        expect(bookCompletionIndex.paths).toContain('OPS/Images/新書.png')
        s.dispose(); vi.useRealTimers()
    })
})
