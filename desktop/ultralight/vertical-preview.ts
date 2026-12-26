const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}？！、。，０-９Ａ-Ｚａ-ｚ]\p{Mark}*/u
const upright = /[\p{Letter}\p{Number}？！、。，]\p{Mark}*/u
const punctuation = /[、。！，？]/

export function correctVerticalText(doc: Document) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    const texts: { text: Node, glyphs: RegExp, keepPunctuation: boolean }[] = []
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.nodeValue?.trim()) continue
        const parent = text.parentElement!
        if (parent.closest('style, script, textarea, svg, math, title')) continue
        const style = doc.defaultView!.getComputedStyle(parent)
        const writingMode = style.writingMode || style.getPropertyValue('-webkit-writing-mode')
        const orientation = style.textOrientation || style.getPropertyValue('-webkit-text-orientation')
        if (!writingMode.startsWith('vertical') || orientation.startsWith('sideways') || style.textCombineUpright === 'all') continue
        const glyphs = orientation === 'upright' ? upright : cjk
        const keepPunctuation = style.lineBreak !== 'anywhere' && style.wordBreak !== 'break-all' && style.overflowWrap !== 'anywhere'
        if (glyphs.test(text.nodeValue)) texts.push({ text, glyphs, keepPunctuation })
    }

    // Ultralight 在直排中會側轉漢字，逐字合併只處理書籍樣式指定為正立的字。
    for (const { text, glyphs, keepPunctuation } of texts) {
        const fragment = doc.createDocumentFragment()
        const value = text.nodeValue!
        let offset = 0
        let group: HTMLElement | undefined
        for (const match of value.matchAll(new RegExp(glyphs, 'gu'))) {
            if (offset < match.index) fragment.append(value.slice(offset, match.index))
            offset = match.index + match[0].length
            const followedByPunctuation = keepPunctuation && punctuation.test(value.charAt(offset))
            if (followedByPunctuation && !group) {
                group = doc.createElement('ebook-nowrap')
                group.style.whiteSpace = 'nowrap'
                fragment.append(group)
            }
            const glyph = doc.createElement('ebook-glyph')
            glyph.style.cssText = 'text-combine-upright: all; -webkit-text-combine: horizontal'
            glyph.textContent = match[0]
            const container = group ?? fragment
            container.append(glyph)
            if (!followedByPunctuation) group = undefined
        }
        if (offset < value.length) fragment.append(value.slice(offset))
        text.parentElement!.replaceChild(fragment, text)
    }

    return texts.length > 0
}

export async function renderVerticalPreview(target: Document, source: Document, url: URL) {
    const policy = target.createElement('meta')
    policy.httpEquiv = 'Content-Security-Policy'
    const book = `${url.origin}/static/`
    policy.content = `default-src 'none'; base-uri ${book}; style-src 'unsafe-inline' ${book}; img-src data: ${book}; font-src data: ${book}; media-src ${book}`
    const base = target.createElement('base')
    base.href = url.href
    target.head.append(policy, base)

    const root = target.importNode(source.documentElement, true)
    root.querySelectorAll('script, base, meta, iframe, object, embed, link:not([rel~="stylesheet"])').forEach(el => el.remove())
    const body = root.querySelector('body')
    if (!body) throw Error('找不到 XHTML 正文')
    for (const attr of Array.from(root.attributes)) target.documentElement.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
    const styles = Array.from(root.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'))
    target.head.append(...Array.from(root.querySelector('head')?.childNodes ?? []))
    target.body.replaceWith(body)

    // 沙箱禁止子頁執行事件處理器，由主頁等候書籍樣式表。
    const deadline = Date.now() + 5000
    while (target.defaultView && styles.some(link => !link.sheet)) {
        if (Date.now() >= deadline) throw Error('無法載入書籍樣式')
        await new Promise(resolve => setTimeout(resolve, 30))
    }
    if (!target.defaultView || !correctVerticalText(target)) return false
    if (url.hash) target.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView()

    return true
}
