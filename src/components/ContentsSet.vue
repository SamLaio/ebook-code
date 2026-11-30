<script setup lang="ts">
import { arr_remove, clone_deep } from '@taiyuuki/utils'
import { useCloned } from '@vueuse/core'
import type { ContentsNode, FileNode } from './types'
import { useEPUB } from '@/stores/epub'
import { activity_contents } from '@/composables/useActivity'
import { contents_setting } from '@/composables/contents_setting'
import { useTheme } from '@/stores/theme'
import { TREE } from '@/static'
import { notif_warning } from '@/notif'
import { vScrollview } from '@/directives/v-scrollview'
import { vMove } from '@/directives/v-move'
import { invoke_gen_contents } from '@/invoke'
import { flattenContents, moveContents, selectContents, selectedBranches } from '@/utils/contents-edit'

const epub = useEPUB()
const theme = useTheme()
const { cloned: dirty_contents, sync } = useCloned(epub.contents_tree, { clone: clone_deep })
const contents_edit = ref(false)
let editting_node: ContentsNode | null = null
let selected_dirty_node: ContentsNode | null = null
const confirm_type = ref<'after' | 'before' | null>(null)
const filter_target = ref('')
let replacement: Record<string, [string, string][]> | null = null

const selected_nodes = computed(() => flattenContents(dirty_contents.value).filter(node => node.selected))
let selection_anchor: ContentsNode | null = null
const selected_index = ref(-1)

function clear_selection() {
    flattenContents(dirty_contents.value).forEach(node => { node.selected = false })
    selected_dirty_node = null
    selection_anchor = null
}

function select_all() {
    flattenContents(dirty_contents.value).forEach(node => { node.selected = true })
    selected_dirty_node = selected_nodes.value[0] ?? null
    selection_anchor = selected_dirty_node
}

function select_only(node: ContentsNode) {
    selection_anchor = selectContents(dirty_contents.value, node, null, {})
    selected_dirty_node = node
}

function select_contents(node: ContentsNode, event?: KeyboardEvent | MouseEvent) {
    if (!event && node.selected) {
        selected_dirty_node = node
        return
    }
    selection_anchor = selectContents(dirty_contents.value, node, selection_anchor, {
        toggle: event?.ctrlKey || event?.metaKey,
        range: event?.shiftKey,
    })
    selected_dirty_node = node.selected ? node : selected_nodes.value.at(-1) ?? null
}

function toggle_contents(node: ContentsNode) {
    selection_anchor = selectContents(dirty_contents.value, node, selection_anchor, { toggle: true })
    selected_dirty_node = node.selected ? node : selected_nodes.value.at(-1) ?? null
}

function contents_move(direction: 'down' | 'left' | 'right' | 'up', node?: ContentsNode) {
    if (node && !node.selected) select_only(node)
    moveContents(dirty_contents.value, direction)
}
const contents_up = (node: ContentsNode) => contents_move('up', node)
const contents_down = (node: ContentsNode) => contents_move('down', node)
const contents_left = (node: ContentsNode) => contents_move('left', node)
const contents_right = (node: ContentsNode) => contents_move('right', node)

function contents_remove(node?: ContentsNode) {
    if (node && !node.selected) select_only(node)
    for (const selected of selectedBranches(dirty_contents.value)) {
        const siblings = selected.parent?.children ?? dirty_contents.value
        arr_remove(siblings, selected)
        if (selected.parent && !siblings.length) selected.parent.children = undefined
    }
    clear_selection()
}

function on_hide() {
    clear_selection()
    replacement = null
}

function on_show() {
    if (activity_contents.selected_node) {
        activity_contents.selected_node.selected = false
        activity_contents.selected_node = null
    }
    epub.load_contents_link()
    sync()
    clear_selection()
    replacement = null
}

async function save_contents() {
    clear_selection()
    if (replacement && Object.keys(replacement).length > 0) {
        await invoke_gen_contents(epub.dir, replacement).finally(() => {
            replacement = null
        })
        await epub.load_contents_link()
    }
    epub.contents_tree.length = 0
    epub.contents_tree.push(...toRaw(dirty_contents.value))
    try {
        await epub.save_contents()
        contents_setting.value = false
    }
    catch (reason) { notif_warning(`目錄儲存失敗：${String(reason)}`) }
}

const input_value = reactive({
    name: '',
    value: '',
})

function init_edit() {
    input_value.name = ''
    input_value.value = ''
    selected_index.value = -1
    editting_node = null
    filter_target.value = ''
}

function edit_node(node?: ContentsNode) {
    if (node) {
        select_only(node)
        selected_index.value = epub.nodes[TREE.HTML].children!.findIndex(n => n.id === node.id)
        input_value.name = node.title
        input_value.value = node.id
        contents_edit.value = true
        editting_node = node
    }
}

function select_node(node: FileNode, i: number) {
    selected_index.value = i
    input_value.value = node.id
}

function save_node() {
    if (input_value.name.trim() === '') {
        notif_warning('請輸入標題')

        return
    }
    if (input_value.value.trim() === '') {
        notif_warning('請選擇連結目標')

        return
    }

    if (selected_dirty_node) {
        if (confirm_type.value) {
            const tree = selected_dirty_node.parent?.children ?? dirty_contents.value
            const index = tree.indexOf(selected_dirty_node)

            if (index >= 0) {
                const new_node: ContentsNode = {
                    id: input_value.value,
                    title: input_value.name,
                    selected: true,
                    parent: selected_dirty_node.parent,
                }
                selected_dirty_node.selected = false
                
                switch (confirm_type.value) {
                    case 'before':
                        tree.splice(index, 0, new_node)
                        selected_dirty_node = tree[index]
                        break
                    case 'after':
                        tree.splice(index + 1, 0, new_node)
                        selected_dirty_node = tree[index + 1]
                        break
                    default:
                        break
                }
                confirm_type.value = null
            }
        }
        else if (editting_node) {
            selected_dirty_node.title = input_value.name
            editting_node.id = input_value.value
        }
    }
    else {
        const new_node: ContentsNode = {
            id: input_value.value,
            title: input_value.name,
            selected: true,
        }
        switch (confirm_type.value) {
            case 'before':
                dirty_contents.value.unshift(new_node)
                selected_dirty_node = dirty_contents.value[0]
                break
            case 'after':
                dirty_contents.value.push(new_node)
                selected_dirty_node = dirty_contents.value[dirty_contents.value.length - 1]
                break
            default:
                break
        }
    }
    contents_edit.value = false
}

function insert_before(node?: ContentsNode) {
    if (node) {
        select_only(node)
    }
    input_value.name = ''
    input_value.value = ''
    confirm_type.value = 'before'
    contents_edit.value = true
}

function insert_after(node?: ContentsNode) {
    if (node) {
        select_only(node)
    }
    input_value.name = ''
    input_value.value = ''
    confirm_type.value = 'after'
    contents_edit.value = true
}

async function gen_contents() {
    const headers = await epub.get_contents_header()
    dirty_contents.value = headers.nodes
    clear_selection()
    replacement = headers.replacement
}
</script>

<template>
  <q-dialog
    v-model="contents_setting"
    no-shake
    no-backdrop-dismiss
    @hide="on_hide"
    @show="on_show"
  >
    <div
      bg="var-eb-bg"
      text="var-eb-fg" 
      select-none
      style="box-shadow:0 0 2px var(--vscode-foreground);"
      w="80vw"
    >
      <q-bar v-move>
        <div>目錄編輯</div>
        <q-space />

        <q-btn
          v-close-popup
          dense
          flat
          icon="close"
        />
      </q-bar>
      <div class="contents-selection-info">
        已選取 {{ selected_nodes.length }} 項 · 可用核取方塊、Ctrl 或 Shift 複選
        <q-btn flat dense label="全選" @click="select_all" />
        <q-btn flat dense label="取消選取" @click="clear_selection" />
      </div>
      <q-scroll-area
        visible
        h="50vh"
      >
        <ContentsTree
          :contents="dirty_contents"
          :edit="true"
          @select="select_contents"
          @toggle="toggle_contents"
          @edit="edit_node"
          @remove="contents_remove"
          @up="contents_up"
          @down="contents_down"
          @left="contents_left"
          @right="contents_right"
          @add_up="insert_before"
          @add_down="insert_after"
          @contextmenu="select_contents"
        />
      </q-scroll-area>
      <div class="contents-actions">
        <div class="contents-action-group">
          <q-btn label="上移" icon="arrow_upward" :disable="!selected_nodes.length" @click="contents_move('up')" />
          <q-btn label="下移" icon="arrow_downward" :disable="!selected_nodes.length" @click="contents_move('down')" />
          <q-btn label="進一層" icon="format_indent_increase" :disable="!selected_nodes.length" @click="contents_move('right')" />
          <q-btn label="退一層" icon="format_indent_decrease" :disable="!selected_nodes.length" @click="contents_move('left')" />
        </div>
        <div class="contents-action-group">
          <q-btn label="編輯選取項目" :disable="selected_nodes.length !== 1" @click="edit_node(selected_dirty_node!)" />
          <q-btn label="刪除選取項目" :disable="!selected_nodes.length" @click="contents_remove()" />
          <q-btn label="上方新增" :disable="selected_nodes.length > 1" @click="insert_before()" />
          <q-btn label="下方新增" :disable="selected_nodes.length > 1" @click="insert_after()" />
        </div>
        <div class="contents-action-group contents-confirm">
          <q-btn label="產生目錄" @click="gen_contents" />
          <q-space />
          <q-btn label="確定" @click="save_contents" />
          <q-btn label="取消" @click="contents_setting = false" />
        </div>
      </div>
    </div>
  </q-dialog>
  <q-dialog
    v-model="contents_edit"
    no-shake
    @hide="init_edit"
  >
    <div
      bg="var-eb-bg"
      text="var-eb-fg"
      p="10"
      select-none
      style="box-shadow:0 0 2px var(--vscode-foreground);"
      w="80vw"
    >
      <q-bar
        v-move
        m="-10 b-10"
      >
        <div>選擇目標</div>
      </q-bar>
      <q-input
        v-model="input_value.name"
        dense
        outlined
        label="標題"
        :dark="theme.dark"
        m="t-10"
      />
      <q-field
        outlined
        dense
        label="目標"
        stack-label
        :dark="theme.dark"
        m="t-10"
        readonly
      >
        <div
          tabindex="0"
          m="t-10"
        >
          {{ input_value.value }}
        </div>
      </q-field>
      <q-input
        v-model="filter_target"
        dense
        outlined
        label="篩選"
        class="m-t-10"
        :dark="theme.dark"
      />
      <q-scroll-area
        visible
        m="t-10"
        h="35vh"
        style="box-shadow: 0 0 2px var(--vscode-foreground);"
      >
        <template
          v-for="(node, i) in epub.contents_links"
          :key="node.id"
        >
          <div
            v-show="filter_target === '' || node.id.includes(filter_target)"
            v-scrollview="i === selected_index"
            flex="~"
            items-center
            p="y-10"
            :class="{ 'list-selection': true, 'selected': i === selected_index }"
            @click="select_node(node, i)"
          >
            {{ node.id }}
          </div>
        </template>
      </q-scroll-area>
      <div
        pst="rel"
        h="120"
        p="10"
      >
        <q-btn
          pst="abs r-80 b-10"
          label="確定"
          @click="save_node"
        />
        <q-btn
          pst="abs r-10 b-10"
          label="取消"
          @click="contents_edit = false"
        />
      </div>
    </div>
  </q-dialog>
</template>

<style scoped>
.contents-selection-info { padding: 8px 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.contents-actions { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.contents-action-group { display: flex; flex-wrap: wrap; gap: 10px; }
.contents-confirm { margin-top: 4px; }
</style>
