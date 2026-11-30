import { load } from 'cheerio'
import type { BookFiles } from './book-check'

// Use all textual resources for every font: extra glyphs are safer than missing CSS/SVG/attribute text.
export function collectFontText(files: BookFiles) {
    const chars = new Set(' \n\t0123456789')
    for (const text of Object.values(files)) {
        if (text === null) continue
        const doc = load(`<root>${text}</root>`, { xmlMode: true })
        let decoded = doc.root().text()
        doc('*').each((_, el) => { if ('attribs' in el) decoded += Object.values(el.attribs).join('') })
        const css = text.replace(/\\([\da-f]{1,6})\s?/gi, (_, hex) => {
            const cp = Number.parseInt(hex, 16)

            return cp <= 0x10FFFF ? String.fromCodePoint(cp) : ''
        })
        const all = text + decoded + css
        for (const c of all + all.toUpperCase() + all.toLowerCase()) chars.add(c)
    }

    return [...chars].join('')
}
