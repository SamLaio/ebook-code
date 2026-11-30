import { afterEach, describe, expect, it, vi } from 'vitest'
import { PendingWrites } from '../src/editor/pending-writes'

describe('pending editor writes', () => {
    afterEach(() => vi.useRealTimers())

    it('flushes the latest edit, including empty content, before the debounce expires', async() => {
        vi.useFakeTimers()
        const writes: string[] = []
        const buffer = new PendingWrites(800)
        buffer.schedule('book/a.xhtml', async() => { writes.push('old') })
        buffer.schedule('book/a.xhtml', async() => { writes.push('') })
        await buffer.flush()
        expect(writes).toEqual([''])
        await vi.runAllTimersAsync()
        expect(writes).toEqual([''])
    })

    it('preserves separate file snapshots and waits for an in-flight write', async() => {
        const writes: string[] = []
        let finish!: ()=> void
        const buffer = new PendingWrites(800)
        buffer.schedule('book/a.xhtml', () => new Promise<void>(resolve => {
            finish = () => { writes.push('a'); resolve() }
        }))
        const flushing = buffer.flush()
        buffer.schedule('book/b.xhtml', async() => { writes.push('b') })
        finish()
        await flushing
        expect(writes).toEqual(['a', 'b'])
    })

    it('keeps failed content available for retry', async() => {
        const buffer = new PendingWrites(800)
        const write = vi.fn().mockRejectedValueOnce(new Error('disk full'))
            .mockResolvedValue(undefined)
        buffer.schedule('book/a.xhtml', write)
        await expect(buffer.flush()).rejects.toThrow('disk full')
        await buffer.flush()
        expect(write).toHaveBeenCalledTimes(2)
    })

    it('writes an edit made to the same file while its earlier write is in flight', async() => {
        const writes: string[] = []
        let finish!: ()=> void
        const buffer = new PendingWrites(800)
        buffer.schedule('book/a.xhtml', () => new Promise<void>(resolve => {
            finish = () => { writes.push('old'); resolve() }
        }))
        const flushing = buffer.flush()
        buffer.schedule('book/a.xhtml', async() => { writes.push('new') })
        finish()
        await flushing
        expect(writes).toEqual(['old', 'new'])
    })

    it('waits for the in-flight write before cleanup and discards queued edits', async() => {
        const events: string[] = []
        let finish!: ()=> void
        const buffer = new PendingWrites(800)
        buffer.schedule('book/a.xhtml', () => new Promise<void>(resolve => {
            finish = () => { events.push('write'); resolve() }
        }))
        const flushing = buffer.flush()
        buffer.schedule('book/b.xhtml', async() => { events.push('discarded') })
        const closing = buffer.clear().then(() => { events.push('cleanup') })
        expect(events).toEqual([])
        finish()
        await Promise.all([flushing, closing])
        expect(events).toEqual(['write', 'cleanup'])
    })
})
