import { load } from 'cheerio'
import type { ContentsNode } from '../components/types'

export function writeContents3(source: string, tree: ContentsNode[], navPath: string) {
    const $ = load(source, { xmlMode: true })
    const toc = $('nav').filter((_, nav) => ($(nav).attr('epub:type') ?? '').split(/\s+/).includes('toc')).first()
    const old = toc.children('ol').first()
    if (!old.length) throw new Error('找不到 EPUB 3 toc 目錄清單，請先修正導覽文件。')
    const link = (id: string) => {
        const from = navPath.split('/').slice(0, -1)
        const to = id.split('/')
        while (from.length && to.length && from[0] === to[0]) { from.shift(); to.shift() }
        return '../'.repeat(from.length) + to.join('/')
    }
    const build = (nodes: ContentsNode[]) => {
        const ol = $('<ol/>')
        for (const node of nodes) {
            const li = $('<li/>').append($('<a/>').attr('href', link(node.id)).text(node.title))
            if (node.children?.length) li.append(build(node.children))
            ol.append(li)
        }
        return ol
    }
    old.replaceWith(build(tree))
    return $.xml()
}
