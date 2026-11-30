<script setup lang="ts">
import { themes } from '@/editor/themes'
import { NOT_SUPPORTED_THEMES } from '@/static'
import { useEPUB } from '@/stores/epub'
import { useTheme } from '@/stores/theme'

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

const theme = useTheme()
const epub = useEPUB()
const router = useRouter()

const supported_themes = themes.filter(t => !NOT_SUPPORTED_THEMES.includes(t))
const options = supported_themes
    .map(t => t.split('-')
        .map(t => t.charAt(0).toUpperCase() + t.slice(1))
        .join(' '))

const selected_theme = ref(options[supported_themes.indexOf(theme.shiki)])

function set_theme(t: string) {
    theme.set_theme(supported_themes[options.indexOf(t)])
}
</script>

<template>
  <div class="toolbar">
    <div
      flex="~ justify-start items-center"
      text="#0088f0"
    >
      <MenuIcon
        name="read-book"
        tip="開啟"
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
        name="create-epub-2"
        tip="新增ePub2"
        @click="emit('create', 2)"
      />
      <MenuIcon
        name="create-epub-3"
        tip="新增ePub3"
        @click="emit('create', 3)"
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
    <q-select
      v-model="selected_theme"
      square
      outlined
      dense
      label="主題"
      popup-content-class="bg-var-eb-bg text-var-eb-fg"
      color="fg"
      w="175"
      :options="options"
      :dark="theme.dark"
      @update:model-value="set_theme"
    />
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
