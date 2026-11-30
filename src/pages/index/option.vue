<script setup lang="ts">
import { math_between } from '@taiyuuki/utils'
import { useTheme } from '@/stores/theme'
import { useOption } from '@/stores/option'
import { themes } from '@/editor/themes'
import { NOT_SUPPORTED_THEMES } from '@/static'

const theme = useTheme()
const option = useOption()
const theme_options = themes.filter(value => !NOT_SUPPORTED_THEMES.includes(value)).map(value => ({
    value,
    label: value.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' '),
}))

const indent_error = computed(() => {
    return option.value.indent < 2 || option.value.indent > 10
})

const font_size_error = computed(() => {
    return option.value.font_size < 14 || option.value.font_size > 40
})

const has_error = computed(() => {
    return indent_error.value || font_size_error.value
})

function reset() {
    option.$reset()
    option.save()
}

option.$subscribe(() => {
    !has_error.value && option.save()
})
</script>

<template>
  <TitleBanner
    :dark="theme.dark"
    dense
  >
    <div
      m="x-5"
      text="20 bold"
    >
      編輯器設定
    </div>
  </TitleBanner>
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
    style="height: calc(100% - 115px);padding: 10px;"
  >
    <div m="b-10">
      <q-select
        :model-value="theme.shiki"
        :options="theme_options"
        emit-value
        map-options
        square
        outlined
        dense
        label="主題"
        popup-content-class="bg-var-eb-bg text-var-eb-fg"
        :dark="theme.dark"
        @update:model-value="theme.set_theme"
      />
    </div>
    <div m="b-10">
      <q-input
        :model-value="option.value.indent"
        type="number"
        :error="indent_error"
        bottom-slots
        hide-bottom-space
        dense
        debounce="500"
        tabindex="100"
        outlined
        label="縮排"
        :dark="theme.dark"
        @update:model-value="(v) => { option.value.indent = math_between(Number(v), 2, 10) }"
      >
        <template #error>
          <div v-if="indent_error">
            縮排值建議在2~10之間
          </div>
        </template>
      </q-input>
    </div>
    <div m="b-10">
      <q-input
        :model-value="option.value.font_size"
        type="number"
        :error="font_size_error"
        bottom-slots
        hide-bottom-space
        dense
        debounce="500"
        tabindex="100"
        outlined
        label="字型大小"
        :dark="theme.dark"
        @update:model-value="(v) => { option.value.font_size = math_between(Number(v), 14, 40) }"
      >
        <template #error>
          <div v-if="font_size_error">
            字型大小建議在14~40之間
          </div>
        </template>
      </q-input>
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
