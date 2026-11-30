import { describe, expect, it } from 'vitest'
import { repairFontSources } from '../src/utils/font-repair'

describe('repairing font source fallback lists', () => {
    it('does not rewrite CSS comments or string literals containing example font rules', () => {
        const css = '/* @font-face{src:local("A"),url(file:///a.ttf)} */ p::before{content:\'@font-face{src:local("A"),url(file:///a.ttf)}\'}'
        expect(repairFontSources(css, 'font.css', {})).toEqual({ text: css, removed: 0 })
    })
    it('removes unusable device and missing URL candidates when a fallback remains', () => {
        const css = '@font-face {font-family:"body";src:local("Songti TC"),url(res:///fonts/body.ttf),url(file:///fonts/body.ttf),url(../Fonts/missing.ttf),url(../Fonts/body.ttf) format("truetype");font-weight:bold;} p{font-family:"body"}'
        const files = { 'OPS/Fonts/body.ttf': null }
        const result = repairFontSources(css, 'OPS/Styles/font.css', files)
        expect(result.removed).toBe(3)
        expect(result.text).toContain('local("Songti TC"),url(../Fonts/body.ttf) format("truetype")')
        expect(result.text).toContain('font-weight:bold')
        expect(result.text).toContain('p{font-family:"body"}')
        expect(repairFontSources(result.text, 'OPS/Styles/font.css', files).removed).toBe(0)
    })
    it('retains a missing font with no fallback and does not guess a replacement', () => {
        const css = '@font-face {font-family:"custom";src:url(missing.ttf)}'
        expect(repairFontSources(css, 'OPS/font.css', {}).text).toBe(css)
    })
    it('handles commas and semicolons in quoted values and preserves remote fonts', () => {
        const css = '@font-face{font-family:"A; B";src:local("A, B"),url(file:///a.ttf),url(https://example.org/font.ttf?v=a;b) format("truetype");font-style:italic}'
        const result = repairFontSources(css, 'font.css', {})
        expect(result.removed).toBe(1)
        expect(result.text).toContain('local("A, B")')
        expect(result.text).toContain('https://example.org/font.ttf?v=a;b')
        expect(result.text).toContain('font-family:"A; B"')
    })
})
