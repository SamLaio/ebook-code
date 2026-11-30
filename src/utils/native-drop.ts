import type { DropPayload } from './open-epub'

type Listen = (name: string, handler: (event: { payload: unknown })=> void)=> Promise<()=> void>

// tauri 2.0.0-beta.23 emits these names; the installed JS API uses newer names.
export async function listenEpubDrop(listen: Listen, receive: (payload: DropPayload)=> void) {
    const cleanups: (()=> void)[] = []
    const events = [
        ['tauri://drag', 'enter'],
        ['tauri://drop-over', 'over'],
        ['tauri://drop', 'drop'],
        ['tauri://drag-cancelled', 'leave'],
    ] as const
    try {
        for (const [name, type] of events) {
            cleanups.push(await listen(name, event => {
                if (type === 'over' || type === 'leave') {
                    receive({ type })
                    return
                }
                const payload = event.payload
                if (payload && typeof payload === 'object' && 'paths' in payload && Array.isArray(payload.paths) && payload.paths.every(path => typeof path === 'string')) {
                    receive({ type, paths: payload.paths })
                }
            }))
        }
    }
    catch (error) {
        cleanups.forEach(cleanup => cleanup())
        throw error
    }

    return () => cleanups.forEach(cleanup => cleanup())
}
