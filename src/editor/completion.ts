import { load } from 'cheerio'
import { resolveLink } from '../utils/book-check'
import { relative } from '../utils/path'

export type CompletionFiles = Record<string, string | null>
export interface BookSuggestion {
    label: string
    insertText: string
    start: number
    end: number
    detail: string
    source?: string
    snippet?: boolean
    kind?: 'class' | 'file' | 'property' | 'reference' | 'snippet' | 'value'
}
interface DocumentIndex { ids: string[], classes: string[], styles: string[], imports: string[] }
const htmlPath = /\.(?:xhtml|html|htm|svg)$/i
const cssPath = /\.css$/i
const cssIdentifier = /\.((?:\\(?:[\da-f]{1,6}\s?|.)|[\w\u0080-\uFFFF-])+)/gi
const decodeCSS = (value: string) => value.replace(/\\([\da-f]{1,6}\s?|.)/gi, (_, code: string) => /^[\da-f]{1,6}\s?$/i.test(code) ? String.fromCodePoint(Math.min(Number.parseInt(code, 16) || 0xFFFD, 0x10FFFF)) : code)
function cssIndex(text: string): DocumentIndex {
    const clean = text.replace(/\/\*[\S\s]*?(?:\*\/|$)/g, '')
    const selectors = [...clean.replace(/@import\s+[^;]*;/gi, '').matchAll(/([^{}]*){/g)].map(match => match[1].replace(/"(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\])*(?:'|$)/g, '')).filter(selector => !selector.trim().startsWith('@'))
    const classes = selectors.flatMap(selector => [...selector.matchAll(cssIdentifier)].map(match => decodeCSS(match[1])))
    const imports = [...clean.matchAll(/@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))|"([^"]*)"|'([^']*)')/gi)].map(match => match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5])

    return { ids: [], classes: [...new Set(classes)], styles: [], imports }
}
function documentIndex(path: string, text: string): DocumentIndex {
    if (cssPath.test(path)) return cssIndex(text)
    const $ = load(text, { xmlMode: true })
    const ids: string[] = [],
        classes: string[] = [],
        styles: string[] = []
    $('*').each((_, element) => {
        const node = $(element),
            id = node.attr('id') || node.attr('xml:id')
        if (id) ids.push(id)
        classes.push(...(node.attr('class') || '').split(/\s+/).filter(Boolean))
        if ('tagName' in element && element.tagName === 'link' && /(?:^|\s)stylesheet(?:\s|$)/i.test(node.attr('rel') || '')) {
            const href = node.attr('href'); if (href) styles.push(href)
        }
        if ('tagName' in element && element.tagName === 'style') classes.push(...cssIndex(node.text()).classes)
    })

    return { ids: [...new Set(ids)], classes: [...new Set(classes)], styles, imports: [] }
}

export class CompletionIndex {
    private files: CompletionFiles = {}
    private parsed = new Map<string, { text: string, data: DocumentIndex }>()
    private writes = new Map<string, string>()
    private generation = 0
    private book = ''
    private seeded = new Set<string>()
    onInvalidate?: ()=> void

    get paths() { return Object.keys(this.files) }

    replace(files: CompletionFiles) {
        this.files = { ...files }; this.parsed.clear(); this.writes.clear(); this.seeded.clear()
    }

    seed(paths: string[]) {
        const current = new Set(paths)
        for (const path of this.seeded) if (!current.has(path)) {
            if (this.files[path] === null) delete this.files[path]
            this.seeded.delete(path)
        }
        for (const path of paths) if (!(path in this.files)) { this.files[path] = null; this.seeded.add(path) }
    }

    update(path: string, text: string) {
        this.files[path] = text; this.writes.set(path, text); this.parsed.delete(path)
    }

    updateForBook(book: string, path: string, text: string) {
        if (book && book === this.book) this.update(path, text)
    }

    invalidate() { this.forgetWrites(); this.onInvalidate?.() }

    async load(book: string, read: ()=> Promise<CompletionFiles>) {
        const generation = ++this.generation
        if (book !== this.book) { this.book = book; this.replace({}) }
        const files = await read()
        if (generation !== this.generation) return
        for (const [path, text] of this.writes) if (path in files) files[path] = text
        for (const path of this.writes.keys()) if (!(path in files)) this.writes.delete(path)
        this.files = files; this.parsed.clear(); this.seeded.clear()
    }

    forgetWrites() { this.writes.clear() }

    document(path: string, override?: string) {
        const text = override ?? this.files[path]
        if (typeof text !== 'string') return undefined
        const cached = this.parsed.get(path)
        if (cached?.text === text) return cached.data
        const data = documentIndex(path, text)
        this.parsed.set(path, { text, data })

        return data
    }

    classes(path: string, text: string) {
        const own = this.document(path, text)!,
            result = new Map(own.classes.map(name => [name, path]))
        const visited = new Set<string>()
        const visit = (source: string, href: string) => {
            const target = resolveLink(source, href)?.path
            if (!target || visited.has(target)) return
            visited.add(target)
            const sheet = this.document(target)
            if (!sheet) return
            for (const name of sheet.classes) if (!result.has(name)) result.set(name, target)
            for (const imported of sheet.imports) visit(target, imported)
        }
        for (const href of own.styles) visit(path, href)

        return result
    }
}

const commonTags = 'html head title meta link style body div p span h1 h2 h3 h4 h5 h6 a img br hr em strong b i u s small sub sup blockquote pre code ol ul li dl dt dd table caption colgroup col thead tbody tfoot tr th td abbr acronym address cite dfn kbd samp var q ins del ruby rb rt rp rbc rtc bdo'.split(' ')
const newTags = 'section article aside nav header footer main figure figcaption audio video source track mark time wbr details summary'.split(' ')
const emptyTags = new Set('meta link img br hr col source track wbr'.split(' '))
export const allowedTags = (version: number) => version >= 3 ? [...commonTags, ...newTags] : commonTags
const tagAttributes: Record<string, string[]> = {
    html: ['xmlns', 'xmlns:epub', 'lang', 'xml:lang'],
    a: ['href', 'rel', 'type'],
    img: ['src', 'alt', 'width', 'height'],
    link: ['href', 'rel', 'type', 'media'],
    meta: ['name', 'content'],
    style: ['type', 'media'],
    audio: ['src', 'controls', 'preload', 'loop'],
    video: ['src', 'controls', 'poster', 'width', 'height', 'preload'],
    source: ['src', 'type'],
    td: ['colspan', 'rowspan', 'headers'],
    th: ['colspan', 'rowspan', 'scope'],
    ol: ['start'],
}
const vocabulary: Record<string, string> = {
    'chapter': '章',
    'part': '部',
    'section': '節',
    'titlepage': '書名頁',
    'cover': '封面',
    'toc': '目錄',
    'landmarks': '地標導覽',
    'page-list': '頁碼導覽',
    'pagebreak': '頁碼分界',
    'noteref': '註腳參照',
    'footnote': '註腳',
    'endnote': '章末註',
    'bibliography': '參考書目',
    'index': '索引',
    'foreword': '推薦序',
    'preface': '前言',
    'introduction': '導言',
    'bodymatter': '正文',
    'frontmatter': '前置內容',
    'backmatter': '後置內容',
    'acknowledgments': '謝辭',
    'dedication': '獻詞',
}
interface TagContext { start: number, name: string, closing: boolean, stack: string[], valueStart?: number }

// 逐字掃描未完成的標籤；引號中的 <、> 與註解不會改變標籤邊界。
function tagContext(text: string, offset: number): TagContext | null {
    const stack: string[] = []
    let cursor = 0
    while (cursor < offset) {
        const start = text.indexOf('<', cursor)
        if (start < 0 || start >= offset) return null
        if (text.startsWith('<!--', start) || text.startsWith('<![CDATA[', start)) {
            const marker = text.startsWith('<!--', start) ? '-->' : ']]>',
                end = text.indexOf(marker, start + 4)
            if (end < 0 || end + marker.length > offset) return null
            cursor = end + marker.length; continue
        }
        const match = /^<(\/?)([\w:-]*)/.exec(text.slice(start))!
        const name = match[2].toLowerCase(),
            closing = !!match[1]
        let quote = '',
            valueStart: number | undefined,
            end = start + match[0].length
        for (; end < offset; end++) {
            const char = text[end]
            if (quote) { if (char === quote) { quote = ''; valueStart = undefined } }
            else if (char === '"' || char === '\'') { quote = char; valueStart = end + 1 }
            else if (char === '>') break
        }
        if (end >= offset) return { start, name, closing, stack, valueStart }
        if (closing) { const found = stack.lastIndexOf(name); if (found >= 0) stack.splice(found) }
        else if (name && !emptyTags.has(name) && !/\/\s*>$/.test(text.slice(start, end + 1))) stack.push(name)
        cursor = end + 1
        if (!closing && ['script', 'style'].includes(name)) {
            const close = text.toLowerCase().indexOf(`</${name}`, cursor)
            if (close < 0 || close >= offset) return null
            cursor = close
        }
    }

    return null
}
export function canSuggest(path: string, text: string, offset: number) {
    if (cssPath.test(path)) {
        const prefix = text.slice(0, offset)
        let quote = '',
            comment = false
        for (let i = 0; i < prefix.length; i++) {
            const char = prefix[i],
                next = prefix[i + 1]
            if (comment) { if (char === '*' && next === '/') { comment = false; i++ } }
            else if (quote) { if (char === '\\') i++; else if (char === quote) quote = '' }
            else if (char === '/' && next === '*') { comment = true; i++ }
            else if (char === '"' || char === '\'') quote = char
        }

        return !comment && (!quote || /(?:url\(\s*["']?|@import\s+["'])[^"'()]*$/i.test(prefix))
    }

    return htmlPath.test(path) && !!tagContext(text, offset)
}
const encodeComponent = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16)
    .toUpperCase()}`)
const encodePath = (path: string) => path.split('/').map(encodeComponent)
    .join('/')
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
const external = (value: string) => /^[a-z][\w+.-]*:|^\/\//i.test(value)

function snippets(index: CompletionIndex, path: string, text: string, version: number) {
    const ids = index.document(path, text)?.ids || []
    let n = 1; while (ids.includes(`fn${n}`) || ids.includes(`fnref${n}`)) n++
    const ns = 'xmlns:epub="http://www.idpf.org/2007/ops" '
    const image = index.paths.find(p => /\.(?:png|jpe?g|gif|svg)$/i.test(p))
    const imagePath = image ? encodePath(relative(image, path)) : ''
    const aside = version >= 3 ? 'aside' : 'div'

    return [
        { label: 'epub-image', detail: '圖片與替代文字', insertText: `img src="\${1:${imagePath}}" alt="\${2:圖片說明}" />$0` },
        { label: 'epub-link', detail: '書內連結', insertText: 'a href="${1:}">${2:連結文字}</a>$0' },
        { label: 'epub-footnote', detail: '註腳與雙向返回連結（自動避開既有 ID）', insertText: `p><a ${version >= 3 ? `${ns}epub:type="noteref" ` : ''}id="fnref${n}" href="#fn${n}">\${1:註${n}}</a></p>\n<${aside} ${version >= 3 ? `${ns}epub:type="footnote" ` : 'class="footnote" '}id="fn${n}"><p>\${2:註腳內容} <a href="#fnref${n}">返回</a></p></${aside}>$0` },
    ]
}

export function completeBook(index: CompletionIndex, request: { path: string, version: number, text: string, offset: number }): BookSuggestion[] {
    const { path, version, text, offset } = request
    const prefix = text.slice(0, offset),
        isCSS = cssPath.test(path)
    if (!isCSS && !htmlPath.test(path)) return []
    const result: BookSuggestion[] = []
    const add = (label: string, insertText: string, start: number, end: number, detail: string, kind?: BookSuggestion['kind'], source?: string, snippet = false) => result.push({ label, insertText, start, end, detail, kind, source, snippet })
    const files = (value: string, start: number, end: number, accept: (path: string)=> boolean) => {
        if (external(value) || value.startsWith('/')) return
        const hash = value.indexOf('#')
        if (hash >= 0) {
            const target = resolveLink(path, value)
            if (!target?.path) return
            const document = index.document(target.path, target.path === path ? text : undefined)
            for (const id of document?.ids || []) {
                if (!id.toLowerCase().includes(target.fragment.toLowerCase())) continue
                const insert = value.slice(0, hash + 1) + encodeComponent(id)
                add(id, insert, start, end, 'ID 錨點', 'reference', target.path)
            }
        }
        else {
            for (const target of index.paths.filter(accept)) {
                const insert = encodePath(relative(target, path))
                let decoded = value
                try { decoded = decodeURIComponent(value) }
                catch (_) { /* 尚未輸入完整的百分比編碼。 */ }
                if (insert.toLowerCase().includes(value.toLowerCase()) || relative(target, path).toLowerCase()
                    .includes(decoded.toLowerCase())) {
                    add(target.split('/').pop()!, insert, start, end, '書內資源', 'file', target)
                }
            }
        }
    }
    if (isCSS) {
        if (!canSuggest(path, text, offset)) return []
        const clean = prefix.replace(/\/\*[\S\s]*?\*\//g, '')
        if (clean.lastIndexOf('/*') > clean.lastIndexOf('*/')) return []
        const url = /(?:url\(\s*(["']?)|@import\s+(["']))([^\s"'()]*)$/i.exec(prefix)
        if (url) {
            const value = url[3],
                start = offset - value.length,
                quote = url[1] || url[2]
            const suffix = text.slice(offset)
            const closed = quote ? new RegExp(`^([^${quote}\\r\\n]*)${quote}\\s*(?:\\)|;|$)`).exec(suffix) : null
            const tail = closed?.[1] ?? suffix.match(quote ? new RegExp(`^[^${quote});{}\\r\\n]*`) : /^[^\s"');}]*/)?.[0] ?? ''
            files(value, start, offset + tail.length, target => {
                if (url[2] || /@import\s+(?:url\(\s*["']?)?[^"'()]*$/i.test(prefix)) return cssPath.test(target) && target !== path

                return /@font-face\s*{[^{}]*$/i.test(prefix) ? /\.(?:ttf|otf|woff2?)$/i.test(target) : /\.(?:png|jpe?g|gif|svg|webp|avif)$/i.test(target)
            })
        }

        return result
    }
    const tag = tagContext(text, offset)
    if (!tag) return []
    const inside = text.slice(tag.start, offset)
    const tagName = /^<\/?[\w:-]*$/.test(inside)
    if (tagName) {
        const start = tag.start + (tag.closing ? 2 : 1),
            tail = /^[\w:-]*/.exec(text.slice(offset))![0]
        const names = tag.closing ? [...new Set(tag.stack.slice().reverse())] : allowedTags(version)
        for (const name of names.filter(name => name.startsWith(tag.name))) add(name, name, start, offset + tail.length, tag.closing ? '關閉尚未結束的標籤' : 'XHTML 標籤')
        const suffix = text.slice(offset + tail.length)
        const closing = /^[\t ]*>/.exec(suffix)
        if (!tag.closing && (closing || /^[\t ]*(?:\r?\n|$)/.test(suffix))) for (const item of snippets(index, path, text, version).filter(item => item.label.startsWith(tag.name) && (item.label !== 'epub-footnote' || tag.stack.every(name => ['html', 'body', 'div', 'section', 'article', 'aside', 'main'].includes(name))))) {
            add(item.label, item.insertText, start, offset + tail.length + (closing?.[0].length || 0), item.detail, 'snippet', undefined, true)
        }

        return result
    }
    if (tag.closing) return []
    const valueMatch = tag.valueStart === undefined ? null : /([\w:-]+)\s*=\s*$/.exec(text.slice(tag.start, tag.valueStart - 1))
    if (valueMatch) {
        const attribute = valueMatch[1],
            quote = text[tag.valueStart! - 1],
            value = text.slice(tag.valueStart, offset)
        const tail = text.slice(offset).match(new RegExp(`^[^${quote}<>\\r\\n]*`))![0],
            end = offset + tail.length,
            start = offset - value.length
        const attrs = attribute.toLowerCase()
        if (attrs === 'href' || attrs === 'src' || attrs === 'poster' || attrs === 'xlink:href') {
            files(value, start, end, target => {
                if (attrs === 'poster' || tag.name === 'img' || tag.name === 'image') return /\.(?:png|jpe?g|gif|svg|webp|avif)$/i.test(target)
                if (tag.name === 'link') return cssPath.test(target)
                if (tag.name === 'audio') return version >= 3 && /\.(?:mp3|m4a|aac|ogg|wav)$/i.test(target)
                if (tag.name === 'video') return version >= 3 && /\.(?:mp4|m4v|webm|ogv)$/i.test(target)

                return !/^(?:META-INF\/|mimetype$)/.test(target)
            })
        }
        else if (attrs === 'class' || attrs === 'epub:type' && version >= 3) {
            const word = /\S*$/.exec(value)![0],
                used = new Set(value.split(/\s+/).slice(0, -1))
            const wordEnd = offset + (/^\S*/.exec(tail)?.[0].length || 0)
            const choices = attrs === 'class' ? index.classes(path, text) : new Map(Object.entries(vocabulary))
            for (const [name, source] of choices) {
                if (attrs === 'epub:type' && ['toc', 'landmarks', 'page-list'].includes(name) && tag.name !== 'nav') continue
                if (attrs === 'epub:type' && name === 'noteref' && tag.name !== 'a') continue
                if (!used.has(name) && name !== word && name.startsWith(word)) add(name, escapeAttribute(name), offset - word.length, wordEnd, attrs === 'class' ? 'CSS 類別' : source, attrs === 'class' ? 'class' : 'value', attrs === 'class' ? source : undefined)
            }
        }

        return result
    }

    // 尚在已關閉的引號後才提供屬性名稱，不把文字值誤認為屬性。
    if (/["']/.test(inside.replace(/"[^"]*"|'[^']*'/g, ''))) return []
    const word = /[\w:-]*$/.exec(inside)![0],
        tail = /^[\w:-]*/.exec(text.slice(offset))![0]
    const start = offset - word.length
    const hasValue = /^\s*=/.test(text.slice(offset + tail.length))
    const tagSource = /^<[^"'<>]*(?:(?:"[^"]*"|'[^']*')[^"'<>]*)*/.exec(text.slice(tag.start))?.[0] || inside
    const used = new Set([...tagSource.matchAll(/([\w:-]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]*)/g)]
        .filter(match => !hasValue || tag.start + match.index !== start)
        .map(match => match[1]))
    const attributes = ['id', 'class', 'title', 'xml:lang', 'dir', ...tagAttributes[tag.name] || [], ...version >= 3 ? ['epub:type', 'lang', 'role', 'aria-label', 'hidden'] : []]
    const root = /<html\b[^>]*>/i.exec(text)?.[0] || ''
    const namespacePattern = /xmlns:epub\s*=\s*["']http:\/\/www\.idpf\.org\/2007\/ops["']/
    for (const name of new Set(attributes)) if (!used.has(name) && name !== word && name.startsWith(word)) {
        const namespace = name === 'epub:type' && !used.has('xmlns:epub') && !namespacePattern.test(root) && !namespacePattern.test(inside) ? 'xmlns:epub="http://www.idpf.org/2007/ops" ' : ''
        add(name, hasValue ? `${namespace}${name}` : `${namespace}${name}="\${1}"$0`, start, offset + tail.length, 'XHTML 屬性', 'property', undefined, !hasValue)
    }

    return result
}

export const bookCompletionIndex = new CompletionIndex()
