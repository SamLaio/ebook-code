import { load } from 'cheerio'
import type { BookFiles } from './book-check'

export interface ArchivePlan {
    moves: { from: string, to: string }[]
    texts: Record<string, string>
    chapters: string[]
    files: BookFiles
    skipped?: { path: string, reason: string }[]
}

const xmlFile = /\.(?:xhtml|html|htm|xml|opf|ncx|svg|smil)$/i
const origin = 'https://epub.invalid/'
const urlPath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

function localTarget(source: string, href: string) {
    if (/^[a-z][\w+.-]*:|^\/\//i.test(href)) {
        return null
    }
    try {
        const url = new URL(href, origin + urlPath(source))
        if (url.origin !== origin.slice(0, -1)) return null
        return { path: decodeURIComponent(url.pathname.slice(1)), suffix: url.search + url.hash }
    }
    catch (_) { return null }
}

function relative(source: string, target: string) {
    const from = source.split('/').slice(0, -1)
    const to = target.split('/')
    while (from.length && to.length && from[0] === to[0]) {
        from.shift()
        to.shift()
    }

    return '../'.repeat(from.length) + to.map(encodeURIComponent).join('/')
}

function folder(path: string) {
    if (/\.(?:xhtml|html|htm)$/i.test(path)) return 'Text'
    if (/\.css$/i.test(path)) return 'Styles'
    if (/\.(?:png|jpe?g|gif|svg|webp|avif|bmp|tiff?)$/i.test(path)) return 'Images'
    if (/\.(?:otf|ttf|woff2?)$/i.test(path)) return 'Fonts'
    if (/\.(?:mp3|m4a|aac|wav|ogg|opus)$/i.test(path)) return 'Audio'
    if (/\.(?:mp4|webm|ogv)$/i.test(path)) return 'Video'
    if (/\.smil$/i.test(path)) return 'Overlays'
    return ''
}

class UnsupportedReference extends Error {
    constructor(public path: string, reason: string) { super(reason) }
}

export function planArchive(files: BookFiles): ArchivePlan {
    try { return buildArchive(files) }
    catch (reason) {
        if (!(reason instanceof UnsupportedReference)) throw reason
        // Unknown references may point at any resource; keep their dependencies in place too.
        return { moves: [], texts: {}, chapters: [], files: { ...files }, skipped: [{ path: reason.path, reason: `${reason.message}；為保留無法判定的引用，本次資源維持原位。` }] }
    }
}

function buildArchive(files: BookFiles): ArchivePlan {
    const unsupported = Object.keys(files).find(p => /^meta-inf\/signatures\.xml$|\.js$/i.test(p))
    if (unsupported) throw new UnsupportedReference(unsupported, '含數位簽章或動態腳本引用')
    const container = load(files['META-INF/container.xml'] ?? '', { xmlMode: true })
    const opfPath = container('rootfile').first().attr('full-path') ?? ''
    const opfText = files[opfPath]
    if (!opfText) throw new Error('找不到有效的 OPF，無法歸檔。')
    const opf = load(opfText, { xmlMode: true })
    const root = opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    const fixed = new Set([opfPath, 'mimetype', 'META-INF/container.xml'])
    const mediaGroups = new Map<string, string>()
    opf('manifest > item').each((_, el) => {
        const media = opf(el).attr('media-type') ?? ''
        const resource = localTarget(opfPath, opf(el).attr('href') ?? '')
        if (resource) {
            if (['application/xhtml+xml', 'text/css', 'image/svg+xml', 'application/smil+xml'].includes(media) && files[resource.path] === null) {
                throw new UnsupportedReference(resource.path, '文字資源使用尚未支援的副檔名，無法重寫引用')
            }
            const group = media === 'application/xhtml+xml' ? 'Text' : media === 'text/css' ? 'Styles'
                : media.startsWith('image/') ? 'Images' : /^(?:font\/|application\/(?:vnd\.ms-opentype|font-|x-font-))/.test(media) ? 'Fonts'
                    : media.startsWith('audio/') ? 'Audio' : media.startsWith('video/') ? 'Video' : media === 'application/smil+xml' ? 'Overlays' : ''
            if (group) mediaGroups.set(resource.path, group)
        }
        if ((opf(el).attr('properties') ?? '').split(/\s+/).includes('scripted') || /(?:java|ecma)script/i.test(media)) {
            throw new UnsupportedReference(resource?.path ?? opfPath, '含腳本內容的動態引用')
        }
        if ((opf(el).attr('properties') ?? '').split(/\s+/).includes('nav')) {
            const nav = localTarget(opfPath, opf(el).attr('href') ?? '')
            if (nav) fixed.add(nav.path)
        }
    })
    const mapping = new Map<string, string>()
    const reserved = new Set(Object.keys(files).map(p => p.toLowerCase()))
    const reserve = (source: string, value: string) => {
        const target = localTarget(source, value)
        if (target) reserved.add(target.path.toLowerCase())
    }
    // Do not give an unrelated resource the name of an existing broken link target.
    for (const [path, text] of Object.entries(files)) {
        if (text === null) continue
        if (xmlFile.test(path)) {
            const $ = load(text, { xmlMode: true })
            $('*').each((_, el) => {
                for (const attr of ['href', 'src', 'poster', 'xlink:href', 'data', 'action', 'formaction', 'longdesc', 'epub:textref']) {
                    const value = $(el).attr(attr)
                    if (value !== undefined) reserve(path, value)
                }
            })
        }
        text.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)|@import\s+(["'])([^"']+)\4/gi, (match, a, b, c, _quote, imported) => {
            reserve(path, a ?? b ?? c ?? imported ?? '')
            return match
        })
    }
    const moves: ArchivePlan['moves'] = []
    for (const path of Object.keys(files).sort()) {
        const group = mediaGroups.get(path) ?? folder(path)
        if (!group || fixed.has(path) || path.startsWith('META-INF/')) continue
        const name = path.split('/').pop()!
        const prefix = `${root}${group}/`
        if (path === prefix + name) continue
        let target = prefix + name
        let n = 2
        const dot = name.lastIndexOf('.')
        while (reserved.has(target.toLowerCase())) {
            target = prefix + (dot > 0 ? `${name.slice(0, dot)}_${n++}${name.slice(dot)}` : `${name}_${n++}`)
        }
        reserved.add(target.toLowerCase())
        mapping.set(path, target)
        moves.push({ from: path, to: target })
    }
    const rewrite = (source: string, value: string, rootRelative = false) => {
        const target = localTarget(rootRelative ? '' : source, value)
        if (!target) return value
        const from = rootRelative ? '' : mapping.get(source) ?? source
        const to = mapping.get(target.path) ?? target.path
        if (to === target.path && from === (rootRelative ? '' : source)) return value
        if (value.startsWith('#') && to === from) return value
        return relative(from, to) + target.suffix
    }
    const css = (source: string, value: string) => value.replace(/\/\*[\S\s]*?\*\/|url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)|@import\s+(["'])([^"']+)\4/gi, (match, a, b, c, _quote, imported) => {
        if (match.startsWith('/*')) return match
        const old = a ?? b ?? c ?? imported
        if (!old || old.includes('\\')) {
            throw new UnsupportedReference(source, 'CSS 含無法判定的 URL')
        }
        const index = match.lastIndexOf(old)
        return match.slice(0, index) + rewrite(source, old) + match.slice(index + old.length)
    })
    const texts: Record<string, string> = {}
    const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    const result: BookFiles = {}
    for (const [path, text] of Object.entries(files)) {
        let updated = text
        if (text !== null && xmlFile.test(path)) {
            if (typeof DOMParser !== 'undefined' && new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror')) {
                throw new UnsupportedReference(path, 'XML 無法解析，引用位置不明')
            }
            const $ = load(text, { xmlMode: true, withStartIndices: true, withEndIndices: true })
            if ($('[xml\\:base], base, [srcset], script').length) {
                throw new UnsupportedReference(path, '含尚未支援重寫的 base、srcset 或 script 引用')
            }
            const patches: { start: number, end: number, text: string }[] = []
            $('*').each((_, el) => {
                if (!('tagName' in el)) return
                const start = el.startIndex!
                const tag = text.slice(start).match(/^<(?:[^"'>]|"[^"]*"|'[^']*')*>/)?.[0]
                if (!tag) return
                const replacement = tag.replace(/([\w.:-]+)(\s*=\s*)(["'])([\S\s]*?)\3/g, (all, attr, eq, quote) => {
                    const value = $(el).attr(attr)
                    if (value === undefined) return all
                    if (/^on/i.test(attr) || /^javascript:/i.test(value)) throw new UnsupportedReference(path, '含動態腳本引用')
                    let next = value
                    if (['style', 'fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end', 'cursor'].includes(attr)) next = css(path, value)
                    else if (['href', 'src', 'poster', 'xlink:href', 'data', 'action', 'formaction', 'longdesc', 'epub:textref'].includes(attr)) next = rewrite(path, value)
                    else if (path === 'META-INF/encryption.xml' && attr === 'URI') next = rewrite(path, value, true)
                    if (next === value) return all
                    return attr + eq + quote + next.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/</g, '&lt;') + quote
                })
                if (replacement !== tag) patches.push({ start, end: start + tag.length, text: replacement })
                if (moves.length && path === opfPath && opf('package').attr('version')?.startsWith('3') && el.tagName === 'meta' && $(el).attr('property') === 'dcterms:modified' && !$(el).attr('refines')) {
                    const contentStart = start + tag.length
                    const contentEnd = text.indexOf('</', contentStart)
                    if (contentEnd >= contentStart) patches.push({ start: contentStart, end: contentEnd, text: modified })
                }
                if (el.tagName === 'style') {
                    const contentStart = start + tag.length
                    const contentEnd = text.indexOf('</', contentStart)
                    if (contentEnd >= contentStart) {
                        const content = text.slice(contentStart, contentEnd)
                        const next = css(path, content)
                        if (next !== content) patches.push({ start: contentStart, end: contentEnd, text: next })
                    }
                }
            })
            updated = text
            for (const patch of patches.sort((a, b) => b.start - a.start)) {
                updated = updated.slice(0, patch.start) + patch.text + updated.slice(patch.end)
            }
        }
        else if (text !== null && /\.css$/i.test(path)) updated = css(path, text)
        const target = mapping.get(path) ?? path
        result[target] = updated
        if (updated !== null && updated !== text) texts[target] = updated
    }
    const chapters: string[] = []
    opf('spine > itemref').each((_, el) => {
        const id = opf(el).attr('idref')
        const item = opf('manifest > item').toArray().find(item => opf(item).attr('id') === id)
        const href = item && opf(item).attr('href')
        const target = href && localTarget(opfPath, href)
        if (target && Object.prototype.hasOwnProperty.call(files, target.path)) chapters.push(mapping.get(target.path) ?? target.path)
    })
    for (const path of Object.keys(result)) {
        if (/\.(?:xhtml|html|htm)$/i.test(path) && !fixed.has(path) && !chapters.includes(path)) chapters.push(path)
    }
    return { moves, texts, chapters, files: result }
}
