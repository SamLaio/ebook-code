import { expect, it } from 'vitest'
import { load } from 'cheerio'
import { dialogPaths, planResourceImport, resourceType } from '../src/utils/resource-import'

const files = {
    'META-INF/container.xml': '<container><rootfile full-path="OPS/book.opf"/></container>',
    'OPS/book.opf': '<package version="2.0"><manifest><item id="c" href="a.xhtml" media-type="application/xhtml+xml"/><item id="cover" href="Images/cover.png" media-type="image/png"/></manifest><spine><itemref idref="c"/></spine></package>',
    'OPS/a.xhtml': '<html/>',
    'OPS/Images/cover.png': null,
}
it('normalizes both current and beta native picker results', () => {
    expect(dialogPaths(['C:/a.png', { path: 'C:/b.png' }])).toEqual(['C:/a.png', 'C:/b.png'])
    expect(dialogPaths(null)).toEqual([])
})
it('avoids case-insensitive collisions, creates unique IDs and correct EPUB2 font MIME', () => {
    const plan = planResourceImport(files, ['C:/cover.PNG', 'D:/cover.PNG', 'C:/my font.otf'])
    expect(plan.items.map(i => i.to)).toEqual(['OPS/Images/cover-1.PNG', 'OPS/Images/cover-2.PNG', 'OPS/Fonts/my font.otf'])
    const opf = load(plan.opfText, { xmlMode: true })
    expect(opf('item[media-type="application/vnd.ms-opentype"]').length).toBe(1)
    expect(new Set(opf('item').toArray()
        .map(e => opf(e).attr('id'))).size).toBe(5)
    expect(opf('itemref').length).toBe(1)
})
it('distinguishes core/exempt/foreign types by EPUB version and requires a real fallback', () => {
    expect(resourceType('clip.mp4', '3.0').support).toBe('exempt')
    expect(resourceType('clip.mp4', '2.0').support).toBe('foreign')
    expect(resourceType('song.m4a', '3.0').mime).toBe('audio/mp4')
    expect(() => planResourceImport(files, ['C:/clip.mp4'])).toThrow(/替代/)
    const plan = planResourceImport(files, ['C:/clip.mp4'], 'c')
    expect(plan.opfText).toContain('fallback="c"')
    expect(() => planResourceImport(files, ['C:/clip.mp4'], 'missing')).toThrow()
})
