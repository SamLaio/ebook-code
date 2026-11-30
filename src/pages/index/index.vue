<script setup lang="ts">
import { useEPUB } from '@/stores/epub'

const epub = useEPUB()
</script>

<template>
  <q-scroll-area
    visible
    style="height: 100%;padding-bottom: 12px;"
  > 
    <FileTree
      :files="epub.nodes"
      :level="1"
    />
  </q-scroll-area>
</template>
