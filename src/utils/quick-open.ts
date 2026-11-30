const normalize = (text: string) => text.normalize('NFC').toLowerCase()
    .replace(/\\/g, '/')
export function matchBookPaths(paths: string[], query: string): string[] {
    const terms = normalize(query).trim()
        .split(/\s+/)
        .filter(Boolean)

    return [...new Set(paths)].map(path => {
        const full = normalize(path),
            name = full.slice(full.lastIndexOf('/') + 1)
        let score = 0
        for (const term of terms) {
            if (name === term) continue
            if (name.startsWith(term)) { score += 1; continue }
            if (name.includes(term)) { score += 2; continue }
            if (full.includes(term)) { score += 3; continue }
            let index = 0
            for (const char of term) {
                index = full.indexOf(char, index)
                if (index < 0) return { path, score: Infinity }
                index++
            }
            score += 4
        }

        return { path, score }
    }).filter(item => Number.isFinite(item.score))
        .sort((a, b) => a.score - b.score || a.path.localeCompare(b.path, 'zh-Hant', { numeric: true }))
        .map(item => item.path)
}
