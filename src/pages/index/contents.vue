<script setup lang="ts">
import { useEPUB } from '@/stores/epub'
import { activity_contents } from '@/composables/useActivity'
import type { ContentsNode } from '@/components/types'
import { contents_setting } from '@/composables/contents_setting'

const epub = useEPUB()

function open(node: ContentsNode) {
    if (activity_contents.selected_node) {
        activity_contents.selected_node.selected = false
    }

    activity_contents.selected_node = node
    activity_contents.selected_node.selected = true

    const [id, $id] = node.id.split('#')
    if (node.id in epub.contents_id_lnum) {
        epub.open_by_id(id, epub.contents_id_lnum[node.id], $id ? `#${$id}` : undefined)
    }
    else {
        epub.open_by_id(id, 1)
    }
}
</script>

<template>
  <div class="contents-actions">
    <q-btn
      flat
      dense
      round
      icon="edit_note"
      aria-label="編輯目錄"
      @click="contents_setting = true"
    >
      <q-tooltip>編輯目錄</q-tooltip>
    </q-btn>
  </div>
  <q-scroll-area
    visible
    style="height: calc(100% - 32px);padding-bottom: 12px;"
  >
    <ContentsTree
      :contents="epub.contents_tree"
      :edit="false"
      @open="open"
    />
  </q-scroll-area>
</template>

<style scoped>
.contents-actions { height: 32px; display: flex; align-items: center; justify-content: flex-end; padding: 0 4px; }
.contents-actions :deep(.q-btn) { background: transparent; color: var(--vscode-menu-foreground); }
</style>
