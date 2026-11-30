<script setup lang="ts">
import { open } from '@tauri-apps/plugin-dialog'
import { invoke } from '@tauri-apps/api/core'
import { load } from 'cheerio'
import { vMove } from '@/directives/v-move'
import { insert_text } from '@/editor'
import { useEPUB } from '@/stores/epub'
import { basename, filename, relative } from '@/utils/path'
import { dialogPaths, resourceExtensions, resourceType } from '@/utils/resource-import'
import type { ResourceKind } from '@/utils/resource-import'
import type { BookFiles } from '@/utils/book-check'
import { importExternalResources } from '@/editor/import-resources'
import { resourceDialog } from '@/composables/resource-dialog'

const emit = defineEmits<{ (e: 'close'): void }>()
const epub = useEPUB(),
    tab = ref<ResourceKind>(resourceDialog.kind)
const selected = ref(''),
    queued = ref<string[]>([]),
    busy = ref(false),
    error = ref(''),
    status = ref(''),
    fallback = ref('')
const fallbacks = ref<{ label: string, value: string }[]>([])
const categories = [
    { kind: 'image', label: '圖片', icon: 'image', index: 2 },
    { kind: 'html', label: '章節', icon: 'article', index: 0 },
    { kind: 'style', label: '樣式', icon: 'code', index: 1 },
    { kind: 'font', label: '字型', icon: 'font_download', index: 3 },
    { kind: 'audio', label: '音訊', icon: 'audiotrack', index: 5 },
    { kind: 'video', label: '視訊', icon: 'videocam', index: 6 },
    { kind: 'js', label: '指令碼', icon: 'javascript', index: 4 },
    { kind: 'other', label: '其他', icon: 'folder', index: 7 },
]
const files = computed(() => epub.nodes[categories.find(c => c.kind === tab.value)?.index ?? 7]?.children ?? [])
const descriptions = computed(() => queued.value.map(path => ({ path, ...resourceType(path, epub.version) })))
const needsFallback = computed(() => descriptions.value.some(file => file.support === 'foreign'))
const canInsert = computed(() => !!selected.value && epub.current.id && /\.(?:xhtml|html|htm)$/i.test(epub.current.id) && (tab.value === 'image' || epub.version.startsWith('3') && ['audio', 'video'].includes(tab.value)))
watch(tab, () => { selected.value = '' })
async function loadFallbacks() {
    try {
        const files = await invoke<BookFiles>('book_snapshot', { dir: epub.dir })
        const $ = load(files[epub.opf_id] ?? '', { xmlMode: true })
        fallbacks.value = $('manifest > item[media-type="application/xhtml+xml"]').toArray()
            .map(el => ({ label: $(el).attr('href') ?? '', value: $(el).attr('id') ?? '' }))
    }
    catch (reason) { error.value = String(reason) }
}
onMounted(loadFallbacks)
async function browse() {
    if (busy.value) return
    error.value = ''; status.value = ''
    try {
        const extensions = resourceExtensions.filter(ext => resourceType(`file.${ext}`, epub.version).kind === tab.value)
        const result = await open({ multiple: true, filters: [{ name: categories.find(c => c.kind === tab.value)?.label ?? '資源', extensions }, { name: '所有支援的 EPUB 資源', extensions: resourceExtensions }] })
        queued.value = [...new Set([...queued.value, ...dialogPaths(result)])]
    }
    catch (reason) { error.value = String(reason) }
}
async function add() {
    if (!queued.value.length || busy.value) return
    busy.value = true; error.value = ''; status.value = ''
    try {
        const imported = await importExternalResources(epub, queued.value, fallback.value)
        queued.value = []
        if (imported.length) { tab.value = imported.at(-1)!.kind; await nextTick(); selected.value = imported.at(-1)!.to }
        status.value = `已加入 ${imported.length} 個檔案；原 EPUB 需另按儲存才會更新。`
        await loadFallbacks()
    }
    catch (reason) { error.value = String(reason) }
    finally { busy.value = false }
}
function insert() {
    if (!canInsert.value || busy.value) return
    const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
    const src = escape(relative(selected.value, epub.current.id).split('/')
        .map(segment => segment === '..' ? segment : encodeURIComponent(segment))
        .join('/'))
    if (tab.value === 'image') insert_text(`<img src="${src}" alt="${escape(filename(selected.value))}" />`)
    else insert_text(`<${tab.value} src="${src}" controls="controls">此閱讀器不支援${tab.value === 'audio' ? '音訊' : '視訊'}播放。</${tab.value}>`)
    emit('close')
}
</script>

<template>
  <div class="insert-file-dialog">
    <q-bar v-move>
      <div>新增檔案</div><q-space /><q-btn
        dense
        flat
        icon="close"
        aria-label="關閉新增檔案"
        :disable="busy"
        @click="emit('close')"
      />
    </q-bar>
    <div class="import-actions">
      <q-btn
        icon="folder_open"
        label="瀏覽外部檔案…"
        :disable="busy"
        @click="browse"
      /><span>EPUB {{ epub.version }} · 同名檔案會自動加上編號，不覆寫原資源。</span>
    </div>
    <div
      v-if="queued.length"
      class="import-queue"
    >
      <strong>待加入 {{ queued.length }} 個檔案</strong>
      <ul>
        <li
          v-for="file in descriptions"
          :key="file.path"
        >
          {{ basename(file.path) }} · {{ file.mime }} · {{ file.support === 'core' ? '核心資源' : file.support === 'exempt' ? '視訊：依閱讀器支援' : '相容性資源，需替代文件' }} <q-btn
            flat
            dense
            icon="close"
            :aria-label="`移除 ${basename(file.path)}`"
            :disable="busy"
            @click="queued = queued.filter(p => p !== file.path)"
          />
        </li>
      </ul>
      <q-select
        v-if="needsFallback"
        v-model="fallback"
        :options="fallbacks"
        emit-value
        map-options
        outlined
        dense
        label="不支援此格式時使用的書內 XHTML 替代文件"
        :disable="busy"
      />
      <q-btn
        color="primary"
        label="加入書籍"
        :loading="busy"
        :disable="busy || needsFallback && !fallback"
        @click="add"
      />
    </div>
    <p
      v-if="error"
      class="import-message"
      role="alert"
    >
      {{ error }}
    </p><p
      v-if="status"
      class="import-message"
      role="status"
    >
      {{ status }}
    </p>
    <div class="resource-browser">
      <q-tabs
        v-model="tab"
        vertical
      >
        <q-tab
          v-for="category in categories"
          :key="category.kind"
          :name="category.kind"
          :icon="category.icon"
          :label="category.label"
          :disable="busy"
        />
      </q-tabs>
      <div class="resource-list">
        <p v-if="!files.length">
          此分類尚無書內資源，可用上方按鈕瀏覽外部檔案。
        </p><button
          v-for="file in files"
          :key="file.id"
          type="button"
          :class="{ selected: selected === file.id }"
          @click="selected = file.id"
          @dblclick="insert"
        >
          {{ file.id }}
        </button>
      </div>
      <div class="resource-preview">
        <InsertPreview
          v-if="selected && ['image', 'audio', 'video'].includes(tab)"
          :file="selected"
        /><p v-else>
          選取資源可查看媒體預覽。章節、樣式、字型與指令碼加入後，可從書籍資源管理開啟。
        </p>
      </div>
    </div>
    <p class="import-message">
      章節檔需為 UTF-8 XHTML；引用的圖片、CSS 與字型須另外加入。音訊／視訊的直接插入適用 EPUB 3；非核心格式需有替代資源，播放支援依閱讀器而定。
    </p>
    <div class="import-footer">
      <q-btn
        v-if="canInsert"
        label="插入至游標"
        :disable="busy"
        @click="insert"
      /><q-btn
        label="關閉"
        :disable="busy"
        @click="emit('close')"
      />
    </div>
  </div>
</template>

<style scoped>
.insert-file-dialog { width: 1000px; max-width: 94vw; max-height: 92vh; overflow: auto; background: var(--eb-bg); color: var(--eb-fg); }
.import-actions { display: flex; align-items: center; gap: 16px; padding: 14px; flex-wrap: wrap; }
.import-queue { margin: 0 14px 12px; padding: 12px; background: #8882; }
.import-queue ul { max-height: 140px; overflow: auto; padding-left: 20px; }
.import-queue .q-select { margin-bottom: 12px; }
.resource-browser { display: grid; grid-template-columns: 100px minmax(220px, 1fr) minmax(180px, 30%); min-height: 350px; height: 46vh; }
.resource-browser > * { overflow: auto; border-right: 1px solid #8883; }
.resource-list { padding: 8px; }
.resource-list button { display: block; width: 100%; border: 0; padding: 8px; color: inherit; background: transparent; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
.resource-list button.selected { background: var(--vscode-list-activeSelectionBackground, #8885); }
.resource-preview { padding: 10px; overflow-wrap: anywhere; }
.import-message { margin: 12px 14px; overflow-wrap: anywhere; }
.import-footer { display: flex; justify-content: flex-end; gap: 12px; padding: 14px; }
</style>
