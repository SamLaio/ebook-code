import type * as Monaco from 'monaco-editor'
import { emmetCSS, emmetHTML } from 'emmet-monaco-es'
import { nextTick, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import type { useEPUB } from '../stores/epub'
import type { useOption } from '../stores/option'
import { notif_warning } from '../notif'
import { allowedTags, bookCompletionIndex, canSuggest, completeBook } from './completion'
import type { CompletionFiles } from './completion'

export function registerBookCompletion(monaco: typeof Monaco, editor: Monaco.editor.IStandaloneCodeEditor, epub: ReturnType<typeof useEPUB>, option: ReturnType<typeof useOption>) {
    const disposables: Monaco.IDisposable[] = []
    let composing = false,
        ready: Promise<void> = Promise.resolve(),
        refreshTimer: ReturnType<typeof setTimeout> | undefined,
        suggestTimer: ReturnType<typeof setTimeout> | undefined
    let loadedDir: string | undefined
    let disposed = false
    const refresh = () => {
        const dir = epub.dir
        ready = bookCompletionIndex.load(dir, async() => dir ? invoke<CompletionFiles>('book_snapshot', { dir }) : {}).catch(() => {
            if (epub.dir === dir && dir) notif_warning('書內補全索引讀取失敗，仍可提示目前文件與已知檔名。')
        })
        nextTick(() => {
            if (!disposed && epub.dir === dir) bookCompletionIndex.seed(Object.values(epub.flat_nodes).filter(node => node.type !== 'folder')
                .map(node => node.id))
        })
    }
    bookCompletionIndex.onInvalidate = refresh
    const stop = watch(() => `${epub.dir}\0${Object.keys(epub.flat_nodes).join('\n')}`, () => {
        clearTimeout(refreshTimer)

        // 換書立即隔離索引；同書結構調整合併成一次背景讀取。
        if (epub.dir === loadedDir) { refreshTimer = setTimeout(refresh, 50) }
        else { loadedDir = epub.dir; refresh() }
    }, { immediate: true, flush: 'sync' })
    const applicable = (model: Monaco.editor.ITextModel, position: Monaco.Position) => !!epub.dir && !epub.is_working && !composing && model === editor.getModel() && canSuggest(epub.current.id, model.getValue(), model.getOffsetAt(position))
    const wrapEmmet = (provider: Monaco.languages.CompletionItemProvider): Monaco.languages.CompletionItemProvider => ({
        ...provider,
        async provideCompletionItems(model, position, context, token) {
            const dir = epub.dir,
                path = epub.current.id,
                revision = model.getVersionId()
            const prefix = model.getValue().slice(0, model.getOffsetAt(position))

            // 標記與屬性值由 EPUB 提供者處理，Emmet 只處理正文中的手動縮寫及 CSS 宣告。
            if (model.getLanguageId() !== 'css' && canSuggest(path, model.getValue(), model.getOffsetAt(position))) return { suggestions: [] }
            if (model.getLanguageId() === 'css' && /(?:url\(\s*["']?|@import\s+["'])[^"'()]*$/i.test(prefix)) return { suggestions: [] }
            const manualAbbreviation = context.triggerKind === monaco.languages.CompletionTriggerKind.Invoke && /\.(?:xhtml|html|htm)$/i.test(path) && /(?:^|[\n>])\s*[a-z][^\s<]*$/i.test(model.getValue().slice(0, model.getOffsetAt(position)))
            if (!applicable(model, position) && !(manualAbbreviation && !composing && !!dir && !epub.is_working)) return { suggestions: [] }
            const items = await provider.provideCompletionItems(model, position, context, token)
            if (!items || token.isCancellationRequested || composing || dir !== epub.dir || path !== epub.current.id || revision !== model.getVersionId()) return { suggestions: [] }
            const permitted = new Set(allowedTags(Number.parseInt(epub.version)))

            return {
                ...items,
                suggestions: items.suggestions.filter(item => {
                    if (model.getLanguageId() === 'css') return true

                    // Emmet 縮寫保留，但不建議目前 EPUB 版本不適用的標記。
                    return [...item.insertText.matchAll(/<\/?([a-z][\w-]*)/gi)].every(match => permitted.has(match[1].toLowerCase()))
                }),
            }
        },
    })
    const emmetMonaco = {
        ...monaco,
        languages: {
            ...monaco.languages,
            registerCompletionItemProvider: (selector: Monaco.languages.LanguageSelector, provider: Monaco.languages.CompletionItemProvider) => {
                const disposable = monaco.languages.registerCompletionItemProvider(selector, wrapEmmet(provider))
                disposables.push(disposable)

                return disposable
            },
        },
    }
    emmetHTML(emmetMonaco); emmetCSS(emmetMonaco)

    // HTML5 的內建清單不區分 EPUB 2／3；標記補全改由書籍提供者統一處理。
    monaco.languages.html.htmlDefaults.setModeConfiguration({ ...monaco.languages.html.htmlDefaults.modeConfiguration, completionItems: false })
    const provider: Monaco.languages.CompletionItemProvider = {
        triggerCharacters: ['<', '/', '"', '\'', '#', '.', ':', ' '],
        async provideCompletionItems(model, position, _context, token) {
            const path = epub.current.id,
                dir = epub.dir,
                revision = model.getVersionId()
            if (!applicable(model, position)) return { suggestions: [] }
            const loading = ready
            await loading
            if (loading !== ready || token.isCancellationRequested || composing || path !== epub.current.id || dir !== epub.dir || revision !== model.getVersionId()) return { suggestions: [] }
            const text = model.getValue(),
                offset = model.getOffsetAt(position)
            const suggestions = completeBook(bookCompletionIndex, { path, version: Number.parseInt(epub.version), text, offset })

            return {
                suggestions: suggestions.map(item => {
                    const start = model.getPositionAt(item.start),
                        end = model.getPositionAt(item.end)
                    const kinds = monaco.languages.CompletionItemKind
                    const kind = item.snippet ? kinds.Snippet : item.kind === 'file' ? kinds.File : item.kind === 'reference' ? kinds.Reference : item.kind === 'class' ? kinds.Class : item.kind === 'property' ? kinds.Property : kinds.Value

                    return {
                        label: { label: item.label, description: item.source || item.detail },
                        kind,
                        insertText: item.insertText,
                        filterText: item.kind === 'file' || item.kind === 'reference' ? model.getValue().slice(item.start, offset) + item.label : item.label,
                        sortText: `0-${item.label}`,
                        detail: item.detail,
                        documentation: item.source ? `${item.detail}：${item.source}` : item.detail,
                        range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
                        insertTextRules: item.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
                    }
                }),
            }
        },
    }
    for (const language of ['html', 'xhtml', 'xml', 'css']) disposables.push(monaco.languages.registerCompletionItemProvider(language, provider))
    editor.updateOptions({ quickSuggestions: false, wordBasedSuggestions: 'off', suggestOnTriggerCharacters: false, acceptSuggestionOnEnter: 'smart', suggest: { showWords: false } })
    disposables.push(editor.onDidCompositionStart(() => { composing = true; clearTimeout(suggestTimer); editor.trigger('epub', 'hideSuggestWidget', {}) }))
    disposables.push(editor.onDidCompositionEnd(() => { composing = false }))
    const nativeAlt = () => {
        if (!composing && option.value.completion_shortcut === 'Alt+/' && editor.hasTextFocus()) editor.trigger('epub', 'editor.action.triggerSuggest', {})
    }
    window.addEventListener('ebookcode-complete-alt', nativeAlt)
    disposables.push(editor.onKeyDown(event => {
        const key = event.browserEvent
        if (key.key === 'Escape') clearTimeout(suggestTimer)
        if (composing || key.isComposing) return
        const shortcut = option.value.completion_shortcut || 'Ctrl+Space'
        const space = key.key === ' ' || key.code === 'Space'
        const slash = key.key === '/' || key.code === 'Slash'
        const control = key.ctrlKey || key.metaKey
        const matches = shortcut === 'Alt+/' ? key.altKey && !control && slash : control && !key.altKey && space && key.shiftKey === (shortcut === 'Ctrl+Shift+Space')
        if (matches) {
            event.preventDefault(); event.stopPropagation(); clearTimeout(suggestTimer)
            editor.trigger('epub', 'editor.action.triggerSuggest', {})
        }
    }))
    disposables.push(editor.onDidChangeModelContent(event => {
        clearTimeout(suggestTimer)
        if (event.isFlush || event.isUndoing || event.isRedoing || composing || event.changes.length !== 1 || event.changes[0].text.length > 2) return
        suggestTimer = setTimeout(() => {
            const model = editor.getModel(),
                position = editor.getPosition()
            if (option.value.auto_completion !== false && editor.hasTextFocus() && model && position && applicable(model, position)) editor.trigger('epub', 'editor.action.triggerSuggest', { auto: true })
        }, 100)
    }))
    const action = editor.addAction({
        id: 'ebookcode.complete',
        label: '書內智慧補全',
        precondition: 'editorTextFocus',
        run: () => {
            if (!composing) editor.trigger('epub', 'editor.action.triggerSuggest', {})
        },
    })
    editor.onDidDispose(() => {
        disposed = true
        stop(); action.dispose(); clearTimeout(refreshTimer); clearTimeout(suggestTimer)
        window.removeEventListener('ebookcode-complete-alt', nativeAlt)
        bookCompletionIndex.onInvalidate = undefined
        for (const disposable of disposables) disposable.dispose()
    })
}
