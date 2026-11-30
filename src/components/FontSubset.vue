<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core'
import type { EpubContent } from './types'
import fontLicenses from '@/assets/font-licenses.txt?raw'
import { useEPUB } from '@/stores/epub'
import { useProblems } from '@/stores/problems'
import { syncWorkCopy } from '@/editor/sync-work-copy'
import { changed, mark_changed } from '@/invoke'
import { collectFontText } from '@/utils/font-text'
import type { BookFiles } from '@/utils/book-check'

interface FontResult { path: string, before: number, after: number, reason: string, flags: number }
const visible = defineModel<boolean>({ default: false })
const epub = useEPUB(), 
    problems = useProblems()
const busy = ref(false), 
    error = ref(''), 
    ignoreFlags = ref(false)
const fonts = ref<FontResult[]>([])
const saving = computed(() => fonts.value.reduce((n, f) => n + f.before - f.after, 0))
let expected: BookFiles = {}, 
    text = ''
let chapters: string[] = []
const source = reactive({ dir: '', revision: -1 })
const stale = computed(() => source.dir !== epub.dir || source.revision !== changed.revision)
const size = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
async function preview() {
    if (busy.value || !epub.editable) return
    busy.value = true; error.value = ''; fonts.value = []
    try {
        await syncWorkCopy(epub)
        source.dir = epub.dir; source.revision = changed.revision
        const dir = source.dir
        expected = await invoke<BookFiles>('book_snapshot', { dir })
        if (stale.value) throw new Error('書籍已變更，請重新預覽。')
        text = collectFontText(expected)
        chapters = epub.nodes[0].children?.map(node => node.id) ?? []
        const result = await invoke<{ fonts: FontResult[] }>('subset_fonts', { dir, expected, text, chapters, apply: false, ignoreFlags: ignoreFlags.value })
        fonts.value = result.fonts
    }
    catch (reason) { error.value = String(reason) }
    finally { busy.value = false }
}
async function apply() {
    if (busy.value || stale.value || !saving.value) return
    busy.value = true; epub.is_working = true; error.value = ''
    const path = epub.save_path
    try {
        const result = await invoke<{ content: EpubContent, backup: string }>('subset_fonts', { dir: source.dir, expected, text, chapters, apply: true, ignoreFlags: ignoreFlags.value })
        if (stale.value) throw new Error(`書籍已變更；原內容仍保留，備份：${result.backup}`)
        await epub.close_epub()
        await epub.parse(result.content)
        epub.save_path = path
        mark_changed(); visible.value = false
    }
    catch (reason) { error.value = String(reason) }
    finally { busy.value = false; epub.is_working = false }
    if (!error.value) await problems.checkFull()
}
watch(visible, value => { if (value) { ignoreFlags.value = false; void preview() } })
</script>

<template>
  <q-dialog
    v-model="visible"
    :persistent="busy"
  >
    <q-card class="font-subset-dialog">
      <q-card-section>
        <h2>字型子集化</h2>
        <p>依目前書籍全部文字、CSS、SVG 與屬性內容，縮小內嵌 TTF／OTF 字型；保留字形替換、排版與字元對應。無法縮小的字型保留原檔。</p>
        <p>先備份再建立工作副本，原 EPUB 需另按儲存才會更新。之後新增文字可能需要重新匯入完整字型。</p>
        <q-checkbox
          v-model="ignoreFlags"
          label="忽略字型內的嵌入／禁止子集化旗標（我確認可處理此字型）"
          :disable="busy"
          @update:model-value="preview"
        />
        <p
          v-if="error"
          role="alert"
        >
          {{ error }}
        </p>
        <p
          v-if="busy"
          role="status"
        >
          正在處理字型…
        </p>
        <p v-else-if="!fonts.length">
          書籍中沒有可處理的內嵌字型。
        </p>
        <table v-if="fonts.length">
          <thead><tr><th>字型</th><th>原始</th><th>子集</th><th>說明</th></tr></thead><tbody>
            <tr
              v-for="font in fonts"
              :key="font.path"
            >
              <td>{{ font.path }}</td><td>{{ size(font.before) }}</td><td>{{ size(font.after) }}</td><td>{{ font.reason || (font.flags ? '已依勾選設定忽略嵌入旗標' : '可套用') }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="saving">
          預計減少 {{ size(saving) }}。
        </p>
        <p v-if="stale && fonts.length">
          內容已變更，請重新預覽。
        </p>
      </q-card-section>
      <q-card-section><details><summary>字型處理元件與授權</summary><pre style="white-space: pre-wrap; font-size: 12px">{{ fontLicenses }}</pre></details></q-card-section>
      <q-card-actions align="right">
        <q-btn
          flat
          label="取消"
          :disable="busy"
          @click="visible = false"
        /><q-btn
          flat
          label="重新預覽"
          :disable="busy"
          @click="preview"
        /><q-btn
          label="套用字型子集"
          :disable="busy || stale || !saving"
          @click="apply"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.font-subset-dialog { width: 950px; max-width: 92vw; max-height: 90vh; background: var(--eb-bg); color: var(--eb-fg); overflow: auto; }
h2 { font-size: 20px; margin: 0 0 12px; }
table { width: 100%; border-collapse: collapse; text-align: left; }
td, th { padding: 8px; border-bottom: 1px solid #8885; overflow-wrap: anywhere; }
</style>
