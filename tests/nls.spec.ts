import { describe, expect, it } from 'vitest'
import nlsPlugin, { Languages } from '../plugins/nls'
import zhHans from '../plugins/nls/zh-hans.json'
import zhHant from '../plugins/nls/zh-hant.json'

function localization() {
    const plugin = nlsPlugin({
        locale: Languages.zh_hant,
        localeData: { contents: { 'vs/editor/test': { find: '尋找 {0}', action: '開啟檔案' } } },
    })
    const load = plugin.load as (path: string)=> string
    const code = load('/monaco-editor/esm/vs/nls.js')
        .replace(/^import .*$/gm, '')
        .replace(/^export {.*$/gm, '')
        .replace(/export function /g, 'function ')
    const api = new Function('getNLSLanguage', 'getNLSMessages', `${code}; return { localize, localize2 }`)(() => 'zh-tw', () => undefined)

    return { plugin, api }
}

describe('Monaco localization', () => {
    it('preserves all existing message keys and interpolation placeholders', () => {
        const original = zhHans.contents as Record<string, Record<string, string>>
        const localized = zhHant.contents as Record<string, Record<string, string>>
        expect(Object.keys(localized)).toEqual(Object.keys(original))
        for (const [module, messages] of Object.entries(original)) {
            expect(Object.keys(localized[module])).toEqual(Object.keys(messages))
            for (const [key, message] of Object.entries(messages)) {
                expect(localized[module][key].match(/{\d+}/g)).toEqual(message.match(/{\d+}/g))
            }
        }
    })

    it('uses Traditional Chinese for editor search and clipboard labels', () => {
        expect(zhHant.contents['vs/editor/contrib/find/browser/findWidget']['label.find']).toBe('尋找')
        expect(zhHant.contents['vs/editor/contrib/find/browser/findWidget']['label.replace']).toBe('取代')
        expect(zhHant.contents['vs/editor/contrib/clipboard/browser/clipboard']['actions.clipboard.pasteLabel']).toBe('貼上')
    })

    it('translates messages and keeps interpolation placeholders functional', () => {
        const { api } = localization()
        expect(api.localize('vs/editor/test', 'find', 'Find {0}', '文字')).toBe('尋找 文字')
    })

    it('translates command labels exposed through localize2', () => {
        const { api } = localization()
        expect(api.localize2('vs/editor/test', 'action', 'Open File')).toEqual({ value: '開啟檔案', original: 'Open File' })
    })

    it('adds module context to both localization call forms', () => {
        const { plugin } = localization()
        const transform = plugin.transform as (code: string, path: string)=> { code: string }
        const result = transform('nls.localize(\'find\', \'Find\'); nls.localize2(\'action\', \'Open File\')', '/monaco-editor/esm/vs/editor/test.js')
        expect(result.code).toContain('localize(\'vs/editor/test\', \'find\'')
        expect(result.code).toContain('localize2(\'vs/editor/test\', \'action\'')
    })
})
