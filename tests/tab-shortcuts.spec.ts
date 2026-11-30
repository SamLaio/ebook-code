import { describe, expect, it, vi } from 'vitest'
import { createTabShortcutHandler } from '../src/utils/tab-shortcuts'

function setup() {
    const tabs = [{ id: 'a.xhtml', open: false }, { id: 'b.css', open: true }, { id: 'cover.jpg', open: false }]
    const actions = { tabs: () => tabs, blocked: vi.fn(() => false), close: vi.fn(), open: vi.fn() }

    return { tabs, actions, handle: createTabShortcutHandler(actions) }
}
function key(key: string, extra = {}) {
    return { key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, isComposing: false, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn(), ...extra }
}
describe('分頁快捷鍵', () => {
    it('Ctrl+W 關閉目前分頁，並攔截編輯器與 WebView 的預設動作', () => {
        const s = setup(); const event = key('w')
        s.handle(event)
        expect(s.actions.close).toHaveBeenCalledWith(s.tabs[1])
        expect(s.actions.open).not.toHaveBeenCalled()
        expect(event.preventDefault).toHaveBeenCalledOnce()
        expect(event.stopImmediatePropagation).toHaveBeenCalledOnce()
    })
    it('Ctrl+PageUp／PageDown 依分頁順序切換，包含圖片', () => {
        const s = setup()
        s.handle(key('PageUp')); expect(s.actions.open).toHaveBeenLastCalledWith(s.tabs[0])
        s.handle(key('PageDown')); expect(s.actions.open).toHaveBeenLastCalledWith(s.tabs[2])
    })
    it('分頁兩端可循環切換，但單一分頁不重新開啟', () => {
        const s = setup(); s.tabs[1].open = false; s.tabs[0].open = true
        s.handle(key('PageUp')); expect(s.actions.open).toHaveBeenLastCalledWith(s.tabs[2])
        s.tabs[0].open = false; s.tabs[2].open = true
        s.handle(key('PageDown')); expect(s.actions.open).toHaveBeenLastCalledWith(s.tabs[0])
        s.tabs.splice(1); s.tabs[0].open = true; s.actions.open.mockClear()
        s.handle(key('PageDown')); expect(s.actions.open).not.toHaveBeenCalled()
    })
    it('無分頁或無作用中分頁時不關閉書籍、不開啟其他檔案', () => {
        const s = setup(); s.tabs[1].open = false
        s.handle(key('w')); s.handle(key('PageDown')); s.tabs.splice(0); s.handle(key('w'))
        expect(s.actions.close).not.toHaveBeenCalled(); expect(s.actions.open).not.toHaveBeenCalled()
    })
    it('忙碌或對話框開啟時不修改分頁', () => {
        const s = setup(); s.actions.blocked.mockReturnValue(true)
        s.handle(key('w')); s.handle(key('PageUp'))
        expect(s.actions.close).not.toHaveBeenCalled(); expect(s.actions.open).not.toHaveBeenCalled()
    })
    it('不攔截不相符的按鍵、修飾鍵或輸入法組字', () => {
        const s = setup()
        for (const event of [key('w', { ctrlKey: false }), key('w', { shiftKey: true }), key('PageUp', { altKey: true }), key('w', { metaKey: true }), key('w', { isComposing: true }), key('s')]) {
            s.handle(event); expect(event.preventDefault).not.toHaveBeenCalled()
        }
        expect(s.actions.close).not.toHaveBeenCalled(); expect(s.actions.open).not.toHaveBeenCalled()
    })
})
