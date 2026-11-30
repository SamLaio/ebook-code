import { load } from 'cheerio'

export interface BookProblem {
    severity: 'error' | 'warning'
    code: string
    message: string
    path: string
    line: number
}

export type BookFiles = Record<string, string | null>

// Resolve EPUB URLs independently of the Windows filesystem; never fetch external URLs.
function resolveLink(source: string, href: string) {
    if (/^[a-z][\w+.-]*:|^\/\//i.test(href)) {
        return null
    }
    const [location, fragment = ''] = href.split('#')
    const decode = (s: string) => decodeURIComponent(s)
    try {
        const path = decode(location.split('?')[0])
        const segments = (path ? `${source.slice(0, source.lastIndexOf('/') + 1)}${path}` : source).split('/')
        const normalized: string[] = []
        if (path.startsWith('/') || path.includes('\\')) {
            return { path: '', fragment: '' }
        }
        for (const segment of segments) {
            if (segment === '..') {
                if (!normalized.length) {
                    return { path: '', fragment: '' }
                }
                normalized.pop()
            }
            else if (segment && segment !== '.') {
                normalized.push(segment)
            }
        }

        return { path: normalized.join('/'), fragment: decode(fragment) }
    }
    catch (_) {
        return { path: '', fragment: '' }
    }
}

export function checkBook(files: BookFiles): BookProblem[] {
    const issues: BookProblem[] = []
    const docs = new Map<string, ReturnType<typeof load>>()
    const ids = new Map<string, Set<string>>()
    const add = (path: string, code: string, message: string, index = 0, severity: BookProblem['severity'] = 'error') => {
        issues.push({ path, code, message, severity, line: (files[path]?.slice(0, index).match(/\n/g)?.length ?? 0) + 1 })
    }
    const has = (path: string) => Object.prototype.hasOwnProperty.call(files, path)
    for (const [path, text] of Object.entries(files)) {
        if (text === null || !/\.(?:opf|ncx|xml|xhtml|html|htm|svg)$/i.test(path)) {
            continue
        }
        if (typeof DOMParser !== 'undefined') {
            const parsed = new DOMParser().parseFromString(text, 'application/xml')
            const error = parsed.querySelector('parsererror')
            if (error) {
                const line = Number(error.textContent?.match(/line (\d+)/)?.[1] ?? 1)
                issues.push({ path, code: 'xml-invalid', severity: 'error', message: 'XML 格式錯誤，請檢查標籤、屬性或字元跳脫。', line })
                continue
            }
        }
        const $ = load(text, { xmlMode: true, withStartIndices: true })
        docs.set(path, $)
        const found = new Set<string>()
        $('[id], [xml\\:id]').each((_, el) => {
            const id = $(el).attr('id') || $(el).attr('xml:id') || ''
            if (found.has(id)) {
                add(path, 'duplicate-id', `重複的 ID：${id}`, el.startIndex ?? 0)
            }
            found.add(id)
        })
        ids.set(path, found)
    }

    if (files.mimetype !== 'application/epub+zip') {
        add('mimetype', 'mimetype', 'mimetype 必須為 application/epub+zip。')
    }
    const container = 'META-INF/container.xml'
    const root = docs.get(container)?.('rootfile').first()
        .attr('full-path') ?? ''
    const target = root ? resolveLink('', root) : null
    const opfPath = target?.path ?? ''
    const opf = docs.get(opfPath)
    if (opf) {
        const packageEl = opf('package')
        if (packageEl.length !== 1) {
            add(opfPath, 'package-root', 'OPF 必須包含一個 package 元素。')
        }
        for (const [name, label] of [['title', '書名'], ['language', '語言'], ['identifier', '識別碼']]) {
            if (!opf(`metadata > dc\\:${name}, metadata > ${name}`).text()
                .trim()) {
                add(opfPath, `metadata-${name}`, `缺少必要的中繼資料：${label}。`)
            }
        }
        const uid = packageEl.attr('unique-identifier')
        if (!uid || !opf('metadata > *').toArray()
            .some(el => opf(el).attr('id') === uid && el.tagName.split(':').pop() === 'identifier')) {
            add(opfPath, 'package-identifier', 'package 的 unique-identifier 未指向中繼資料中的識別碼。')
        }
        const manifest = new Map<string, { path: string, media: string }>()
        const hrefs = new Set<string>()
        const listedPaths = new Set<string>([opfPath])
        const navs: string[] = []
        opf('manifest > item').each((_, el) => {
            const item = opf(el)
            const id = item.attr('id') ?? ''
            const href = item.attr('href') ?? ''
            const media = item.attr('media-type') ?? ''
            const resolved = resolveLink(opfPath, href)
            if (resolved?.path) {
                listedPaths.add(resolved.path)
            }
            const index = el.startIndex ?? 0
            if (!id || manifest.has(id)) {
                add(opfPath, 'manifest-id', `資源 ID 缺少或重複：${id || '（空白）'}`, index)
            }
            if (!media) {
                add(opfPath, 'manifest-media', `資源缺少 media-type：${href}`, index)
            }
            if (!href || resolved && !has(resolved.path)) {
                add(opfPath, 'resource-missing', `找不到資源：${href || '（空白路徑）'}`, index)
            }
            if (hrefs.has(href)) {
                add(opfPath, 'manifest-href', `資源路徑重複：${href}`, index, 'warning')
            }
            hrefs.add(href)
            manifest.set(id, { path: resolved?.path ?? '', media })
            if ((item.attr('properties') ?? '').split(/\s+/).includes('nav')) {
                navs.push(resolved?.path ?? '')
                if (media !== 'application/xhtml+xml') {
                    add(opfPath, 'nav-media', '導覽文件的 media-type 必須為 application/xhtml+xml。', index)
                }
            }
        })
        for (const path of Object.keys(files)) {
            if (path !== 'mimetype' && !path.startsWith('META-INF/') && !listedPaths.has(path)) {
                add(path, 'resource-unlisted', '此檔案未列在 OPF 的 manifest 中。', 0, 'warning')
            }
        }
        const spine = opf('spine > itemref')
        if (!spine.length) {
            add(opfPath, 'spine-empty', '閱讀順序 spine 沒有任何章節。')
        }
        spine.each((_, el) => {
            const id = opf(el).attr('idref') ?? ''
            const item = manifest.get(id)
            if (!item) {
                add(opfPath, 'spine-idref', `閱讀順序引用不存在的資源 ID：${id}`, el.startIndex ?? 0)
            }
            else if (!['application/xhtml+xml', 'image/svg+xml'].includes(item.media)) {
                add(opfPath, 'spine-media', `閱讀順序包含非章節資源：${id}`, el.startIndex ?? 0, 'warning')
            }
        })
        if (packageEl.attr('version')?.startsWith('3')) {
            if (navs.length !== 1) {
                add(opfPath, 'nav-missing', 'EPUB 3 必須指定一個具有 nav 屬性的導覽文件。')
            }
            for (const path of navs) {
                const nav = docs.get(path)
                const toc = nav?.('nav').filter((_, el) => (nav(el).attr('epub:type') ?? '').split(/\s+/).includes('toc'))
                if (!toc?.find('a[href]').length) {
                    add(path || opfPath, 'nav-toc', '導覽文件缺少含連結的 toc 目錄。')
                }
            }
        }
        else {
            const tocId = opf('spine').attr('toc') ?? ''
            const ncx = manifest.get(tocId)
            if (!ncx || ncx.media !== 'application/x-dtbncx+xml' || !docs.get(ncx.path)?.('navMap navPoint content[src]').length) {
                add(opfPath, 'ncx-missing', 'EPUB 2 的 spine toc 未指向有效的 NCX 目錄。')
            }
        }
    }
    else {
        add(container, 'container-rootfile', 'container.xml 未指定有效且存在的 OPF 套件檔案。')
    }

    const checkLink = (path: string, href: string, index: number) => {
        if (!href.trim()) {
            return
        }
        const resolved = resolveLink(path, href.trim())
        if (!resolved) {
            return
        }
        if (!has(resolved.path)) {
            add(path, 'link-missing', `連結目標不存在：${href}`, index)
        }
        else if (resolved.fragment && ids.has(resolved.path) && !ids.get(resolved.path)!.has(resolved.fragment)) {
            add(path, 'fragment-missing', `找不到連結錨點：${href}`, index)
        }
    }
    for (const [path, $] of docs) {
        $('[href], [src], [xlink\\:href], [poster]').each((_, el) => {

            // Manifest hrefs already have more precise package diagnostics.
            if (el.tagName === 'item' && $(el).parent()
                .is('manifest')) {
                return
            }
            for (const attr of ['href', 'src', 'xlink:href', 'poster']) {
                const value = $(el).attr(attr)
                if (value) {
                    checkLink(path, value, el.startIndex ?? 0)
                }
            }
        })
    }
    for (const [path, text] of Object.entries(files)) {
        if (text === null || !/\.(?:css|xhtml|html|htm|svg)$/i.test(path)) {
            continue
        }

        // Only scan CSS sections, so prose containing url(...) is not treated as a link.
        const sections = /\.css$/i.test(path)
            ? [{ text, offset: 0 }]
            : [...text.matchAll(/<style\b[^>]*>([\S\s]*?)<\/style>|\bstyle\s*=\s*(["'])([\S\s]*?)\2/gi)].map(m => ({ text: m[1] ?? m[3], offset: m.index! + m[0].indexOf(m[1] ?? m[3]) }))
        for (const section of sections) {
            const css = section.text.replace(/\/\*[\S\s]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
            for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)|@import\s+["']([^"']+)["']/gi)) {
                checkLink(path, match[1] ?? match[2] ?? match[3] ?? match[4], section.offset + match.index!)
            }
        }
    }

    return issues.sort((a, b) => a.severity === b.severity ? a.path.localeCompare(b.path) || a.line - b.line : a.severity === 'error' ? -1 : 1)
}
