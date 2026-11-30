import type { ContentsNode } from '../components/types'

export function flattenContents(tree: ContentsNode[], visibleOnly = false): ContentsNode[] {
    return tree.flatMap(node => [node, ...node.children && (!visibleOnly || node.expanded) ? flattenContents(node.children, visibleOnly) : []])
}

export function selectContents(tree: ContentsNode[], node: ContentsNode, anchor: ContentsNode | null, mode: { toggle?: boolean, range?: boolean }) {
    const all = flattenContents(tree)
    const visible = flattenContents(tree, true)
    const start = anchor ? visible.indexOf(anchor) : -1
    const end = visible.indexOf(node)
    const wasSelected = !!node.selected
    if (!mode.toggle) all.forEach(n => { n.selected = false })
    if (mode.range && start >= 0 && end >= 0) {
        visible.slice(Math.min(start, end), Math.max(start, end) + 1).forEach(n => { n.selected = true })
        return anchor
    }
    node.selected = mode.toggle ? !wasSelected : true
    return node
}

export function selectedBranches(tree: ContentsNode[]) {
    return flattenContents(tree).filter(node => {
        if (!node.selected) return false
        for (let parent = node.parent; parent; parent = parent.parent) {
            if (parent.selected) return false
        }
        return true
    })
}

export function moveContents(tree: ContentsNode[], direction: 'down' | 'left' | 'right' | 'up') {
    const selected = selectedBranches(tree)
    const roots = new Set(selected)
    const groups = new Map<ContentsNode | undefined, ContentsNode[]>()
    for (const node of selected) {
        const group = groups.get(node.parent) ?? []
        group.push(node)
        groups.set(node.parent, group)
    }
    for (const [parent, nodes] of groups) {
        const siblings = parent?.children ?? tree
        if (direction === 'up' || direction === 'down') {
            for (const node of direction === 'up' ? nodes : [...nodes].reverse()) {
                const index = siblings.indexOf(node)
                const target = index + (direction === 'up' ? -1 : 1)
                if (index >= 0 && target >= 0 && target < siblings.length && !roots.has(siblings[target])) {
                    [siblings[index], siblings[target]] = [siblings[target], siblings[index]]
                }
            }
        }
        else if (direction === 'right') {
            let preceding: ContentsNode | undefined
            for (const node of [...siblings]) {
                if (!roots.has(node)) preceding = node
                else if (preceding) {
                    siblings.splice(siblings.indexOf(node), 1)
                    preceding.children ??= []
                    preceding.children.push(node)
                    preceding.expanded = true
                    node.parent = preceding
                }
            }
        }
        else if (parent) {
            const outer = parent.parent?.children ?? tree
            for (const node of nodes) siblings.splice(siblings.indexOf(node), 1)
            outer.splice(outer.indexOf(parent) + 1, 0, ...nodes)
            nodes.forEach(node => { node.parent = parent.parent })
            if (!siblings.length) parent.children = undefined
        }
    }
}
