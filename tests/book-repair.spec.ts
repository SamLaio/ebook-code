import { describe, expect, it } from 'vitest'
import { planRepair } from '../src/utils/book-repair'

function book(): Record<string, string | null> {
    return {
        mimetype: 'application/epub+zip',
        'META-INF/container.xml': '<container><rootfile full-path="OPS/book.opf"/></container>',
        'OPS/book.opf': '<package version="3.0" unique-identifier="uid"><metadata><dc:identifier id="uid">urn:test</dc:identifier><dc:title>書</dc:title><dc:language>zh-TW</dc:language></metadata><manifest><item id="c" href="a.xhtml" media-type="application/xhtml+xml"/><item id="n" href="nav.xhtml" media-type="application/xhtml+xml"/><item id="i" href="Images/cover.png" media-type="image/png"/></manifest><spine><itemref idref="c"/></spine></package>',
        'OPS/a.xhtml': '<html><body><h1 id="start">原始正文 &amp; 格式</h1><img src="images/COVER.PNG"/></body></html>',
        'OPS/nav.xhtml': '<html><body><nav epub:type="toc"><ol><li><a href="a.xhtml#start">章</a></li></ol></nav></body></html>',
        'OPS/Images/cover.png': null,
    }
}

describe('safe book repair previews', () => {
    it('fixes unique path casing, missing modified metadata and a uniquely identified nav', () => {
        const files = book()
        const original = JSON.stringify(files)
        const plan = planRepair(files)
        expect(plan.texts['OPS/a.xhtml']).toContain('src="Images/cover.png"')
        expect(plan.texts['OPS/a.xhtml']).toContain('<h1 id="start">原始正文 &amp; 格式</h1>')
        expect(plan.texts['OPS/book.opf']).toContain('properties="nav"')
        expect(plan.texts['OPS/book.opf']).toContain('property="dcterms:modified"')
        expect(plan.texts['OPS/book.opf']).toContain('<spine><itemref idref="c"/></spine>')
        expect(plan.changes.some(c => c.diff.includes('-'))).toBe(true)
        expect(JSON.stringify(files)).toBe(original)
        expect(planRepair(plan.files).changes).toEqual([])
    })
    it('does not guess missing resources, fragments or duplicate IDs', () => {
        const files = book()
        files['OPS/a.xhtml'] = '<html><body><p id="duplicate">甲</p><p id="duplicate">乙</p><a href="lost.xhtml#missing">連結</a><a href="#unknown">錨點</a></body></html>'
        const result = planRepair(files).files['OPS/a.xhtml']
        expect(result).toBe(files['OPS/a.xhtml'])
    })
    it('refuses ambiguous case matches and ambiguous navigation candidates', () => {
        const files = book()
        files['OPS/images/Cover.png'] = null
        files['OPS/other-nav.xhtml'] = files['OPS/nav.xhtml']
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('</manifest>', '<item id="n2" href="other-nav.xhtml" media-type="application/xhtml+xml"/></manifest>')
        const plan = planRepair(files)
        expect(plan.files['OPS/a.xhtml']).toBe(files['OPS/a.xhtml'])
        expect(plan.files['OPS/book.opf']).not.toContain('properties="nav"')
    })
    it('fixes CSS URL case and retains query, fragment and external URLs', () => {
        const files = book()
        files['OPS/style.css'] = '/* url(MISSING.png) */ p{background:url("images/COVER.PNG?v=1#x")} a{background:url(https://example.org/x)}'
        const text = planRepair(files).texts['OPS/style.css']
        expect(text).toContain('url("Images/cover.png?v=1#x")')
        expect(text).toContain('/* url(MISSING.png) */')
        expect(text).toContain('https://example.org/x')
    })
    it('preserves files with base URLs and rejects signed publications', () => {
        const files = book()
        files['OPS/a.xhtml'] = '<html xml:base="elsewhere/"><body><img src="images/COVER.PNG"/></body></html>'
        expect(planRepair(files).files['OPS/a.xhtml']).toBe(files['OPS/a.xhtml'])
        files['META-INF/signatures.xml'] = '<signatures/>'
        expect(() => planRepair(files)).toThrow('簽章')
    })
    it('does not impose EPUB3 modified metadata on EPUB2', () => {
        const files = book()
        files['OPS/book.opf'] = files['OPS/book.opf']!.replace('version="3.0"', 'version="2.0"')
        expect(planRepair(files).files['OPS/book.opf']).not.toContain('dcterms:modified')
    })
})
