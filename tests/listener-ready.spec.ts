import { expect, it, vi } from 'vitest'

const transport = vi.hoisted(() => ({
    listeners: new Map<string, (event: { payload: unknown })=> void>(),
    ready: new Map<string, ()=> void>(),
    invoke: vi.fn(async() => {}),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: transport.invoke }))
vi.mock('@tauri-apps/api/event', () => ({
    listen: (type: string, callback: (event: { payload: unknown })=> void) => new Promise(resolve => {
        transport.ready.set(type, () => {
            transport.listeners.set(type, callback)
            resolve(() => {})
        })
    }),
}))

it('waits for both native event listeners before sending a command', async() => {
    const { invoke_get_text } = await import('../src/invoke')
    const reading = invoke_get_text('chapter.xhtml', 'book')
    await Promise.resolve()
    transport.ready.get('get-text')!()
    await Promise.resolve()
    expect(transport.invoke).not.toHaveBeenCalled()
    transport.ready.get('get-text-error')!()
    await vi.waitFor(() => expect(transport.invoke).toHaveBeenCalledOnce())
    transport.listeners.get('get-text')!({ payload: ['chapter', 'html', 'chapter.xhtml'] })
    await expect(reading).resolves.toEqual(['chapter', 'html', 'chapter.xhtml'])
})
