import { load } from 'cheerio'
import { basename } from './path'
import { resolveLink } from './book-check'
import type { BookFiles } from './book-check'

export type ResourceKind = 'audio' | 'font' | 'html' | 'image' | 'js' | 'other' | 'style' | 'video'
const types: Record<string, [string, ResourceKind]> = {
    xhtml: ['application/xhtml+xml', 'html'],
    html: ['application/xhtml+xml', 'html'],
    htm: ['application/xhtml+xml', 'html'],
    css: ['text/css', 'style'],
    jpg: ['image/jpeg', 'image'],
    jpeg: ['image/jpeg', 'image'],
    png: ['image/png', 'image'],
    gif: ['image/gif', 'image'],
    svg: ['image/svg+xml', 'image'],
    webp: ['image/webp', 'image'],
    avif: ['image/avif', 'image'],
    bmp: ['image/bmp', 'image'],
    tif: ['image/tiff', 'image'],
    tiff: ['image/tiff', 'image'],
    ttf: ['font/ttf', 'font'],
    otf: ['font/otf', 'font'],
    woff: ['font/woff', 'font'],
    woff2: ['font/woff2', 'font'],
    js: ['text/javascript', 'js'],
    mp3: ['audio/mpeg', 'audio'],
    m4a: ['audio/mp4', 'audio'],
    opus: ['audio/ogg; codecs=opus', 'audio'],
    ogg: ['audio/ogg', 'audio'],
    wav: ['audio/wav', 'audio'],
    flac: ['audio/flac', 'audio'],
    aac: ['audio/aac', 'audio'],
    mp4: ['video/mp4', 'video'],
    m4v: ['video/mp4', 'video'],
    webm: ['video/webm', 'video'],
    ogv: ['video/ogg', 'video'],
    mov: ['video/quicktime', 'video'],
    avi: ['video/x-msvideo', 'video'],
    mkv: ['video/x-matroska', 'video'],
    smil: ['application/smil+xml', 'other'],
    ncx: ['application/x-dtbncx+xml', 'other'],
    xml: ['application/xml', 'other'],
    txt: ['text/plain', 'other'],
    json: ['application/json', 'other'],
    pdf: ['application/pdf', 'other'],
}
export const resourceExtensions = Object.keys(types)
export function resourceType(name: string, version: string) {
    const ext = name.split('.').pop()!.toLowerCase()
    if (!types[ext]) throw new Error(`不支援匯入此檔案類型：${name}`)
    let [mime, kind] = types[ext]
    const is3 = version.startsWith('3')
    if (!is3 && ['ttf', 'otf'].includes(ext)) mime = 'application/vnd.ms-opentype'
    const core = ['xhtml', 'html', 'htm', 'css', 'jpg', 'jpeg', 'png', 'gif', 'svg', 'ncx', 'ttf', 'otf'].includes(ext)
        || is3 && ['webp', 'woff', 'woff2', 'mp3', 'm4a', 'opus', 'js', 'smil'].includes(ext)

    return { mime, kind, support: core ? 'core' : is3 && kind === 'video' ? 'exempt' : 'foreign' }
}
export function dialogPaths(result: unknown): string[] {
    return (Array.isArray(result) ? result : result == null ? [] : [result]).flatMap(item => typeof item === 'string' ? [item] : item && typeof item.path === 'string' ? [item.path] : [])
}
const folders: Record<ResourceKind, string> = { html: 'Text', style: 'Styles', image: 'Images', font: 'Fonts', audio: 'Audio', video: 'Video', js: 'Scripts', other: 'Other' }
export function planResourceImport(files: BookFiles, paths: string[], fallback = '') {
    const container = load(files['META-INF/container.xml'] ?? '', { xmlMode: true })
    const opfPath = container('rootfile').first()
        .attr('full-path') ?? ''
    if (!files[opfPath]) throw new Error('找不到 OPF，無法加入資源。')
    const $ = load(files[opfPath]!, { xmlMode: true }),
        version = $('package').attr('version') ?? ''
    if (!version.startsWith('2') && !version.startsWith('3')) throw new Error('不支援的 EPUB 版本。')
    const manifest = $('manifest'),
        spine = $('spine')
    const base = opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    const occupied = new Set(Object.keys(files).map(p => p.toLowerCase()))
    const ids = new Set($('[id]').toArray()
        .map(e => $(e).attr('id')))
    const chapters = spine.children('itemref').toArray()
        .map(e => {
            const id = $(e).attr('idref'),
                item = manifest.children('item').toArray()
                    .find(i => $(i).attr('id') === id)

            return item ? resolveLink(opfPath, $(item).attr('href') ?? '')?.path ?? '' : ''
        })
        .filter(Boolean)
    const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
    const items = [...new Set(paths)].map(from => {
        const type = resourceType(from, version)
        if (type.support === 'foreign') {
            const target = manifest.children('item').toArray()
                .find(e => $(e).attr('id') === fallback)
            const href = target && resolveLink(opfPath, $(target).attr('href') ?? '')?.path
            if (!target || !href || files[href] === undefined || $(target).attr('media-type') !== 'application/xhtml+xml') throw new Error(`「${basename(from)}」不是此版本的核心格式，請選擇書內 XHTML 作為替代資源。`)
        }
        const original = [...basename(from)].map(c => c.charCodeAt(0) < 32 ? '_' : c).join('')
            .replace(/["*/:<>?\\|]/g, '_')
            .replace(/[ .]+$/g, '_')
        const dot = original.lastIndexOf('.'),
            stem = original.slice(0, dot),
            ext = original.slice(dot)
        let name = original,
            n = 0
        while (occupied.has(`${base + folders[type.kind]}/${name}`.toLowerCase())) name = `${stem}-${++n}${ext}`
        const to = `${base + folders[type.kind]}/${name}`
        occupied.add(to.toLowerCase())
        let id = `import-${name.replace(/[^\w.-]/gi, '_')}`,
            count = 0
        const initial = id
        while (ids.has(id)) id = `${initial}-${++count}`
        ids.add(id)
        const href = to.slice(base.length).split('/')
            .map(encodeURIComponent)
            .join('/')
        manifest.append(`<item id="${id}" href="${escape(href)}" media-type="${escape(type.mime)}"${type.support === 'foreign' ? ` fallback="${escape(fallback)}"` : ''}/>`)
        if (type.kind === 'html') { spine.append(`<itemref idref="${id}"/>`); chapters.push(to) }

        return { from, to, id, kind: type.kind, mime: type.mime }
    })

    return { opfPath, opfText: $.xml(), items, chapters }
}
