<script setup lang="ts">
import { usePreview } from '@/stores/preview'
import { useEPUB } from '@/stores/epub'
import { useTheme } from '@/stores/theme'

defineEmits<{
    (e: 'display', display: boolean): void
}>()
const $iframe = ref<HTMLIFrameElement>()
const preview = usePreview()
const epub = useEPUB()
const theme = useTheme()

const url = computed(() => {

    return `http://127.0.0.1:${preview.port}/static/${epub.dir}/${preview.id}`
})

watch(() => preview.need_reload, () => {
    if ($iframe.value && preview.need_reload) {
        $iframe.value.src = url.value
        preview.need_reload = false
    }
})

function close_preview() {
    preview.close()
}
</script>

<template>
  <TitleBanner
    :dark="theme.dark"
    style="height: 32px; min-height: 32px;"
    dense
  >
    <div
      m="x-5"
      flex="~ justify-between items-center"
    >
      <div class="preview-title">
        預覽
      </div>
      <div
        class="i-ic:baseline-close"
        h="20"
        w="20"
        pointer
        title="關閉預覽"
        op="60 hover:100"
        @click="close_preview"
      />
    </div>
  </TitleBanner>
  <iframe
    ref="$iframe"
    sandbox="allow-same-origin"
    style="height: calc(100% - 32px); width: 100%; background-color: #fff;"
    :src="url"
  />
</template>

<style scoped>
.preview-title { font-size: 14px; font-weight: 500; }
</style>
