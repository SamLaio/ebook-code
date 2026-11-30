import { describe, expect, it } from 'vitest'
import { load } from 'cheerio'
import { writeContents3 } from '../src/utils/contents-document'

describe('EPUB 3 toc document editing', () => {
    it('updates a toc without a fixed ID, preserves landmarks and writes nested relative links', () => {
        const source = '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="frontmatter toc" id="custom"><h2>目錄</h2><ol><li><a href="old.xhtml">舊</a></li></ol></nav><nav epub:type="landmarks"><ol><li><a href="cover.xhtml">封面</a></li></ol></nav></body></html>'
        const result = writeContents3(source, [{ id: 'OPS/Text/a.xhtml#one', title: '甲 & 乙', children: [{ id: 'OPS/Text/a.xhtml#two', title: '子章' }] }], 'OPS/Nav/nav.xhtml')
        const $ = load(result, { xmlMode: true })
        expect($('nav').first().attr('id')).toBe('custom')
        expect($('nav').first().find('h2').text()).toBe('目錄')
        expect($('nav').first().find('a').map((_, a) => $(a).attr('href')).get()).toEqual(['../Text/a.xhtml#one', '../Text/a.xhtml#two'])
        expect($('nav').first().find('ol > li > ol > li > a').text()).toBe('子章')
        expect($('nav').last().find('a').attr('href')).toBe('cover.xhtml')
        expect($('nav').first().find('a').first().text()).toBe('甲 & 乙')
        expect(result).toContain('&amp;')
    })
    it('reports a missing toc instead of silently keeping an unchanged document', () => {
        expect(() => writeContents3('<html><body/></html>', [], 'nav.xhtml')).toThrow('toc')
    })
})
