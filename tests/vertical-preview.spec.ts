import { expect, it, vi } from 'vitest'
import { correctVerticalText } from '../desktop/ultralight/vertical-preview'

it('依直排方向自動處理混排與正立英數，保留異體選擇符、標點及原文順序', () => {
    const replaceChild = vi.fn()
    const value = '「漢\u{E0100}ABC𠮷」あ한（？！、。，）——……Ａｚ９'
    const nodes = [
        { writingMode: 'horizontal-tb' },
        { textOrientation: 'sideways' },
        { textCombineUpright: 'all' },
        { writingMode: 'vertical-lr', lineBreak: 'anywhere' },
        { writingMode: 'vertical-rl' },
        { textOrientation: 'upright' },
        { lineBreak: 'strict' },
        { lineBreak: 'anywhere' },
    ].map(style => ({
        nodeValue: value,
        parentElement: { closest: () => null, replaceChild, writingMode: 'vertical-rl', textOrientation: 'mixed', ...style },
    }))
    nodes[5].nodeValue = 'A1'
    nodes[6].nodeValue = '書袋，？！再'
    nodes[7].nodeValue = nodes[6].nodeValue
    const queue = [...nodes]
    function createContainer(tag = '') {
        const items: unknown[] = []

        return { tag, style: {}, items, append: (item: unknown) => items.push(item) }
    }
    const doc = {
        createTreeWalker: () => ({ nextNode: () => queue.shift() }),
        defaultView: { getComputedStyle: (parent: unknown) => parent },
        createElement: createContainer,
        createDocumentFragment: createContainer,
    }
    vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 })
    try {
        expect(correctVerticalText(doc as unknown as Document)).toBe(true)
        queue.push(...nodes.slice(0, 3))
        expect(correctVerticalText(doc as unknown as Document)).toBe(false)
    }
    finally { vi.unstubAllGlobals() }
    expect(replaceChild.mock.calls.map(([, original]) => original)).toEqual(nodes.slice(3))
    const parts = replaceChild.mock.calls[0][0].items
    expect(parts.map((part: HTMLElement | string) => typeof part === 'string' ? part : part.textContent).join('')).toBe(value)
    expect(parts.filter((part: HTMLElement | string) => typeof part !== 'string').map((span: HTMLElement) => span.textContent)).toEqual(['漢\u{E0100}', '𠮷', 'あ', '한', ...'？！、。，Ａｚ９'])
    expect(parts[1].style.cssText).toContain('text-combine-upright: all')
    expect(parts[1].tag).toBe('ebook-glyph')
    expect(replaceChild.mock.calls[2][0].items.map((glyph: HTMLElement) => glyph.textContent)).toEqual(['A', '1'])
    const [before, group, after] = replaceChild.mock.calls[3][0].items
    expect([before.textContent, group.style.whiteSpace, after.textContent]).toEqual(['書', 'nowrap', '再'])
    expect(group.items.map((glyph: HTMLElement) => glyph.textContent)).toEqual(['袋', '，', '？', '！'])
    expect(replaceChild.mock.calls[4][0].items.map((glyph: HTMLElement) => glyph.textContent)).toEqual([...'書袋，？！再'])
})
