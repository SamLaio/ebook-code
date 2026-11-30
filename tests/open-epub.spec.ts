import { describe, expect, it, vi } from 'vitest'
import { createEpubDropHandler, createEpubOpener, droppedEpub } from '../src/utils/open-epub'

function setup(dirty = false) {
    const state = { dirty, busy: false }
    const actions = { isDirty: () => state.dirty, isBusy: () => state.busy, confirm: vi.fn(async() => true), open: vi.fn(async() => true), opened: vi.fn(), busy: vi.fn() }
    return { state, actions, open: createEpubOpener(actions) }
}

describe('opening EPUB files', () => {
    it('routes native enter, leave and drop events through the guarded opener', async() => {
        const s = setup(true)
        s.actions.confirm.mockResolvedValue(false)
        const actions = { hover: vi.fn(), open: s.open, multiple: vi.fn() }
        const handle = createEpubDropHandler(actions)
        await handle({ type: 'enter', paths: ['book.epub'] })
        expect(actions.hover).toHaveBeenLastCalledWith(true)
        await handle({ type: 'leave' })
        expect(actions.hover).toHaveBeenLastCalledWith(false)
        await handle({ type: 'drop', paths: ['book.epub'] })
        expect(s.actions.confirm).toHaveBeenCalledOnce()
        expect(s.actions.open).not.toHaveBeenCalled()
        expect(actions.hover).toHaveBeenLastCalledWith(false)
        await handle({ type: 'drop', paths: ['one.epub', 'two.epub'] })
        expect(actions.multiple).toHaveBeenCalledOnce()
        await handle({ type: 'drop', paths: ['notes.txt'] })
        expect(s.actions.confirm).toHaveBeenCalledOnce()
    })
    it('opens a clean book directly without a confirmation', async() => {
        const s = setup()
        await s.open('D:/書籍/a.epub')
        expect(s.actions.confirm).not.toHaveBeenCalled()
        expect(s.actions.open).toHaveBeenCalledWith('D:/書籍/a.epub')
        expect(s.actions.opened).toHaveBeenCalledOnce()
    })
    it('preserves unsaved edits when the user cancels', async() => {
        const s = setup(true)
        s.actions.confirm.mockResolvedValue(false)
        expect(await s.open('b.epub')).toBe(false)
        expect(s.actions.open).not.toHaveBeenCalled()
        expect(s.state.dirty).toBe(true)
    })
    it('discards only after confirmation and a successful open', async() => {
        const s = setup(true)
        await s.open('b.epub')
        expect(s.actions.confirm).toHaveBeenCalledOnce()
        expect(s.actions.opened).toHaveBeenCalledOnce()
        s.actions.open.mockResolvedValue(false)
        s.actions.opened.mockClear()
        await s.open('bad.epub')
        expect(s.actions.opened).not.toHaveBeenCalled()
        expect(s.state.dirty).toBe(true)
    })
    it('blocks duplicate drops while confirmation or opening is pending', async() => {
        const s = setup(true)
        let resolve!: (value: boolean) => void
        s.actions.confirm.mockImplementationOnce(() => new Promise(r => { resolve = r }))
        const first = s.open('first.epub')
        expect(await s.open('second.epub')).toBe(false)
        resolve(true)
        await first
        expect(s.actions.open).toHaveBeenCalledTimes(1)
    })
    it('does not open files during a save or other book operation', async() => {
        const s = setup()
        s.state.busy = true
        expect(await s.open('b.epub')).toBe(false)
        expect(s.actions.open).not.toHaveBeenCalled()
    })
    it('accepts one EPUB case-insensitively and ignores other files', () => {
        expect(droppedEpub(['D:/book.EPUB', 'D:/notes.txt'])).toBe('D:/book.EPUB')
        expect(droppedEpub(['D:/one.epub', 'D:/two.epub'])).toBeUndefined()
        expect(droppedEpub(['D:/book.epub.zip'])).toBeUndefined()
    })
})
