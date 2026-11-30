<script setup lang="ts">
import { answerUnsaved, unsavedVisible } from '@/composables/unsaved'
import { unsavedKey } from '@/utils/unsaved'

function keydown(event: KeyboardEvent) {
    if (!unsavedVisible.value) return
    const choice = unsavedKey(event.key, event.ctrlKey || event.altKey || event.metaKey, event.repeat)
    if (choice) { event.preventDefault(); event.stopImmediatePropagation(); answerUnsaved(choice) }
}
onMounted(() => document.addEventListener('keydown', keydown, true))
onBeforeUnmount(() => document.removeEventListener('keydown', keydown, true))
</script>
<template>
  <q-dialog
    :model-value="unsavedVisible"
    persistent
  >
    <q-card style="min-width: 380px; background: var(--eb-bg); color: var(--eb-fg)">
      <q-card-section>
        <h2 style="font-size: 20px; margin: 0 0 12px">
          是否儲存目前的變更？
        </h2><p>儲存後再繼續，或選擇不儲存。取消會回到目前的編輯畫面。</p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn
          label="儲存（Y）"
          autofocus
          @click="answerUnsaved('save')"
        /><q-btn
          label="不儲存（N）"
          @click="answerUnsaved('discard')"
        /><q-btn
          flat
          label="取消"
          @click="answerUnsaved('cancel')"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
