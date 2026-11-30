interface OpenActions {
    isDirty: ()=> boolean
    isBusy: ()=> boolean
    confirm: ()=> Promise<boolean>
    open: (path: string)=> Promise<boolean>
    opened: ()=> void
    busy: ()=> void
}

export function droppedEpub(paths: string[]) {
    const epubs = [...new Set(paths.filter(path => /\.epub$/i.test(path)))]

    return epubs.length === 1 ? epubs[0] : undefined
}

export function createEpubOpener(actions: OpenActions) {
    let opening = false

    return async(path: string) => {
        if (opening || actions.isBusy()) {
            actions.busy()

            return false
        }
        opening = true
        try {
            if (actions.isDirty() && !await actions.confirm()) return false
            if (actions.isBusy()) return false
            if (!await actions.open(path)) return false
            actions.opened()

            return true
        }
        finally { opening = false }
    }
}

export type DropPayload = { type: 'drop' | 'enter', paths: string[] } | { type: 'leave' | 'over' }

export function createEpubDropHandler(actions: { hover: (value: boolean)=> void, open: (path: string)=> Promise<unknown>, multiple: ()=> void }) {
    return async(payload: DropPayload) => {
        if (payload.type === 'enter') actions.hover(!!droppedEpub(payload.paths))
        else if (payload.type === 'leave') actions.hover(false)
        else if (payload.type === 'drop') {
            actions.hover(false)
            const path = droppedEpub(payload.paths)
            if (path) await actions.open(path)
            else if (payload.paths.some(path => /\.epub$/i.test(path))) actions.multiple()
        }
    }
}
