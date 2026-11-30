import { resolveLink } from './book-check'
import type { BookFiles } from './book-check'

function splitCSS(value: string, separator: string) {
    const parts: string[] = []
    let start = 0, depth = 0, quote = '', comment = false
    for (let i = 0; i < value.length; i++) {
        const c = value[i], next = value[i + 1]
        if (comment) { if (c === '*' && next === '/') { comment = false; i++ } continue }
        if (c === '\\') { i++; continue }
        if (quote) { if (c === quote) quote = ''; continue }
        if (c === '/' && next === '*') { comment = true; i++; continue }
        if (c === '"' || c === "'") { quote = c; continue }
        if (c === '(') depth++
        else if (c === ')') { if (--depth < 0) return null }
        else if (c === separator && depth === 0) { parts.push(value.slice(start, i)); start = i + 1 }
    }
    if (depth || quote || comment) return null
    return [...parts, value.slice(start)]
}

export function repairFontSources(source: string, path: string, files: BookFiles) {
    let removed = 0
    const text = source.replace(/\/\*[\S\s]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@font-face\s*{(?:[^"'{}]|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*}/gi, block => {
        if (!/^@font-face/i.test(block)) return block
        const open = block.indexOf('{')
        const declarations = splitCSS(block.slice(open + 1, -1), ';')
        if (!declarations) return block
        const next = declarations.map(declaration => {
            const match = declaration.match(/^(\s*src\s*:\s*)([\S\s]*)$/i)
            if (!match) return declaration
            const entries = splitCSS(match[2], ',')
            if (!entries) return declaration
            const classified = entries.map(original => {
                const value = original.replace(/\/\*[\S\s]*?\*\//g, '').trim()
                const local = value.match(/^local\(\s*(?:"([^"]+)"|'([^']+)'|([^"'()]+))\s*\)$/i)
                if (local && (!local[3] || !/^(?:inherit|initial|unset|revert|serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(local[3].trim()))) return { original, fallback: true, broken: false }
                const url = value.match(/^url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)(?:\s+format\([^)]*\))?\s*$/i)
                if (!url) return { original, fallback: false, broken: false }
                const href = url[1] ?? url[2] ?? url[3]
                if (!href || href.includes('\\')) return { original, fallback: false, broken: false }
                const target = resolveLink(path, href)
                const exists = !!target?.path && Object.prototype.hasOwnProperty.call(files, target.path)
                return { original, fallback: exists, broken: /^(?:file|res):/i.test(href) || !!target?.path && !exists }
            })
            if (!classified.some(entry => entry.fallback)) return declaration
            const kept = classified.filter(entry => !entry.broken)
            const count = classified.length - kept.length
            if (!count) return declaration
            removed += count
            return match[1] + kept.map(entry => entry.original).join(',')
        })
        return `${block.slice(0, open + 1) + next.join(';')  }}`
    })
    return { text, removed }
}
