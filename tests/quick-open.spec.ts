import { describe, expect, it } from 'vitest'
import { matchBookPaths } from '../src/utils/quick-open'

describe('quick open book paths', () => {
    const paths = ['OPS/Text/Chapter001.xhtml', 'OPS/Images/cover.jpg', 'OPS/Styles/book.css', 'OPS/Text/封面.xhtml', 'OPS/Other/book.css']
    it('matches filename, path, Chinese names and ordered fuzzy characters', () => {
        expect(matchBookPaths(paths, 'CHAPTER001')).toEqual([paths[0]])
        expect(matchBookPaths(paths, 'styles\\book')).toEqual([paths[2]])
        expect(matchBookPaths(paths, '封面')).toEqual([paths[3]])
        expect(matchBookPaths(paths, 'ch001')).toEqual([paths[0]])
        expect(matchBookPaths(paths, 'missing-file')).toEqual([])
    })
    it('retains distinct same-name files, removes duplicates and handles empty input', () => {
        expect(matchBookPaths([...paths, paths[0]], 'book.css')).toHaveLength(2)
        expect(matchBookPaths([...paths, paths[0]], ' ')).toHaveLength(paths.length)
        expect(matchBookPaths([], 'book')).toEqual([])
    })
})
