import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { listenEpubDrop } from '../src/utils/native-drop'

describe('native Tauri beta file drop protocol', () => {
    it('handles the event names used by the installed Rust backend', async() => {
        const cargoLock = readFileSync(new URL('../src-tauri/Cargo.lock', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
        expect(cargoLock).toContain('name = "tauri"\nversion = "2.0.0-beta.23"')
        const handlers = new Map<string, (event: { payload: unknown }) => void>()
        const receive = vi.fn()
        await listenEpubDrop(async(name, handler) => { handlers.set(name, handler); return () => handlers.delete(name) }, receive)
        handlers.get('tauri://drag')!({ payload: { paths: ['D:/測試.epub'], position: { x: 1, y: 2 } } })
        handlers.get('tauri://drop')!({ payload: { paths: ['D:/測試.epub'], position: { x: 1, y: 2 } } })
        handlers.get('tauri://drag-cancelled')!({ payload: null })
        expect(receive.mock.calls.map(c => c[0])).toEqual([{ type: 'enter', paths: ['D:/測試.epub'] }, { type: 'drop', paths: ['D:/測試.epub'] }, { type: 'leave' }])
    })
    it('removes already registered listeners when registration fails', async() => {
        const cleanup = vi.fn()
        let count = 0
        await expect(listenEpubDrop(async() => {
            if (++count === 2) throw new Error('listener failed')
            return cleanup
        }, vi.fn())).rejects.toThrow('listener failed')
        expect(cleanup).toHaveBeenCalledOnce()
    })
    it('rejects malformed native paths and cleans all listeners on disposal', async() => {
        const handlers = new Map<string, (event: { payload: unknown }) => void>()
        const receive = vi.fn()
        const cleanup = await listenEpubDrop(async(name, handler) => { handlers.set(name, handler); return () => { handlers.delete(name) } }, receive)
        handlers.get('tauri://drop')!({ payload: { paths: [42] } })
        expect(receive).not.toHaveBeenCalled()
        cleanup()
        expect(handlers.size).toBe(0)
    })
})
