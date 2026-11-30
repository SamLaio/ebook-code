<script setup lang="ts">
import type { ContentsNode } from './types'

const props = defineProps<{ contents: Record<number, ContentsNode>, edit: boolean }>()
const emit = defineEmits<{
    (e: 'select', node: ContentsNode, event: KeyboardEvent | MouseEvent): void
    (e: 'toggle', node: ContentsNode): void
    (e: 'open', node: ContentsNode): void
    (e: 'edit', node: ContentsNode): void
    (e: 'remove', node: ContentsNode): void
    (e: 'up', node: ContentsNode): void
    (e: 'down', node: ContentsNode): void
    (e: 'right', node: ContentsNode): void
    (e: 'left', node: ContentsNode): void
    (e: 'add_up', node: ContentsNode): void
    (e: 'add_down', node: ContentsNode): void
    (e: 'contextmenu', node: ContentsNode): void
}>()

function open(e: KeyboardEvent | MouseEvent, node: ContentsNode) {
    e.stopPropagation()
    if (props.edit) emit('select', node, e)
    else emit('open', node)
}

function emit_select(node: ContentsNode, event: KeyboardEvent | MouseEvent) {
    emit('select', node, event)
}

function emit_open(node: ContentsNode) {
    emit('open', node)
}

function emit_edit(node: ContentsNode) {
    emit('edit', node)
}

function emit_remove(node: ContentsNode) {
    emit('remove', node)
}

function emit_up(node: ContentsNode) {
    emit('up', node)
}

function emit_down(node: ContentsNode) {
    emit('down', node)
}

function emit_right(node: ContentsNode) {
    emit('right', node)
}

function emit_left(node: ContentsNode) {
    emit('left', node)
}

function emit_add_up(node: ContentsNode) {
    emit('add_up', node)
}

function emit_add_down(node: ContentsNode) {
    emit('add_down', node)
}

function emit_contextmenu(node: ContentsNode) {
    emit('contextmenu', node)
}

function expand(node: ContentsNode) {
    if (node.children) {
        node.expanded = !node.expanded
    }
}
</script>

<template>
  <div
    v-for="(node, index) in contents"
    :key="index"
    select-none
  >
    <q-menu 
      v-if="edit"
      context-menu
      bg="var-eb-bg"
      text="var-eb-fg"
      w="fit"
      @show="emit_contextmenu(node)"
    >
      <q-list>
        <q-item
          v-close-popup
          clickable
          @click="emit_edit(node)"
        >
          <q-item-section>
            編輯
          </q-item-section>
        </q-item>
        <q-item
          v-close-popup
          clickable
          @click="emit_remove(node)"
        >
          <q-item-section>
            刪除
          </q-item-section>
        </q-item>
        <q-separator class="sprt" />
        <q-item
          v-close-popup
          clickable
          @click="emit_up(node)"
        >
          <q-item-section>
            上移
          </q-item-section>
        </q-item>
        <q-item
          v-close-popup
          clickable
          @click="emit_down(node)"
        >
          <q-item-section>
            下移
          </q-item-section>
        </q-item>
        <q-item
          v-close-popup
          clickable
          @click="emit_right(node)"
        >
          <q-item-section>
            進一層
          </q-item-section>
        </q-item>
        <q-item
          v-close-popup
          clickable
          @click="emit_left(node)"
        >
          <q-item-section>
            退一層
          </q-item-section>
        </q-item>
        <q-separator class="sprt" />
        <q-item
          v-close-popup
          clickable
          @click="emit_add_up(node)"
        >
          <q-item-section>
            上方新增
          </q-item-section>
        </q-item>
        <q-item
          v-close-popup
          clickable
          @click="emit_add_down(node)"
        >
          <q-item-section>
            下方新增
          </q-item-section>
        </q-item>
      </q-list>
    </q-menu>
    <div 
      flex="~ justify-start items-center"
      @click="expand(node)"
    >
      <input v-if="edit" type="checkbox" :checked="!!node.selected" :aria-label="`選取 ${node.title}`" class="contents-checkbox" @click.stop="emit('toggle', node)">
      <div
        v-if="node.children?.length"
        :class="node.expanded ? 'i-ic:outline-keyboard-arrow-down' : 'i-ic:outline-keyboard-arrow-right'"
        middle
        w="20"
        h="20"
        pointer
      />
      <div
        v-else
        w="20"
        h="20"
      />
      <div 
        pointer
        m="l-5"
        flex="1"
        :class="{ 'list-selection': true, 'selected': node.selected }"
        role="button"
        tabindex="0"
        @click="open($event, node)"
        @keydown.enter="open($event, node)"
        @keydown.space.prevent="open($event, node)"
      >
        {{ node.title }}
      </div>
    </div>
    <template
      v-if="node.children"
    >
      <div
        v-show="node.expanded"
        border="l-solid var-eb-fg l-1"
        m="l-9"
      >
        <ContentsTree
          :contents="node.children"
          :edit="edit"
          @select="emit_select"
          @toggle="emit('toggle', $event)"
          @open="emit_open"
          @edit="emit_edit"
          @remove="emit_remove"
          @up="emit_up"
          @down="emit_down"
          @right="emit_right"
          @left="emit_left"
          @add_up="emit_add_up"
          @add_down="emit_add_down"
          @contextmenu="emit_contextmenu"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.contents-checkbox { margin: 4px 8px; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--vscode-focusBorder, #80bfff); cursor: pointer; }
</style>
