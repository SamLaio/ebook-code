import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { checkBook } from '../src/utils/book-check'

function book() {
    return {
        'mimetype': 'application/epub+zip',
        'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
        'OPS/book.opf': '<package version="3.0" unique-identifier="uid"><metadata><dc:title>書</dc:title><dc:language>zh-TW</dc:language><dc:identifier id="uid">urn:test</dc:identifier><meta property="dcterms:modified">2026-11-30T00:00:00Z</meta></metadata><manifest><item id="c" href="text/a.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="c"/></spine></package>',
        'OPS/text/a.xhtml': '<html><body><h1 id="a">章</h1><a href="../nav.xhtml#toc">目錄</a></body></html>',
        'OPS/nav.xhtml': '<html><body><nav epub:type="toc" id="toc"><ol><li><a href="text/a.xhtml#a">章</a></li></ol></nav></body></html>',
    } as Record<string, string | null>
}

describe('EPUB book checks', () => {
    it('uses EPUB2 native content media types rather than applying EPUB3 rules to DTBook', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('version="3.0"', 'version="2.0"').replace('media-type="application/xhtml+xml"', 'media-type="application/x-dtbook+xml"')
        expect(checkBook(files).filter(p => p.code === 'spine-media')).toEqual([])
    })
    it('accepts a foreign spine document with an XHTML fallback and rejects a missing fallback', () => {
        const files = book()
        files['OPS/picture.png'] = null
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('</manifest>', '<item id="foreign" href="picture.png" media-type="image/png" fallback="c"/></manifest>').replace('idref="c"', 'idref="foreign"')
        expect(checkBook(files).filter(p => p.code === 'spine-media')).toEqual([])
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace(' fallback="c"', '')
        expect(checkBook(files)).toContainEqual(expect.objectContaining({ code: 'spine-media', severity: 'error' }))
    })
    it('rejects duplicate spine references and all-nonlinear reading order', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('<itemref idref="c"/>', '<itemref idref="c" linear="no"/><itemref idref="c" linear="no"/>')
        const codes = checkBook(files).map(p => p.code)
        expect(codes).toContain('spine-duplicate')
        expect(codes).toContain('spine-linear')
    })
    it('requires exactly one UTC modified date for EPUB3, without applying that rule to EPUB2', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('<meta property="dcterms:modified">2026-11-30T00:00:00Z</meta>', '')
        expect(checkBook(files).some(p => p.code === 'metadata-modified')).toBe(true)
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('version="3.0"', 'version="2.0"')
        expect(checkBook(files).some(p => p.code === 'metadata-modified')).toBe(false)
    })
    it('does not tie Dublin Core metadata to the literal dc prefix', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replaceAll('dc:', 'dublin:')
        expect(checkBook(files).filter(p => p.code.startsWith('metadata-'))).toEqual([])
    })
    it('treats duplicate manifest resource URLs as errors', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('</manifest>', '<item id="duplicate" href="./text/a.xhtml" media-type="application/xhtml+xml"/></manifest>')
        expect(checkBook(files)).toContainEqual(expect.objectContaining({ code: 'manifest-href', severity: 'error' }))
    })
    it('finds no broken links in the actual new EPUB3 navigation template', () => {
        const template = readFileSync(new URL('../src-tauri/src/open/epub3_template.rs', import.meta.url), 'utf8')
        const nav = template.match(/pub const NAV: &str = r##"([\S\s]*?)"##;/)![1]
        const files = book()
        files['OPS/nav.xhtml'] = nav
        files['OPS/Text/Section0001.xhtml'] = '<html><body/></html>'
        files['OPS/Styles/nav.css'] = ''
        expect(checkBook(files).filter(p => p.path === 'OPS/nav.xhtml' && p.code === 'link-missing')).toEqual([])
    })
    it('accepts a consistent book without mutating its contents', () => {
        const files = book()
        const original = JSON.stringify(files)
        expect(checkBook(files)).toEqual([])
        expect(JSON.stringify(files)).toBe(original)
    })
    it('reports missing manifest resources and broken reading order at their source lines', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('<item id="c"', '\n<item id="c"').replace('idref="c"', 'idref="lost"')
        delete files['OPS/text/a.xhtml']
        const issues = checkBook(files)
        expect(issues).toContainEqual(expect.objectContaining({ code: 'resource-missing', path: 'OPS/book.opf', line: 2 }))
        expect(issues.some(i => i.code === 'spine-idref')).toBe(true)
    })
    it('checks fragment targets, duplicate IDs and CSS resource links', () => {
        const files = book()
        files['OPS/text/a.xhtml'] = '<html><body>\n<p id="same"/><p id="same"/><a href="#absent">失效</a><a href="https://example.org/a">外部</a></body></html>'
        files['OPS/style.css'] = 'body { background: url("missing.png"); }'
        const codes = checkBook(files).map(i => i.code)
        expect(codes).toContain('duplicate-id')
        expect(codes).toContain('fragment-missing')
        expect(codes).toContain('link-missing')
        expect(checkBook(files).some(i => i.message.includes('example.org'))).toBe(false)
    })
    it('resolves encoded Unicode paths, queries, relative segments and binary resources', () => {
        const files = book()
        files['OPS/text/a.xhtml'] = '<html><body><h1 id="a"/><img src="../images/%E5%9C%96.png?v=1"/><a href="../text/./a.xhtml#a">章</a></body></html>'
        files['OPS/images/圖.png'] = null
        expect(checkBook(files).filter(i => i.code === 'link-missing')).toEqual([])
    })
    it('reports package metadata, EPUB3 navigation and empty reading order', () => {
        const files = book()
        files['OPS/book.opf'] = '<package version="3.0"><metadata/><manifest/><spine/></package>'
        const codes = checkBook(files).map(i => i.code)
        expect(codes).toContain('metadata-title')
        expect(codes).toContain('metadata-language')
        expect(codes).toContain('metadata-identifier')
        expect(codes).toContain('nav-missing')
        expect(codes).toContain('spine-empty')
    })
    it('reports container errors and escaping paths without throwing', () => {
        const files = book()
        files['META-INF/container.xml'] = '<container/>'
        expect(checkBook(files).some(i => i.code === 'container-rootfile')).toBe(true)
        files['META-INF/container.xml'] = '<container><rootfile full-path="../../secret.opf"/></container>'
        expect(checkBook(files).some(i => i.code === 'container-rootfile')).toBe(true)
    })
    it('validates EPUB2 NCX and rejects duplicate manifest IDs', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('version="3.0"', 'version="2.0"').replace('id="nav"', 'id="c"')
        const codes = checkBook(files).map(i => i.code)
        expect(codes).toContain('manifest-id')
        expect(codes).toContain('ncx-missing')
    })
    it('accepts a valid EPUB2 NCX and checks its content targets', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('version="3.0"', 'version="2.0"').replace('<spine>', '<spine toc="toc">').replace('</manifest>', '<item id="toc" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest>')
        files['OPS/toc.ncx'] = '<ncx><navMap><navPoint><content src="text/a.xhtml#a"/></navPoint></navMap></ncx>'
        expect(checkBook(files)).toEqual([])
        files['OPS/toc.ncx'] = files['OPS/toc.ncx']!.replace('#a', '#lost')
        expect(checkBook(files)).toContainEqual(expect.objectContaining({ path: 'OPS/toc.ncx', code: 'fragment-missing' }))
    })
    it('ignores commented CSS URLs and prose while checking imports and inline styles', () => {
        const files = book()
        files['OPS/style.css'] = '/* url(ignore.png) */\n@import "missing.css";'
        files['OPS/text/a.xhtml'] = '<html><body><h1 id="a"/>url(prose.png)<p style="background:url(missing.png)"/></body></html>'
        const links = checkBook(files).filter(p => p.code === 'link-missing')
        expect(links).toHaveLength(2)
        expect(links).toContainEqual(expect.objectContaining({ path: 'OPS/style.css', line: 2 }))
    })
    it('reports unlisted resources as warnings instead of removing them', () => {
        const files = book()
        files['OPS/orphan.xhtml'] = '<html/>'
        expect(checkBook(files)).toContainEqual(expect.objectContaining({ path: 'OPS/orphan.xhtml', code: 'resource-unlisted', severity: 'warning' }))
        expect(files['OPS/orphan.xhtml']).toBe('<html/>')
    })
})
