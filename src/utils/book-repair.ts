import { load } from 'cheerio'
import { createPatch } from 'diff'
import { resolveLink } from './book-check'
import type { BookFiles } from './book-check'
import type { ArchivePlan } from './archive'
import { repairFontSources } from './font-repair'

export interface RepairChange { path: string, description: string, diff: string }

export function planRepair(files: BookFiles): ArchivePlan & { changes: RepairChange[] } {
    if (Object.keys(files).some(path => /^meta-inf\/signatures\.xml$/i.test(path))) throw new Error('含數位簽章的書籍不自動修復，以免破壞簽章。')
    const docs = new Map<string, ReturnType<typeof load>>()
    for (const [path, text] of Object.entries(files)) {
        if (text === null || !/\.(?:opf|xml|ncx|xhtml|html|htm|svg|smil)$/i.test(path)) continue
        if (typeof DOMParser !== 'undefined' && new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror')) continue
        docs.set(path, load(text, { xmlMode: true, withStartIndices: true, withEndIndices: true }))
    }
    const opfPath = docs.get('META-INF/container.xml')?.('rootfile').first().attr('full-path') ?? ''
    const opf = docs.get(opfPath)
    if (!opf) throw new Error('OPF 無法解析，請先手動修正 XML 格式。')
    const is3 = opf('package').attr('version')?.startsWith('3')
    const is2 = opf('package').attr('version')?.startsWith('2')
    const casePaths = new Map<string, string[]>()
    for (const path of Object.keys(files)) {
        const key = path.toLowerCase()
        casePaths.set(key, [...casePaths.get(key) ?? [], path])
    }
    const messages = new Map<string, Set<string>>()
    const note = (path: string, description: string) => {
        const list = messages.get(path) ?? new Set<string>()
        list.add(description)
        messages.set(path, list)
    }
    const fixLink = (path: string, href: string) => {
        const target = resolveLink(path, href)
        if (!target?.path || Object.prototype.hasOwnProperty.call(files, target.path)) return href
        const matches = casePaths.get(target.path.toLowerCase())
        if (matches?.length !== 1) return href
        const source = path.split('/').slice(0, -1)
        const destination = matches[0].split('/')
        while (source.length && destination.length && source[0] === destination[0]) { source.shift(); destination.shift() }
        const suffix = href.match(/[#?][\S\s]*$/)?.[0] ?? ''
        const corrected = '../'.repeat(source.length) + destination.map(encodeURIComponent).join('/') + suffix
        note(path, '修正指向唯一既有資源的路徑大小寫')
        return corrected
    }
    const fixCSS = (path: string, text: string) => {
        const linked = text.replace(/\/\*[\S\s]*?\*\/|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)|@import\s+(["'])([^"']+)\4/gi, (match, a, b, c, _quote, imported) => {
        if (match.startsWith('/*')) return match
        const value = a ?? b ?? c ?? imported
        if (!value || value.includes('\\')) return match
        const index = match.lastIndexOf(value)
        return match.slice(0, index) + fixLink(path, value) + match.slice(index + value.length)
        })
        const fonts = repairFontSources(linked, path, files)
        if (fonts.removed) note(path, `清理 ${fonts.removed} 個失效／裝置專用字型來源，保留 local() 或包內字型備援`)
        return fonts.text
    }
    const texts: Record<string, string> = {}
    const result = { ...files }
    const encode = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/</g, '&lt;')
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    const navItems = opf('manifest > item').toArray().filter(el => {
        if (opf(el).attr('media-type') !== 'application/xhtml+xml') return false
        const target = resolveLink(opfPath, opf(el).attr('href') ?? '')
        const doc = target && docs.get(target.path)
        return !!doc?.('nav').filter((_, nav) => (doc(nav).attr('epub:type') ?? '').split(/\s+/).includes('toc')).find('ol a[href]').length
    })
    const markedNav = opf('manifest > item').toArray().filter(el => (opf(el).attr('properties') ?? '').split(/\s+/).includes('nav'))
    for (const [path, text] of Object.entries(files)) {
        if (text === null) continue
        const $ = docs.get(path)
        let updated = text
        if ($ && !$('[xml\\:base], base').length) {
            const patches: { start: number, end: number, text: string }[] = []
            const titles = $('head > title').toArray()
            const keepTitle = titles.find(title => $(title).text().trim()) ?? titles[0]
            const redundantTitles = new Set(titles.filter(title => title !== keepTitle && !Object.keys(title.attribs).length && (!$(title).text().trim() || $(title).text() === $(keepTitle).text())))
            $('*').each((_, el) => {
                if (!('tagName' in el)) return
                const start = el.startIndex!
                if (redundantTitles.has(el)) {
                    patches.push({ start, end: el.endIndex! + 1, text: '' })
                    note(path, '移除重複的空白／相同 XHTML 標題，保留原標題與正文')
                    return
                }
                const tag = text.slice(start).match(/^<(?:[^"'>]|"[^"]*"|'[^']*')*>/)?.[0]
                if (!tag) return
                let next = tag.replace(/([\w.:-]+)(\s*=\s*)(["'])([\S\s]*?)\3/g, (all, attr, eq, quote) => {
                    const value = $(el).attr(attr)
                    if (value === undefined) return all
                    const fixed = attr === 'style' ? fixCSS(path, value) : ['href', 'src', 'xlink:href', 'poster'].includes(attr) ? fixLink(path, value) : value
                    return fixed === value ? all : attr + eq + quote + encode(fixed) + quote
                })
                if (is2 && path === opfPath && el.tagName === 'itemref' && $(el).attr('properties') !== undefined) {
                    next = next.replace(/\s+properties\s*=\s*(?:"[^"]*"|'[^']*')/, '')
                    note(path, '移除 EPUB 2 itemref 不支援的 properties 屬性，保留 idref、linear 與閱讀順序')
                }
                if (is3 && path === opfPath && !markedNav.length && navItems.length === 1 && el === navItems[0]) {
                    const props = $(el).attr('properties')
                    next = props === undefined ? next.replace(/\s*\/?>(?=$)/, ` properties="nav"${tag.endsWith('/>') ? '/>' : '>'}`)
                        : next.replace(/properties\s*=\s*(["'])([\S\s]*?)\1/, `properties="${encode(`${props} nav`.trim())}"`)
                    note(path, '將唯一且含有效 toc 的導覽文件標記為 nav')
                }
                if (next !== tag) patches.push({ start, end: start + tag.length, text: next })
                if (el.tagName === 'style') {
                    const a = start + tag.length
                    const b = text.indexOf('</', a)
                    if (b >= a) {
                        const value = text.slice(a, b)
                        const fixed = fixCSS(path, value)
                        if (fixed !== value) patches.push({ start: a, end: b, text: fixed })
                    }
                }
                if (is3 && path === opfPath && el.tagName === 'metadata') {
                    const modified = $('metadata > meta[property="dcterms:modified"]')
                    if (!modified.length) {
                        const position = text.lastIndexOf('</', el.endIndex!)
                        if (position >= start + tag.length) {
                            patches.push({ start: position, end: position, text: `<meta property="dcterms:modified">${timestamp}</meta>\n` })
                            note(path, '補上 EPUB 3 必要的 UTC 修改時間')
                        }
                    }
                    else if (modified.length === 1) {
                        const value = modified.text().trim()
                        const valid = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace('.000', '') === value
                        if (!valid) {
                            const node = modified[0]
                            const old = text.slice(node.startIndex!, node.endIndex! + 1)
                            const opening = old.match(/^<[^>]+>/)![0]
                            const replacement = opening.endsWith('/>') ? opening.replace(/\/>$/, `>${timestamp}</meta>`) : opening + timestamp + old.slice(old.lastIndexOf('</'))
                            patches.push({ start: node.startIndex!, end: node.endIndex! + 1, text: replacement })
                            note(path, '修正無效的 EPUB 3 UTC 修改時間')
                        }
                    }
                }
            })
            for (const patch of patches.sort((a, b) => b.start - a.start)) updated = updated.slice(0, patch.start) + patch.text + updated.slice(patch.end)
        }
        else if (/\.css$/i.test(path)) updated = fixCSS(path, text)
        if (updated !== text) { texts[path] = updated; result[path] = updated }
    }
    if (is3 && Object.keys(texts).length) {
        const current = result[opfPath]!
        const $ = load(current, { xmlMode: true, withStartIndices: true, withEndIndices: true })
        const modified = $('metadata > meta[property="dcterms:modified"]')
        if (modified.length === 1) {
            const node = modified[0]
            const old = current.slice(node.startIndex!, node.endIndex! + 1)
            if (old.includes('</')) {
                const next = old.slice(0, old.indexOf('>') + 1) + timestamp + old.slice(old.lastIndexOf('</'))
                if (next !== old) {
                    result[opfPath] = current.slice(0, node.startIndex!) + next + current.slice(node.endIndex! + 1)
                    texts[opfPath] = result[opfPath]!
                    note(opfPath, '同步更新 EPUB 3 修復時間')
                }
            }
        }
    }
    const finalOpf = load(result[opfPath]!, { xmlMode: true })
    const navPaths = new Set(finalOpf('manifest > item').toArray().filter(el => (finalOpf(el).attr('properties') ?? '').split(/\s+/).includes('nav')).map(el => resolveLink(opfPath, finalOpf(el).attr('href') ?? '')?.path))
    const chapters: string[] = []
    finalOpf('spine > itemref').each((_, el) => {
        const item = finalOpf('manifest > item').toArray().find(item => finalOpf(item).attr('id') === finalOpf(el).attr('idref'))
        const href = item && finalOpf(item).attr('href')
        const target = href && resolveLink(opfPath, href)
        if (target && target.path in files) chapters.push(target.path)
    })
    for (const path of Object.keys(files)) if (/\.(?:xhtml|html|htm)$/i.test(path) && !navPaths.has(path) && !chapters.includes(path)) chapters.push(path)
    const changes = Object.keys(texts).map(path => ({ path, description: [...messages.get(path) ?? []].join('；'), diff: createPatch(path, files[path]!, texts[path], '修復前', '修復後') }))
    return { moves: [], texts, files: result, chapters, changes }
}
