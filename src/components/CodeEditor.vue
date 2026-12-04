<script setup lang="ts">
import { shikiToMonaco } from '@shikijs/monaco'
import { useElementRef } from 'composables/useComp'
import type { HighlighterCore } from 'shiki/index.mjs'
import { create_controller } from '@/editor'
import { getLighter } from '@/editor/shiki'
import { useTheme } from '@/stores/theme'
import { useEPUB } from '@/stores/epub'
import { invoke_write_text, mark_changed } from '@/invoke'
import { check_xml } from '@/utils/xml'
import { useActivity } from '@/composables/useActivity'
import { pending_writes } from '@/editor/pending-writes'
import { notif_negative } from '@/notif'
import { usePreview } from '@/stores/preview'
import { is_html, is_style } from '@/utils/is'
import { bookCompletionIndex } from '@/editor/completion'

const theme = useTheme()
const epub = useEPUB()

const editor = useElementRef()
const monaco_controller = create_controller()
const activity_node = useActivity()
let applying_code = false
const preview = usePreview()

monaco_controller.on_change_code(() => {
    if (applying_code || !epub.dir || !epub.current.id) {
        return
    } 
    
    const dir = epub.dir
    const id = epub.current.id
    const code = monaco_controller.get_code()
    bookCompletionIndex.updateForBook(dir, id, code)
    const is_navigation = activity_node.opened_node?.type === 'navigation'
    mark_changed()
    pending_writes.schedule(`${dir}/${id}`, async() => {
        await invoke_write_text(dir, id, code)
        if (epub.dir !== dir || epub.current.id !== id) {
            return
        }
        if (id.endsWith('.opf') && check_xml(code)) {
            await epub.reload_opf()
            epub.parse_metadata()
        }
        if (is_navigation && check_xml(code)) {
            await epub.parse_contents()
        }
        if (is_html(id) || is_style(id)) {
            preview.reload_iframe()
        }
    })
})

pending_writes.onError = () => notif_negative('寫入快取失敗，修改仍待儲存，請重試儲存。')

monaco_controller.on_change_lang(() => {
    epub.current.lang = monaco_controller.get_lang()
})

watch(() => epub.current.code, () => {
    applying_code = true
    try {
        monaco_controller.set_code(epub.current.code)
    }
    finally {
        applying_code = false
    }
}, { flush: 'sync' })

watch(() => epub.current.lang, () => {
    monaco_controller.set_lang(epub.current.lang)
})

let hightlighter: HighlighterCore
onMounted(async() => {

    const monaco = monaco_controller.create_monaco(editor.value)
    if (!hightlighter) {
        hightlighter = await getLighter()

        // @ts-expect-error shikiToMonaco forced import monaco from 'monaco-editor-core', but here is 'monaco-editor'.
        shikiToMonaco(hightlighter, monaco)
    }
    watch(() => theme.shiki, () => {
        monaco.editor.setTheme(theme.shiki)

        const theme_colors = hightlighter.getTheme(theme.shiki)

        theme.color = theme_colors.fg
        theme.background = theme_colors.bg
        theme.dark = theme_colors.type === 'dark'
        theme.set_colors()
    }, { immediate: true })
})
</script>

<template>
  <div
    ref="editor"
    style="width: 100%; height: calc(100% - 42px);"
    pst="abs inset-0"
  />
</template>
