import { expect, it } from 'vitest'
import { collectFontText } from '../src/utils/font-text'

it('includes decoded entities, CSS generated text, SVG and supplementary characters', () => {
    const text = collectFontText({ 'a.xhtml': '<p title="標題">甲 &#x20000; &amp;</p>', 'b.css': 'p:before{content:"\\4e59"}', 'font.ttf': null })
    for (const c of '標題甲𠀀&乙') expect(text).toContain(c)
})
