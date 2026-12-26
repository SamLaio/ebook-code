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
    label: value.split('-')
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' '),
}))

function set_number(field: 'font_size' | 'indent', value: number | string | null) {
    if (value === null || value === '') return
    const number = Number(value)
    if (!Number.isFinite(number)) return
    option.value[field] = field === 'indent' ? math_between(number, 2, 10) : math_between(number, 14, 40)
}
</script>

<template>
  <div class="q-gutter-y-sm">
    <q-checkbox
      v-model="option.value.wordWrap"
      :dark="theme.dark"
      label="自動斷行"
    />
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
    <q-input
      :model-value="option.value.indent"
      type="number"
      min="2"
      max="10"
      dense
      debounce="500"
      outlined
      label="縮排"
      :dark="theme.dark"
      @update:model-value="value => set_number('indent', value)"
    />
    <q-input
      :model-value="option.value.font_size"
      type="number"
      min="14"
      max="40"
      dense
      debounce="500"
      outlined
      label="字型大小"
      :dark="theme.dark"
      @update:model-value="value => set_number('font_size', value)"
    />
  </div>
</template>
