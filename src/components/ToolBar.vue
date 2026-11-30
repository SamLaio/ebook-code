<script setup lang="ts">
import { useEPUB } from '@/stores/epub'
import { useProblems } from '@/stores/problems'
import { useArchive } from '@/stores/archive'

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
</script>

<template>
  <div class="toolbar">
    <div
      flex="~ justify-start items-center"
      text="#0088f0"
    >
      <MenuIcon
        name="create-epub-2"
        tip="新增 EPUB 2"
        @click="emit('create', 2)"
      />
      <MenuIcon
        name="create-epub-3"
        tip="新增 EPUB 3"
        @click="emit('create', 3)"
      />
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
        name="separator"
        tip="插入分割標記"
        :disable="!epub.editable"
        @click="emit('insert-marker')"
      />
      <MenuIcon
        name="separator-horizontal"
        tip="在標記處分割"
        :disable="!epub.editable"
        @click="emit('split-at-marker')"
      />
      <MenuIcon
        name="separator-vertical"
        tip="在游標處分割"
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
        :disable="!epub.editable || !epub.version.startsWith('2') || epub.is_working || epub.is_saving || archive.busy"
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
