<script setup lang="ts">
import { useTheme } from '@/stores/theme'
import { useOption } from '@/stores/option'
import EditorAppearance from '@/components/EditorAppearance.vue'

const theme = useTheme()
const option = useOption()
function reset() {
    option.$reset()
    option.save()
}

option.$subscribe(() => {
    option.save()
})
</script>

<template>
  <div
    class="q-gutter-sm"
    flex="~ justify-end"
    p="10"
  >
    <q-btn
      label="還原預設設定"
      @click="reset"
    />
  </div>
  <q-scroll-area
    visible
    style="height: calc(100% - 55px);padding: 10px;"
  >
    <EditorAppearance class="q-mb-sm" />
    <div m="b-10">
      <q-checkbox
        v-model="option.value.auto_completion"
        :dark="theme.dark"
        label="輸入時自動提示 XHTML／CSS"
      />
    </div>
    <div m="b-10">
      <q-select
        v-model="option.value.completion_shortcut"
        :options="['Ctrl+Space', 'Alt+/', 'Ctrl+Shift+Space']"
        label="手動提示快捷鍵"
        hint="與中文輸入法衝突時，可改用 Alt+/；Tab／Enter 套用，Esc 關閉。"
        dense
        outlined
        :dark="theme.dark"
        popup-content-class="bg-var-eb-bg text-var-eb-fg"
      />
    </div>
    <div m="b-10">
      <q-checkbox
        v-model="option.value.line_numbers"
        :dark="theme.dark"
        label="顯示行號"
      />
    </div>
    <div m="b-10">
      <q-checkbox
        v-model="option.value.minimap"
        :dark="theme.dark"
        label="程式碼縮圖"
      />
    </div>
    <div m="b-10">
      <q-checkbox
        v-model="option.value.cursor_animation"
        :dark="theme.dark"
        label="游標移動動畫"
      />
    </div>
    <div m="b-10">
      <q-checkbox
        v-model="option.value.wordWrap"
        :dark="theme.dark"
        label="自動換行"
      />
    </div>
    <div m="b-10">
      <q-checkbox
        v-model="option.value.smooth_scrolling"
        :dark="theme.dark"
        label="捲軸平滑捲動"
      />
    </div>
  </q-scroll-area>
</template>
