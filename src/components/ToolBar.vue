<script setup lang="ts">
import { useEPUB } from '@/stores/epub'
import { useProblems } from '@/stores/problems'
import { useArchive } from '@/stores/archive'
import newFileIcon from '@/svg/new-file.svg'
import epub2Icon from '@/svg/create-epub-2.svg'
import epub3Icon from '@/svg/create-epub-3.svg'
import { redo, undo } from '@/editor'
import { DISPLAY } from '@/static'

const emit = defineEmits<{
    (e: 'open'): void,
    (e: 'save'): void,
    (e: 'create', version: number): void,
    (e: 'meta'): void,
    (e: 'cover'): void,
    (e: 'insert-file'): void,
    (e: 'contents'): void,
    (e: 'preview'): void,
    (e: 'split-at-marker'): void
    (e: 'split-at-cursor'): void
    (e: 'insert-marker'): void
}>()

const epub = useEPUB()
const problems = useProblems()
const archive = useArchive()
const subsetVisible = ref(false)
const router = useRouter()
const historyDisabled = computed(() => !epub.editable || epub.display !== DISPLAY.CODE || !epub.current.id || epub.is_working || epub.is_saving || archive.busy)
</script>

<template>
  <div class="toolbar">
    <div
      flex="~ justify-start items-center"
      text="#0088f0"
    >
      <q-btn-dropdown
        split
        unelevated
        class="new-book-button"
        :icon="`img:${newFileIcon}`"
        aria-label="新增 EPUB 3；下拉選擇 EPUB 版本"
        dropdown-icon="expand_more"
        :disable="epub.is_working || epub.is_saving || archive.busy"
        @click="emit('create', 3)"
      >
        <template #label>
          <span class="new-book-label">新增 EPUB 3</span>
          <q-tooltip :delay="500">
            新增 EPUB 3；箭頭可選 EPUB 2／3
          </q-tooltip>
        </template>
        <q-list>
          <q-item
            v-close-popup
            clickable
            aria-label="新增 EPUB 3（預設）"
            @click="emit('create', 3)"
          >
            <q-item-section>
              <q-icon
                :name="`img:${epub3Icon}`"
                size="30px"
              />
            </q-item-section>
            <q-tooltip>新增 EPUB 3（預設）</q-tooltip>
          </q-item>
          <q-item
            v-close-popup
            clickable
            aria-label="新增 EPUB 2"
            @click="emit('create', 2)"
          >
            <q-item-section>
              <q-icon
                :name="`img:${epub2Icon}`"
                size="30px"
              />
            </q-item-section>
            <q-tooltip>新增 EPUB 2</q-tooltip>
          </q-item>
        </q-list>
      </q-btn-dropdown>
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="open-file"
        tip="開啟 EPUB 檔案"
        @click="emit('open')"
      />
      <MenuIcon
        name="save-file"
        tip="儲存"
        :disable="!epub.editable"
        @click="epub.editable && emit('save')"
      />
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="undo"
        tip="復原（Ctrl+Z）"
        :disable="historyDisabled"
        role="button"
        aria-label="復原"
        :tabindex="historyDisabled ? -1 : 0"
        @click="undo"
        @keydown.enter.prevent="!historyDisabled && undo()"
        @keydown.space.prevent="!historyDisabled && undo()"
      />
      <MenuIcon
        name="redo"
        tip="重做（Ctrl+Y）"
        :disable="historyDisabled"
        role="button"
        aria-label="重做"
        :tabindex="historyDisabled ? -1 : 0"
        @click="redo"
        @keydown.enter.prevent="!historyDisabled && redo()"
        @keydown.space.prevent="!historyDisabled && redo()"
      />
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="separator"
        tip="插入分割標記"
        :disable="!epub.editable"
        @click="emit('insert-marker')"
      />
      <MenuIcon
        name="separator-horizontal"
        tip="依分割標記拆成多個章節檔案"
        :disable="!epub.editable"
        @click="emit('split-at-marker')"
      />
      <MenuIcon
        name="separator-vertical"
        tip="在游標處拆成前後兩個章節檔案"
        :disable="!epub.editable"
        @click="emit('split-at-cursor')"
      />
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="image"
        tip="新增檔案"
        :disable="!epub.editable"
        @click="emit('insert-file')"
      />
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="epub-meta"
        tip="中繼資料"
        :disable="!epub.editable"
        @click="epub.editable && emit('meta')"
      />
      <MenuIcon
        name="cover"
        tip="封面"
        :disable="!epub.editable"
        @click="epub.editable && emit('cover')"
      />
      <MenuIcon
        name="contents"
        tip="目錄"
        :disable="!epub.editable"
        @click="epub.editable && emit('contents')"
      />
      <q-separator
        m="x-10"
        vertical
        class="sprt"
      />
      <MenuIcon
        name="check-book"
        tip="檢查書籍格式（EPUBCheck，F7）"
        :disable="!epub.editable || problems.running || epub.is_working || epub.is_saving"
        role="button"
        aria-label="檢查書籍格式"
        :tabindex="epub.editable && !problems.running && !epub.is_working && !epub.is_saving ? 0 : -1"
        @click="problems.checkFull()"
        @keydown.enter.prevent="problems.checkFull()"
        @keydown.space.prevent="problems.checkFull()"
      />
      <MenuIcon
        name="convert-epub"
        tip="EPUB 2 轉 EPUB 3"
        :disable="!archive.canOpenConversion || epub.is_working || epub.is_saving || archive.busy"
        role="button"
        aria-label="EPUB 2 轉 EPUB 3"
        @click="archive.previewConversion()"
      />
      <MenuIcon
        name="font-subset"
        tip="字型子集化"
        :disable="!epub.editable || epub.is_working || epub.is_saving"
        role="button"
        aria-label="字型子集化"
        @click="subsetVisible = true"
      />
      <MenuIcon
        name="search"
        tip="全書搜尋"
        :disable="!epub.editable"
        @click="router.push('/search')"
      />
      <MenuIcon
        name="eyes"
        tip="預覽"
        :disable="!epub.editable"
        @click="epub.editable && emit('preview')"
      />
    </div>
    <FontSubset v-model="subsetVisible" />
  </div>
</template>

<style scoped>
.new-book-button {
  margin: 2px 10px;
  height: 38px;
  color: #0088f0;
  background: #fff;
  opacity: 0.8;
  border-radius: 5px;
  box-shadow: 0 0 2px var(--vscode-foreground);
}
.new-book-button:hover { opacity: 1; }
.new-book-button :deep(.q-btn) {
  padding: 4px;
  min-height: 38px;
  background-color: #fff;
  color: #0088f0;
}
.new-book-button :deep(.q-icon) { width: 30px; height: 30px; margin: 0; }
.new-book-button :deep(.q-btn-dropdown__arrow-container) { padding: 4px 2px; }
.new-book-button :deep(.q-btn-dropdown__arrow) { width: 18px; }
.new-book-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.toolbar {
  display: flex;
  justify-content: space-between;
  background-color: var(--vscode-menu-background);
  padding: 0 5px;
  color: var(--vscode-menu-foreground);
  border-width: 0 0 1px 0;
  border-style: solid;
  border-color: var(--vscode-textSeparator-foreground);
  user-select: none;
}
</style>
