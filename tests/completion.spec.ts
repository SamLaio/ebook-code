import { describe, expect, it } from 'vitest'
import { CompletionIndex, canSuggest, completeBook } from '../src/editor/completion'

const files = {
    'OPS/Text/a.xhtml': '<html><head><link rel="stylesheet" href="../Styles/main.css"/></head><body><h1 id="章 一">章</h1><p class="local"/></body></html>',
    'OPS/Text/b.xhtml': '<html><body><p id="note"/><p id="fn1"/><p id="fnref1"/></body></html>',
    'OPS/Styles/main.css': '@import "extra.css"; .chapter, .note:hover { color: red } /* .fake {} */',
    'OPS/Styles/extra.css': '@import "main.css"; .extra { margin: 0 }',
    'OPS/Images/封面 A#1.png': null,
    'OPS/Fonts/Book.ttf': null,
    'OPS/Audio/sample.mp3': null,
    'OPS/Video/sample.mp4': null,
}
function fixture(path = 'OPS/Text/a.xhtml', version = 3) {
    const index = new CompletionIndex()
    index.replace(files)

    return (input: string) => {
        const offset = input.indexOf('|')
        const prefix = files[path as keyof typeof files] || ''
        const text = prefix + input.replace('|', '')

        return completeBook(index, { path, version, text, offset: prefix.length + offset }).map(s => ({ ...s, start: s.start - prefix.length, end: s.end - prefix.length }))
    }
}
describe('離線 EPUB 補全', () => {
    it('依 EPUB 版本列出標籤及適用屬性，略過已存在的屬性', () => {
        expect(fixture()('<vid|').map(s => s.label)).toContain('video')
        expect(fixture(undefined, 2)('<vid|').map(s => s.label)).not.toContain('video')
        const items = fixture()('<img src="a.png" al|')
        expect(items.map(s => s.label)).toContain('alt')
        expect(fixture()('<img src="a.png" |').map(s => s.label)).not.toContain('src')
    })
    it('只提示尚未關閉的標籤，忽略註解及屬性中的大於符號', () => {
        expect(fixture()('<div title=">"><p>正文</p><!-- <aside> --></|').map(s => s.label)).toEqual(['div'])
    })
    it('檔案補全保留大小寫並以相對 URL 編碼特殊檔名', () => {
        const item = fixture()('<img src="../Images/|" alt="" />').find(s => s.source?.endsWith('.png'))!
        expect(item.insertText).toBe('../Images/%E5%B0%81%E9%9D%A2%20A%231.png')
        expect(item.source).toBe('OPS/Images/封面 A#1.png')
        expect(fixture()('<img src="|"/>').every(s => !s.source?.endsWith('.ttf'))).toBe(true)
    })
    it('完整取代游標兩側的屬性值，避免殘留舊路徑', () => {
        const input = '<img src="../Im|old.png"/>'
        const s = fixture()(input)[0]
        const text = input.replace('|', '')
        expect(text.slice(0, s.start) + s.insertText + text.slice(s.end)).not.toContain('old.png')
    })
    it('本頁及跨頁錨點使用實際 ID，保留路徑、編碼片段', () => {
        expect(fixture()('<a href="#|">').map(s => s.insertText)).toContain('#%E7%AB%A0%20%E4%B8%80')
        expect(fixture()('<a href="b.xhtml#n|">').map(s => s.insertText)).toContain('b.xhtml#note')
        expect(fixture()('<a href="b.xhtml#not|">').map(s => s.label)).toEqual(['note'])
        expect(fixture()('<a href="https://example.com/#|">')).toEqual([])
    })
    it('類別涵蓋目前文件、連結 CSS 及循環 @import，排除註解與未連結 CSS', () => {
        const index = new CompletionIndex(); index.replace({ ...files, 'OPS/Styles/unused.css': '.unused {}' })
        const text = `${files['OPS/Text/a.xhtml']}<p class="local ch">`
        const result = completeBook(index, { path: 'OPS/Text/a.xhtml', version: 3, text, offset: text.length - 2 })
        expect(result.map(s => s.label)).toEqual(['chapter'])
        const all = fixture()('<link rel="stylesheet" href="../Styles/main.css"/><p class="|">').map(s => s.label)
        expect(all).toEqual(expect.arrayContaining(['chapter', 'note', 'extra']))
        expect(all).not.toContain('fake')
    })
    it('CSS url、@import 與字型路徑依 CSS 所在位置補全', () => {
        expect(fixture('OPS/Styles/main.css')('p {background: url("|") }').find(s => s.source?.endsWith('.png'))?.insertText).toContain('../Images/')
        expect(fixture('OPS/Styles/main.css')('@import "|";').every(s => s.source?.endsWith('.css'))).toBe(true)
        const imports = fixture('OPS/Styles/main.css')('@import url("|");')
        expect(imports.map(s => s.source)).toEqual(['OPS/Styles/extra.css'])
        expect(fixture('OPS/Styles/main.css')('@font-face { src: url(|) }').some(s => s.source?.endsWith('.ttf'))).toBe(true)
    })
    it('未閉合的 CSS 路徑只取代路徑片段，保留後方宣告與換行', () => {
        for (const input of ['p { background: url("../Im|); color: red }', '@import "ex|;\np { color: red }']) {
            const item = fixture('OPS/Styles/main.css')(input)[0]
            const text = input.replace('|', '')
            expect(text.slice(item.end)).toBe(input.slice(input.indexOf('|') + 1))
        }
    })
    it('已閉合的 CSS 路徑完整取代引號內合法的括號及分號', () => {
        const index = new CompletionIndex()
        index.replace({ 'OPS/Images/cover(1).png': null })
        const input = 'p {background:url("../Images/cov|er(2);{old}.png"); color:red}'
        const text = input.replace('|', '')
        const item = completeBook(index, { path: 'OPS/Styles/main.css', version: 3, text, offset: input.indexOf('|') })[0]
        expect(text.slice(0, item.start) + item.insertText + text.slice(item.end)).toBe('p {background:url("../Images/cover%281%29.png"); color:red}')
    })
    it('編輯既有屬性名稱保留值，並排除游標後已有的屬性', () => {
        const input = '<img s|rc="original.png"/>'
        const item = fixture()(input).find(s => s.label === 'src')!
        const text = input.replace('|', '')
        expect(text.slice(0, item.start) + item.insertText + text.slice(item.end)).toBe('<img src="original.png"/>')
        expect(fixture()('<img s| src="original.png"/>').some(s => s.label === 'src')).toBe(false)
    })
    it('URI 編碼保護單引號屬性、CSS url 括號與錨點', () => {
        const index = new CompletionIndex()
        index.replace({ 'OPS/Images/John\'s cover(1).png': null, 'OPS/Text/b.xhtml': '<p id="John\'s(note)"/>' })
        for (const [path, input] of [['OPS/Text/a.xhtml', '<img src=\'|\'/ >'], ['OPS/Styles/main.css', 'p {background:url(|)}']]) {
            const text = input.replace('|', '')
            const item = completeBook(index, { path, version: 3, text, offset: input.indexOf('|') })[0]
            expect(item.insertText).toBe('../Images/John%27s%20cover%281%29.png')
        }
        const text = '<a href="b.xhtml#">'
        expect(completeBook(index, { path: 'OPS/Text/a.xhtml', version: 3, text, offset: text.length - 2 })[0].insertText).toBe('b.xhtml#John%27s%28note%29')
    })
    it('CSS 跳脫類別插入 XHTML 時保留 XML 屬性安全', () => {
        const index = new CompletionIndex()
        index.replace({ 'OPS/Styles/main.css': '.foo\\&bar {color:red}' })
        const text = '<link rel="stylesheet" href="../Styles/main.css"/><p class="foo">'
        expect(completeBook(index, { path: 'OPS/Text/a.xhtml', version: 3, text, offset: text.length - 2 })[0].insertText).toBe('foo&amp;bar')
    })
    it('EPUB 3 詞彙與片段依版本過濾，雙向註腳產生未使用的 ID', () => {
        expect(fixture()('<section epub:type="ch|">').map(s => s.label)).toContain('chapter')
        expect(fixture(undefined, 2)('<section epub:type="|">')).toEqual([])
        const snippet = fixture('OPS/Text/b.xhtml')('<epub-foot|').find(s => s.label === 'epub-footnote')!
        expect(snippet.insertText).toContain('id="fn2"')
        expect(snippet.insertText).toContain('href="#fnref2"')
        expect(snippet.insertText).toContain('xmlns:epub=')
        expect(fixture(undefined, 2)('<epub-foot|')[0].insertText).not.toContain('epub:type')
    })
    it('片段取代已存在的標籤結尾，已有屬性時不提供片段', () => {
        const input = '<epub-link|>'
        const item = fixture()(input).find(s => s.label === 'epub-link')!
        const text = input.replace('|', '')
        expect(text.slice(0, item.start) + item.insertText + text.slice(item.end)).toBe('<a href="${1:}">${2:連結文字}</a>$0')
        expect(fixture()('<epub-link| title="保留"/>').some(s => s.snippet)).toBe(false)
    })
    it('正文、註解與指令碼中不彈出，讀取補全不改動來源', () => {
        const input = '<p>這是正文|</p>'
        expect(fixture()(input)).toEqual([])
        expect(fixture()('<!-- <im| -->')).toEqual([])
        expect(fixture()('<script>const x = "<im|"</script>')).toEqual([])
        expect(files['OPS/Text/b.xhtml']).toContain('id="fn1"')
    })
    it('未儲存內容會立即更新，移除或換書後不留下舊檔與錨點', () => {
        const index = new CompletionIndex(); index.replace(files)
        index.update('OPS/Text/b.xhtml', '<p id="new"/>')
        const request = { path: 'OPS/Text/a.xhtml', version: 3, text: '<a href="b.xhtml#">', offset: 17 }
        expect(completeBook(index, request).map(s => s.label)).toContain('new')
        index.replace({ 'OPS/Text/a.xhtml': '' })
        expect(completeBook(index, request)).toEqual([])
    })
    it('重疊非同步讀取拒絕舊結果，並保留載入期間的新編輯', async() => {
        const index = new CompletionIndex()
        let finish!: (files: Record<string, string | null>)=> void
        const pending = index.load('one', () => new Promise(resolve => { finish = resolve }))
        index.update('a.xhtml', '<p id="unsaved"/>')
        finish({ 'a.xhtml': '<p id="old"/>' }); await pending
        expect(index.document('a.xhtml')?.ids).toEqual(['unsaved'])
        const stale = index.load('one', () => new Promise(resolve => { finish = resolve }))
        await index.load('two', async() => ({ 'b.xhtml': '<p id="current"/>' }))
        finish({ 'a.xhtml': 'old' }); await stale
        expect(index.paths).toEqual(['b.xhtml'])
    })
    it('未完成引號不會把後方正文納入補全取代範圍', () => {
        const input = '<img src="../Im|\n<p>保留正文</p>'
        const item = fixture()(input)[0],
            text = input.replace('|', '')
        expect(text.slice(item.end)).toContain('<p>保留正文</p>')
        expect(item.end).toBe(input.indexOf('|'))
    })
    it('閉合屬性中的另一種引號不會阻擋後續屬性提示', () => {
        expect(fixture()('<img title="Sam\'s book" al|').map(s => s.label)).toContain('alt')
        const items = fixture()('<p title="class=\'" |></p>')
        expect(items.map(s => s.label)).not.toContain('chapter')
        expect(items.find(s => s.label === 'class')?.kind).toBe('property')
    })
    it('嵌套媒體查詢、CSS 跳脫類別與未加引號的匯入均可索引', () => {
        const index = new CompletionIndex()
        index.replace({ ...files, 'OPS/Styles/main.css': '@import url(extra.css); @media print { .chapter\\:title {color:red} }' })
        const input = '<link rel="stylesheet" href="../Styles/main.css"/><p class="">'
        const items = completeBook(index, { path: 'OPS/Text/a.xhtml', text: input, offset: input.length - 2, version: 3 })
        expect(items.map(s => s.label)).toEqual(expect.arrayContaining(['chapter:title', 'extra']))
    })
    it('註腳片段只在可放區塊的位置提供，EPUB 2 使用合法的段落與 div', () => {
        expect(fixture()('<p><epub-foot|').some(s => s.label === 'epub-footnote')).toBe(false)
        expect(fixture(undefined, 2)('<epub-foot|')[0].insertText).toMatch(/^p><a/)
    })
    it('CSS 註解與一般字串不自動提示，url 與匯入字串可以', () => {
        expect(canSuggest('a.css', 'p {content:"hello', 17)).toBe(false)
        expect(canSuggest('a.css', '/* url(', 7)).toBe(false)
        expect(canSuggest('a.css', '@import "', 9)).toBe(true)
        expect(canSuggest('a.css', 'p {background:url("', 19)).toBe(true)
    })
    it('未完成且含大量跳脫字元的 CSS 選擇器不會卡住補全', () => {
        const index = new CompletionIndex()
        index.replace({ ...files, 'OPS/Styles/main.css': `.chapter[data-title="${'\\'.repeat(36)} { color:red }` })
        const started = performance.now()
        expect(index.classes('OPS/Text/a.xhtml', files['OPS/Text/a.xhtml']).has('chapter')).toBe(true)
        expect(performance.now() - started).toBeLessThan(200)
    })
})
