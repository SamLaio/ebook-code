import { describe, expect, it } from 'vitest'
import { planArchive } from '../src/utils/archive'

function fixture() {
    return {
        mimetype: 'application/epub+zip',
        'META-INF/container.xml': '<container><rootfile full-path="OPS/book.opf"/></container>',
        'OPS/book.opf': '<package version="3.0"><metadata/><manifest><item id="c" href="a.xhtml" media-type="application/xhtml+xml"/><item id="n" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="s" href="style.css" media-type="text/css"/><item id="i" href="pic.png" media-type="image/png"/></manifest><spine><itemref idref="c"/></spine></package>',
        'OPS/a.xhtml': '<html><head><link href="style.css"/></head><body><h1 id="chapter">正文不應改動</h1><img src="pic.png"/><a href="a.xhtml#chapter">連結</a></body></html>',
        'OPS/nav.xhtml': '<html><body><nav epub:type="toc"><ol><li><a href="a.xhtml#chapter">章</a></li></ol></nav></body></html>',
        'OPS/style.css': '/* url(ignore.png) */\nbody {background:url("pic.png")} ',
        'OPS/pic.png': null,
    }
}

describe('EPUB resource archiving', () => {
    it('updates the EPUB3 publication modification date when resources are moved', () => {
        const files = fixture()
        files['OPS/book.opf'] = files['OPS/book.opf'].replace('<metadata/>', '<metadata><meta property="dcterms:modified">2020-01-01T00:00:00Z</meta></metadata>')
        const opf = planArchive(files).texts['OPS/book.opf']
        expect(opf).not.toContain('2020-01-01T00:00:00Z')
        expect(opf).toMatch(/property="dcterms:modified">\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/meta>/)
    })
    it('uses manifest media types, rewrites overlays and font encryption URIs while retaining identifiers', () => {
        const files = { ...fixture(), 'OPS/cover.dat': null, 'OPS/font.otf': null, 'META-INF/encryption.xml': '<encryption><EncryptedData><CipherData><CipherReference URI="OPS/font.otf"/></CipherData></EncryptedData></encryption>', 'OPS/overlay.smil': '<smil><body epub:textref="a.xhtml"><seq><text src="a.xhtml#chapter"/></seq></body></smil>' }
        files['OPS/book.opf'] = files['OPS/book.opf'].replace('</manifest>', '<item id="odd" href="cover.dat" media-type="image/png"/></manifest>')
        const plan = planArchive(files)
        expect(plan.moves).toContainEqual({ from: 'OPS/cover.dat', to: 'OPS/Images/cover.dat' })
        expect(plan.texts['META-INF/encryption.xml']).toContain('URI="OPS/Fonts/font.otf"')
        expect(plan.texts['OPS/Overlays/overlay.smil']).toContain('epub:textref="../Text/a.xhtml"')
        expect(plan.texts['OPS/Overlays/overlay.smil']).toContain('src="../Text/a.xhtml#chapter"')
    })
    it('updates embedded CSS and inline styles without reserializing surrounding text', () => {
        const files = fixture()
        files['OPS/a.xhtml'] = '<html>\n<head><style>p{background:url("pic.png")}</style></head>\n<body><p style=\'background:url("pic.png")\'>正文 &amp; 原始格式</p></body></html>'
        const text = planArchive(files).texts['OPS/Text/a.xhtml']
        expect(text.match(/\.\.\/Images\/pic.png/g)).toHaveLength(2)
        expect(text).toContain('正文 &amp; 原始格式')
        expect(text).toContain('</head>\n<body>')
    })
    it('moves resources and updates relative references without changing IDs, text or spine', () => {
        const files = fixture()
        const original = JSON.stringify(files)
        const plan = planArchive(files)
        expect(plan.moves).toEqual(expect.arrayContaining([{ from: 'OPS/a.xhtml', to: 'OPS/Text/a.xhtml' }, { from: 'OPS/pic.png', to: 'OPS/Images/pic.png' }]))
        expect(plan.texts['OPS/Text/a.xhtml']).toContain('<h1 id="chapter">正文不應改動</h1>')
        expect(plan.texts['OPS/Text/a.xhtml']).toContain('src="../Images/pic.png"')
        expect(plan.texts['OPS/nav.xhtml']).toContain('href="Text/a.xhtml#chapter"')
        expect(plan.texts['OPS/Styles/style.css']).toContain('url("../Images/pic.png")')
        expect(plan.texts['OPS/book.opf']).toContain('id="c" href="Text/a.xhtml"')
        expect(plan.texts['OPS/book.opf']).toContain('<spine><itemref idref="c"/></spine>')
        expect(JSON.stringify(files)).toBe(original)
    })
    it('resolves collisions without overwriting resources and is idempotent', () => {
        const files = { ...fixture(), 'OPS/other/PIC.png': null, 'OPS/Images/pic.png': null }
        const plan = planArchive(files)
        expect(new Set(plan.moves.map(m => m.to.toLowerCase())).size).toBe(plan.moves.length)
        expect(plan.moves.find(m => m.from === 'OPS/pic.png')!.to).not.toBe('OPS/Images/pic.png')
        const after = { ...files } as Record<string, string | null>
        for (const move of plan.moves) { delete after[move.from]; after[move.to] = files[move.from as keyof typeof files] }
        Object.assign(after, plan.texts)
        expect(planArchive(after).moves).toEqual([])
    })
    it('preserves remote/data URLs and encoded Unicode links including query and fragment', () => {
        const files = { ...fixture(), 'OPS/圖.png': null }
        files['OPS/a.xhtml'] = '<html><body><img src="%E5%9C%96.png?v=1&amp;q=2#x"/><a href="https://example.org/a">外部</a><img src="data:image/png;base64,AA=="/></body></html>'
        const text = planArchive(files).texts['OPS/Text/a.xhtml']
        expect(text).toContain('../Images/%E5%9C%96.png?v=1&amp;q=2#x')
        expect(text).toContain('https://example.org/a')
        expect(text).toContain('data:image/png;base64,AA==')
    })
    it('leaves unsupported references untouched and explains why instead of requiring a book check', () => {
        for (const extra of [{ 'OPS/a.xhtml': '<html xml:base="somewhere/"><body/></html>' }, { 'META-INF/signatures.xml': '<signatures/>' }, { 'OPS/app.js': 'fetch("pic.png")' }]) {
            const files = { ...fixture(), ...extra }
            const plan = planArchive(files)
            expect(plan.moves).toEqual([])
            expect(plan.texts).toEqual({})
            expect(plan.files).toEqual(files)
            expect(plan.skipped?.length).toBeGreaterThan(0)
        }
    })
    it('preserves malformed links and does not assign a moved resource to an already broken target', () => {
        const files = fixture()
        files['OPS/nav.xhtml'] = '<html><body><a href="Images/pic.png">原本就不存在</a><a href="%ZZ">錯誤編碼</a></body></html>'
        const plan = planArchive(files)
        expect(plan.moves.find(m => m.from === 'OPS/pic.png')?.to).toBe('OPS/Images/pic_2.png')
        expect(plan.texts['OPS/nav.xhtml']).toBeUndefined()
        expect(plan.files['OPS/nav.xhtml']).toBe(files['OPS/nav.xhtml'])
        expect(plan.files['OPS/Images/pic.png']).toBeUndefined()
    })
})
