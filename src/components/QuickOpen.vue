<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { useEPUB } from '@/stores/epub'
import { matchBookPaths } from '@/utils/quick-open'
import { basename } from '@/utils/path'
import { is_image, is_text } from '@/utils/is'
import { useTheme } from '@/stores/theme'
import { useActivity } from '@/composables/useActivity'

const epub = useEPUB()
const theme = useTheme()
const activity = useActivity()
const visible = ref(false)
const query = ref('')
const paths = ref<string[]>([])
const selected = ref(0)
const busy = ref(false)
const error = ref('')
const input = ref<{ focus: ()=> void, select: ()=> void }>()
const list = ref<HTMLElement>()
const results = computed(() => matchBookPaths(paths.value, query.value))
const canOpen = (path: string) => is_text(path) || is_image(path) || /\.smil$/i.test(path) || path === 'mimetype'
watch(results, () => { selected.value = 0 })
watch(() => epub.dir, () => { visible.value = false; paths.value = [] })

async function show() {
    if (!epub.editable || epub.is_working || epub.is_saving || epub.is_reading) return
    if (visible.value) {
        input.value?.focus(); input.value?.select()

        return
    }
    if (document.querySelector('[role="dialog"]')) return
    const dir = epub.dir
    visible.value = true
    query.value = ''; paths.value = []; error.value = ''; busy.value = true
    try {
        const files = await invoke<string[]>('book_paths', { dir })
        if (epub.dir === dir && visible.value) paths.value = files
    }
    catch (reason) { error.value = `無法列出書內檔案：${String(reason)}` }
    finally { busy.value = false }
}
async function choose(path = results.value[selected.value]) {
    if (!path || busy.value) return
    if (!canOpen(path)) {
        error.value = `檔案存在：${path}（此二進位格式目前無法預覽）`

        return
    }
    busy.value = true; error.value = ''
    try {
        const node = epub.flat_nodes[path] ?? { id: path, name: path, type: is_image(path) ? 'image' : 'source' }
        await epub.open(node)
        if (epub.current.id === path || is_image(path) && activity.opened_node?.id === path) visible.value = false
        else error.value = '無法開啟此檔案，請稍後再試。'
    }
    catch (reason) { error.value = String(reason) }
    finally { busy.value = false }
}
async function move(step: number) {
    if (!results.value.length) return
    selected.value = (selected.value + step + results.value.length) % results.value.length
    await nextTick()
    list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}
function shortcut(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault(); event.stopImmediatePropagation()
        if (!event.repeat && !event.isComposing) void show()
    }
}
function navigate(event: KeyboardEvent) {
    if (event.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); void move(event.key === 'ArrowDown' ? 1 : -1)
    }
    else if (event.key === 'Enter') { event.preventDefault(); void choose() }
}
onMounted(() => document.addEventListener('keydown', shortcut, true))
onBeforeUnmount(() => document.removeEventListener('keydown', shortcut, true))
</script>

<template>
  <q-dialog
    v-model="visible"
    position="top"
    @show="input?.focus()"
  >
    <q-card
      class="quick-open"
      aria-label="快速開啟 EPUB 內檔案"
    >
      <q-input
        ref="input"
        v-model="query"
        dense
        outlined
        autofocus
        :dark="theme.dark"
        :input-style="{ color: 'var(--vscode-input-foreground)' }"
        placeholder="輸入檔名或路徑（Ctrl+P）"
        aria-label="搜尋目前 EPUB 內的檔案"
        role="combobox"
        aria-controls="quick-open-results"
        aria-expanded="true"
        :aria-activedescendant="results.length ? `quick-open-result-${selected}` : undefined"
        @keydown="navigate"
      />
      <div
        class="quick-open-hint"
        role="status"
      >
        {{ busy ? '正在讀取…' : `找到 ${results.length} 個檔案 · ↑↓ 選擇 · Enter 開啟 · Esc 關閉` }}
      </div>
      <div
        v-if="error"
        class="quick-open-hint"
        role="alert"
      >
        {{ error }}
      </div>
      <div
        ref="list"
        class="quick-open-results"
      >
        <q-list
          id="quick-open-results"
          role="listbox"
          aria-label="書內檔案"
        >
          <q-item
            v-for="(path, index) in results"
            :id="`quick-open-result-${index}`"
            :key="path"
            clickable
            role="option"
            :aria-selected="index === selected"
            :class="{ 'quick-open-selected': index === selected }"
            @click="choose(path)"
          >
            <q-item-section>
              <q-item-label>{{ basename(path) }}</q-item-label>
              <q-item-label
                caption
                class="quick-open-path"
              >
                {{ path }}
              </q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
        <div
          v-if="!busy && !results.length"
          class="quick-open-hint"
        >
          目前 EPUB 找不到符合的檔案。
        </div>
      </div>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.quick-open { width: 620px; max-width: 92vw; margin-top: 50px; padding: 10px; background: var(--vscode-menu-background); color: var(--vscode-menu-foreground); }
.quick-open-results { max-height: 55vh; overflow-y: auto; }
.quick-open-hint { padding: 8px; font-size: 12px; }
.quick-open-selected { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
.quick-open-path { color: inherit; opacity: .7; overflow-wrap: anywhere; }
</style>
