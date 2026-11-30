export class PendingWrites {
    private pending = new Map<string, ()=> Promise<unknown>>()
    private timer?: ReturnType<typeof setTimeout>
    private flushing?: Promise<void>

    constructor(private delay: number, public onError: (error: unknown)=> void = console.error) {}

    schedule(key: string, write: ()=> Promise<unknown>) {
        this.pending.set(key, write)
        clearTimeout(this.timer)
        this.timer = setTimeout(() => {
            this.flush().catch(this.onError)
        }, this.delay)
    }

    flush(): Promise<void> {
        clearTimeout(this.timer)
        if (!this.flushing) {
            this.flushing = this.writeAll().finally(() => { this.flushing = undefined })
        }

        return this.flushing
    }

    private async writeAll() {
        while (this.pending.size) {
            const [key, write] = this.pending.entries().next().value!
            await write()
            if (this.pending.get(key) === write) {
                this.pending.delete(key)
            }
        }
    }

    clear() {
        clearTimeout(this.timer)
        this.pending.clear()

        return this.flushing?.catch(() => {}) ?? Promise.resolve()
    }
}

export const pending_writes = new PendingWrites(800)
