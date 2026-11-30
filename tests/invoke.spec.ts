import { beforeEach, describe, expect, it, vi } from 'vitest'

const transport = vi.hoisted(() => ({
    listeners: new Map<string, (event: { payload: unknown })=> void>(),
    invoke: vi.fn(async() => {}),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: transport.invoke }))
vi.mock('@tauri-apps/api/event', () => ({
    listen: vi.fn(async(type: string, callback: (event: { payload: unknown })=> void) => {
        transport.listeners.set(type, callback)

        return () => transport.listeners.delete(type)
    }),
}))
const api = await import('../src/invoke')

describe('native requests', () => {
    beforeEach(() => {
        transport.invoke.mockClear()
        api.changed.dirty = true
    })

    it('keeps concurrent reads paired with their own results', async() => {
        const first = api.invoke_get_text('first.xhtml', 'book')
        const second = api.invoke_get_text('second.xhtml', 'book')
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(1))
        transport.listeners.get('get-text')!({ payload: ['first', 'html', 'first.xhtml'] })
        await expect(first).resolves.toEqual(['first', 'html', 'first.xhtml'])
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(2))
        transport.listeners.get('get-text')!({ payload: ['second', 'html', 'second.xhtml'] })
        await expect(second).resolves.toEqual(['second', 'html', 'second.xhtml'])
    })

    it('propagates command rejection and allows the next request', async() => {
        transport.invoke.mockRejectedValueOnce(new Error('transport failed'))
        await expect(api.invoke_get_text('bad.xhtml', 'book')).rejects.toThrow('transport failed')
        const next = api.invoke_get_text('ok.xhtml', 'book')
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(2))
        transport.listeners.get('get-text')!({ payload: ['ok', 'html', 'ok.xhtml'] })
        await expect(next).resolves.toEqual(['ok', 'html', 'ok.xhtml'])
    })

    it('retains unsaved status until saving succeeds', async() => {
        const saving = api.invoke_save_epub('book', 'out.epub')
        const failure = expect(saving).rejects.toBe('disk full')
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(1))
        expect(api.changed.dirty).toBe(true)
        transport.listeners.get('epub-save-error')!({ payload: 'disk full' })
        await failure
        expect(api.changed.dirty).toBe(true)
    })

    it('marks the book saved only after success and retains edits made during saving', async() => {
        const saving = api.invoke_save_epub('book', 'out.epub')
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(1))
        transport.listeners.get('epub-saved')!({ payload: 'out.epub' })
        await saving
        expect(api.changed.dirty).toBe(false)

        api.mark_changed()
        const second = api.invoke_save_epub('book', 'out.epub')
        await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledTimes(2))
        api.mark_changed()
        transport.listeners.get('epub-saved')!({ payload: 'out.epub' })
        await second
        expect(api.changed.dirty).toBe(true)
    })
})
