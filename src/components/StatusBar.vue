<script setup lang="ts">
import { changed } from '@/invoke'
import { useEPUB } from '@/stores/epub'
import { useProblems } from '@/stores/problems'

const epub = useEPUB()
const problems = useProblems()
</script>

<template>
  <div
    h="30"
    bg="var-eb-bg"
    text="var-eb-fg"
    pst="fix b-0 l-0 r-0"
    p="x-20"
    flex="~ items-center justify-between"
    select-none
    w="100%"
    z-2
  >
    <div v-show="epub.editable">
      {{ epub.save_path || '未命名.epub' }} <span v-show="changed.dirty">*</span> - epub {{ epub.version }}
    </div>
    <div flex="~">
      <q-btn
        v-if="epub.editable"
        flat
        dense
        size="sm"
        :label="problems.running ? '檢查中…' : `問題 ${problems.errors} / 警告 ${problems.warnings}${problems.stale ? '（已過期）' : ''}`"
        aria-label="顯示問題面板"
        @click="problems.visible = !problems.visible"
      />
      <div
        v-show="epub.is_saving"
        flex="~ items-center justify-between"
      >
        <div
          middle
        >
          儲存中
        </div>
        <div
          h="15"
          w="15"
          m="l-5"
          class="i-line-md:loading-twotone-loop"
        />
      </div>
    </div>
  </div>
</template>
