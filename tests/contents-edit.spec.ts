import { describe, expect, it } from 'vitest'
import type { ContentsNode } from '../src/components/types'
import { flattenContents, moveContents, selectContents } from '../src/utils/contents-edit'

function nodes(...names: string[]): ContentsNode[] {
    return names.map(title => ({ id: `${title}.xhtml#chapter`, title }))
}
const titles = (tree: ContentsNode[]) => tree.map(n => n.title)

describe('multi-selection contents editing', () => {
    it('supports exclusive, Ctrl toggle and visible Shift ranges', () => {
        const tree = nodes('A', 'B', 'C', 'D')
        selectContents(tree, tree[0], null, {})
        selectContents(tree, tree[2], tree[0], { toggle: true })
        expect(tree.map(n => !!n.selected)).toEqual([true, false, true, false])
        selectContents(tree, tree[2], tree[0], { range: true })
        expect(tree.map(n => !!n.selected)).toEqual([true, true, true, false])
        selectContents(tree, tree[1], tree[0], { toggle: true })
        expect(tree[1].selected).toBe(false)
    })
    it('moves selected sibling blocks one step while preserving their order', () => {
        const tree = nodes('A', 'B', 'C', 'D', 'E')
        tree[1].selected = tree[2].selected = true
        moveContents(tree, 'up')
        expect(titles(tree)).toEqual(['B', 'C', 'A', 'D', 'E'])
        moveContents(tree, 'down')
        expect(titles(tree)).toEqual(['A', 'B', 'C', 'D', 'E'])
    })
    it('indents multiple nodes under the preceding unselected sibling', () => {
        const tree = nodes('A', 'B', 'C', 'D')
        const [a, b, c] = tree
        b.selected = c.selected = true
        moveContents(tree, 'right')
        expect(titles(tree)).toEqual(['A', 'D'])
        expect(titles(a.children!)).toEqual(['B', 'C'])
        expect(b.parent).toBe(a)
        expect(c.parent).toBe(a)
        expect(a.expanded).toBe(true)
    })
    it('outdents selected branches without adopting unselected siblings', () => {
        const tree = nodes('A', 'Z')
        const children = nodes('B', 'C', 'D', 'E')
        tree[0].children = children
        children.forEach(n => { n.parent = tree[0] })
        children[1].selected = children[2].selected = true
        moveContents(tree, 'left')
        expect(titles(tree)).toEqual(['A', 'C', 'D', 'Z'])
        expect(titles(tree[0].children!)).toEqual(['B', 'E'])
        expect(tree[1].parent).toBeUndefined()
        expect(children[children.length - 1].parent).toBe(tree[0])
    })
    it('moves a selected parent and descendant as one branch', () => {
        const tree = nodes('A', 'B', 'C')
        const child = nodes('child')[0]
        tree[1].children = [child]
        child.parent = tree[1]
        tree[1].selected = child.selected = true
        moveContents(tree, 'right')
        expect(titles(tree)).toEqual(['A', 'C'])
        expect(titles(tree[0].children!)).toEqual(['B'])
        expect(child.parent).toBe(tree[0].children![0])
        expect(flattenContents(tree)).toHaveLength(4)
    })
    it('leaves boundary nodes in place and handles separate selected blocks', () => {
        const tree = nodes('A', 'B', 'C', 'D')
        tree[0].selected = tree[2].selected = true
        moveContents(tree, 'up')
        expect(titles(tree)).toEqual(['A', 'C', 'B', 'D'])
        moveContents(tree, 'left')
        expect(titles(tree)).toEqual(['A', 'C', 'B', 'D'])
    })
    it('uses object identity so repeated links remain separate selectable entries', () => {
        const tree = nodes('A', 'A', 'B')
        selectContents(tree, tree[1], null, {})
        moveContents(tree, 'down')
        expect(tree[2].selected).toBe(true)
        expect(tree[0].selected).toBe(false)
    })
})
