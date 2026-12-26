import { createPinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { useOption } from '../src/stores/option'

const update = vi.hoisted(() => vi.fn())
vi.mock('@/editor', () => ({ update_option: update, set_indent: vi.fn() }))

it('編輯器套用自動斷行，重新啟動會沿用偏好，還原預設則關閉', async() => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: data.set.bind(data) }
    function openEditor() {
        const pinia = createPinia().use(createPersistedState({ storage }))
        createApp({}).use(pinia)
        const option = useOption(pinia)
        option.$subscribe(() => option.save())

        return option
    }
    const option = openEditor()
    option.value.wordWrap = true
    await nextTick()
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ wordWrap: 'on' }))
    const restored = openEditor()
    expect(restored.value.wordWrap).toBe(true)
    restored.$reset()
    await nextTick()
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ wordWrap: 'off' }))
    expect(openEditor().value.wordWrap).toBe(false)
})
