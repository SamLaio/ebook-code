type TabKeyEvent = Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'isComposing' | 'key' | 'metaKey' | 'preventDefault' | 'shiftKey' | 'stopImmediatePropagation'>

export function createTabShortcutHandler<T extends { open?: boolean }>(actions: {
    tabs: ()=> T[]
    blocked: ()=> boolean
    close: (tab: T)=> void
    open: (tab: T)=> void
}) {
    return (event: TabKeyEvent) => {
        if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return
        const key = event.key.toLowerCase()
        if (!['w', 'pageup', 'pagedown'].includes(key)) return
        event.preventDefault()
        event.stopImmediatePropagation()
        if (actions.blocked()) return
        const tabs = actions.tabs()
        const index = tabs.findIndex(tab => tab.open)
        if (index < 0) return
        if (key === 'w') actions.close(tabs[index])
        else if (tabs.length > 1) actions.open(tabs[(index + (key === 'pageup' ? -1 : 1) + tabs.length) % tabs.length])
    }
}
