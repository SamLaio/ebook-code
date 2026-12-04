<script setup lang="ts">
import { Window } from '@tauri-apps/api/window'
import { message, open, save } from '@tauri-apps/plugin-dialog'
import { TauriEvent, listen } from '@tauri-apps/api/event'
import { getVersion } from '@tauri-apps/api/app'
import { str_random } from '@taiyuuki/utils'
import EditorAppearance from '@/components/EditorAppearance.vue'
import { changed, invoke_create_epub, invoke_get_text, invoke_save_epub, invoke_search, invoke_write_text } from '@/invoke'
import { useEPUB } from '@/stores/epub'
import { DISPLAY, TREE } from '@/static'
import { cover_setting } from '@/composables/cover_setting'
import { notif_negative, notif_positive } from '@/notif'
import { useActivity } from '@/composables/useActivity'
import { dirty_meta } from '@/composables/dirty_meta'
import { contents_setting } from '@/composables/contents_setting'
import { usePreview } from '@/stores/preview'
import { check_update } from '@/notif/update'
import { get_editor, insert_text, redo, undo } from '@/editor'
import { check_xml, domToXml, split_DOM } from '@/utils/xml'
import { fmt_html } from '@/utils/format'
import { dirname, extname, filename } from '@/utils/path'
import { useRecent } from '@/stores/recent'
import { pending_writes } from '@/editor/pending-writes'
import { useProblems } from '@/stores/problems'
import { useArchive } from '@/stores/archive'
import { createEpubDropHandler, createEpubOpener } from '@/utils/open-epub'
import { listenEpubDrop } from '@/utils/native-drop'
import { confirmUnsaved, registerBookSaver } from '@/composables/unsaved'
import { resourceDialog, showResourceDialog } from '@/composables/resource-dialog'

const problems = useProblems()
const archive = useArchive()

const appWindow = new Window('main')
const is_maximized = ref(false)

function close_window() {
    appWindow.close()
}

async function toggle_maximize() {
    await appWindow.toggleMaximize()
}

async function get_maximized() {
    is_maximized.value = await appWindow.isMaximized()
}

listen(TauriEvent.WINDOW_RESIZED, get_maximized)

onMounted(get_maximized)

const epub = useEPUB()
const activity_nodes = useActivity()
const router = useRouter()
const preview = usePreview()
const recent = useRecent()
const drop_hover = ref(false)
const open_path = createEpubOpener({
    isDirty: () => changed.dirty || epub.editable && !epub.save_path,
    isBusy: () => epub.is_working || epub.is_saving || archive.busy,
    confirm: confirmUnsaved,
    open: path => epub.open_epub(path),
    opened: () => { changed.dirty = false; router.replace({ path: '/' }) },
    busy: () => notif_negative('目前檔案尚未處理完畢，請稍後再試。'),
})

let unlisten_drop: (()=> void) | undefined
let disposed = false
const handle_drop = createEpubDropHandler({
    hover: value => { drop_hover.value = value },
    open: open_path,
    multiple: () => notif_negative('請一次拖入一個 EPUB 檔案。'),
})
onMounted(async() => {
    try {
        const unlisten = await listenEpubDrop(listen, payload => {
            handle_drop(payload).catch(() => notif_negative('開啟 EPUB 失敗，請重試。'))
        })
        if (disposed) unlisten()
        else unlisten_drop = unlisten
    }
    catch (_) { notif_negative('無法啟用拖曳開檔，仍可使用檔案選單開啟。') }
})
onBeforeUnmount(() => { disposed = true; unlisten_drop?.() })

// 文件
async function open_epub_file() {
    if (epub.is_working || epub.is_saving) {
        notif_negative('目前檔案尚未處理完畢，請稍後再試。')

        return
    }

    const file = await open({
        filters: [
            {
                name: '開啟 EPUB 檔案',
                extensions: ['epub'],
            },
        ],
    })
    const path = file?.path
    if (path) {
        await open_path(path)
    }
}

async function create_epub(version: number) {
    if ((changed.dirty || epub.editable && !epub.save_path) && !await confirmUnsaved()) return
    const payload = await invoke_create_epub(version)
    router.replace({ path: '/' })
    if (epub.dir !== '') {
        await epub.close_epub()
    }
    epub.parse(payload)
}

registerBookSaver(save_epub)
async function save_epub(): Promise<boolean> {
    if (epub.dir === '') {
        return false
    }
    if (epub.save_path === '') {
        return save_epub_to()
    }
    else if (epub.is_working || epub.is_saving) {
        notif_negative('目前檔案尚未處理完畢，請稍後再試。')
  
        return false
    }
    else {
        return save_to_path(epub.save_path)
    }
}

async function save_epub_to(): Promise<boolean> {
    if (epub.dir === '') {
        return false
    }
    if (epub.is_working || epub.is_saving) {
        notif_negative('目前檔案尚未處理完畢，請稍後再試。')

        return false
    }
    const path = await save({
        filters: [
            {
                name: '儲存 EPUB 檔案',
                extensions: ['epub'],
                
            },
        ],
        defaultPath: epub.save_path || '未命名.epub',
    })

    if (path) {
        return save_to_path(path)
    }

    return false
}

async function save_to_path(path: string): Promise<boolean> {
    epub.is_saving = true
    try {
        await pending_writes.flush()
        if (epub.meta_is_dirty) {
            Object.assign(epub.metadata, dirty_meta.value)
            await epub.save_meta()
            epub.meta_is_dirty = false
        }
        if (epub.opf_is_dirty) {
            await epub.save_opf()
        }
        await invoke_save_epub(epub.dir, path)
        epub.save_path = path
        recent.add(path)
        notif_positive('檔案已儲存')

        return !changed.dirty
    }
    catch (error) {
        changed.dirty = true
        notif_negative(`儲存失敗：${String(error)}`)

        return false
    }
    finally {
        epub.is_saving = false
    }
}
async function close_epub() {
    if ((changed.dirty || epub.editable && !epub.save_path) && !await confirmUnsaved()) return
    epub.clean_tree()
    await epub.close_epub()
    router.replace({ path: '/' })
}

// 书籍
function edit_metadata() {
    let node = epub.tabs.find(n => n.id === 'metadata')
    if (!node) {
        node = reactive({
            id: 'metadata',
            name: '中繼資料編輯',
            icon: 'i-vscode-icons:file-type-maya',
            type: 'metadata',
        })
        epub.tabs.push(node)
    }
    activity_nodes.on(node)
    epub.metadata.length = 0
    epub.parse_metadata()
    epub.display = DISPLAY.METADATA
}

// 视图
function toggle_preview() {
    preview.toggle()
}

// 帮助
function about() {
    getVersion().then(version => {
        message(`Ebook Code v${version.replace('+', '.')}\n原作：Taiyuuki\n本專案：https://github.com/SamLaio/ebook-code\n原始專案：https://github.com/taiyuuki/eb-code\nUltralight (c) 2026 Ultralight, Inc. All rights reserved.\nUltralight is a trademark of Ultralight, Inc.\n第三方授權：EXE 旁 EbookCodeData/Ultralight 的 licenses 目錄。`, { title: '關於' })
    })
}

const show_insert_file = computed({ get: () => resourceDialog.visible, set: value => { resourceDialog.visible = value } })

// 插入
function insert_file() {
    showResourceDialog()
}

function insert_split_marker() {
    if (epub.display === DISPLAY.CODE && activity_nodes.opened_node?.type === 'html') {
        const editor = get_editor()

        const code = editor.getValue()
        const pst = editor.getPosition()
        if (!pst) {
            return
        }
        const text_model = editor.getModel()
        
        const count = text_model?.getCharacterCountInRange({
            startLineNumber: 0,
            startColumn: 0,
            endLineNumber: pst.lineNumber,
            endColumn: pst.column,
        })
        if (count) {
            const split_marker = '<hr class="ebook-split-marker"/>'
            const text = `${code.substring(0, count)}${split_marker}${code.substring(count)}`

            const origin_dom = check_xml(text)
            if (!origin_dom) {
                notif_negative('不能在這裡插入標記！')

                return
            }
            insert_text(split_marker)
        }

    }
}

// 编辑
async function split_at_cursor() {
    if (epub.display === DISPLAY.CODE && activity_nodes.opened_node?.type === 'html') {
        const editor = get_editor()

        const code = editor.getValue()
        const pst = editor.getPosition()
        if (!pst) {
            return
        }
        const text_model = editor.getModel()
        
        const count = text_model?.getCharacterCountInRange({
            startLineNumber: 0,
            startColumn: 0,
            endLineNumber: pst.lineNumber,
            endColumn: pst.column,
        })
        if (count) {
            const rand_class = str_random(8)
            const split_marker = `<br class="${rand_class}"/>`
            const text = `${code.substring(0, count)}${split_marker}${code.substring(count)}`

            const origin_dom = check_xml(text)
            if (!origin_dom) {
                notif_negative('不能在這裡分割檔案！')

                return
            }

            // 在标记处将html拆分为两个html
            const iterator = document.createNodeIterator(origin_dom, NodeFilter.SHOW_ELEMENT)
            let node = iterator.nextNode() as HTMLElement
            let split_node: HTMLElement | null = null
            while (node) {
                if (node?.classList?.contains(rand_class)) {
                    split_node = node
                    break
                }
                node = iterator.nextNode() as HTMLElement
            }

            if (split_node) {

                const { before, after } = split_DOM(split_node)

                const i = epub.nodes[TREE.HTML].children?.findIndex(n => n.id === epub.current.id)
                if (i !== void 0) {
                    try {
                        origin_dom.body.replaceChildren()
                        while(before.firstChild) {
                            origin_dom.body.appendChild(before.firstChild)
                        }
                        await invoke_write_text(epub.dir, epub.current.id, fmt_html(domToXml(origin_dom)))
                        origin_dom.body.replaceChildren()
                        while(after.firstChild) {
                            origin_dom.body.appendChild(after.firstChild)
                        }
                        await epub.new_html(i, domToXml(origin_dom))
                    }
                    catch(_e) {
                        notif_negative('不能在這裡分割檔案！')
                    }
                }
            }
            else {
                notif_negative('不能在這裡分割檔案！')
            }
        }

    }
}

async function split_at_marker() {
    const find_mark = await invoke_search({
        dir: epub.dir,
        pattern: '<hr class="ebook-split-marker"/>',
    })
    const file_map = new Map<string, { index: number, code: string }>()

    for await (const node of epub.nodes[TREE.HTML].children!) {
        const mark = find_mark.find(m => m[0] === node.id)
        if (!mark) {
            continue
        }
        const id = mark[0]
        const index = epub.nodes[TREE.HTML].children!.findIndex(n => n.id === id)
        const [code] = await invoke_get_text(id, epub.dir)
        
        const origin_dom = check_xml(code)
        if (!origin_dom) {
            message(`${id}檔案格式錯誤！`, { title: '錯誤' })

            return
        }
        let nodes = document.createNodeIterator(origin_dom, NodeFilter.SHOW_ELEMENT)
        function find_split_node() {
            let node = nodes.nextNode() as HTMLElement
            while (node) {
                if (node?.tagName === 'hr' && node?.classList?.contains('ebook-split-marker')) {
                    return node
                }
                node = nodes.nextNode() as HTMLElement
            }

            return null
        }
        let split_node = find_split_node()
        let i = 1
        const temp_dom = origin_dom.cloneNode(true) as Document
        while (split_node) {
            const { before, after } = split_DOM(split_node)
            const before_id = `${`${dirname(id)}/${filename(id)}`}_${i.toString().padStart(4, '0')}.${extname(id)}`
            temp_dom.body.replaceChildren()
            while (before.firstChild) {
                temp_dom.body.appendChild(before.firstChild)
            }
            file_map.set(before_id, { index, code: fmt_html(domToXml(temp_dom)) })
            nodes = document.createNodeIterator(after)
            split_node = find_split_node()
            i++
            if (!split_node) {
                const after_id = `${`${dirname(id)}/${filename(id)}`}_${i.toString().padStart(4, '0')}.${extname(id)}`
                temp_dom.body.replaceChildren()
                while (after.firstChild) {
                    temp_dom.body.appendChild(after.firstChild)
                }
                file_map.set(after_id, { index, code: fmt_html(domToXml(temp_dom)) })
            }
        }
    }

    let j = 0
    for await (const [id, { index, code }] of file_map) {
        await epub.new_html(index + j, code, id, false)
        j++
    }

    for await (const mark of find_mark) {
        await epub.remove_file_by_id(mark[0])
    }
    await epub.save_opf()
}

defineExpose({
    open_path,
    open_epub_file,
    create_epub,
    save_epub,
    save_epub_to,
    close_epub,
    edit_metadata,
    toggle_preview,
    insert_file,
    insert_split_marker,
    split_at_cursor,
    split_at_marker,
})
</script>

<template>
  <div
    v-if="drop_hover"
    class="epub-drop-overlay"
    role="status"
  >
    放開以開啟 EPUB
  </div>
  <div
    data-tauri-drag-region
    class="titlebar"
  >
    <div
      h="36"
      p="8"
      m="x-5"
    >
      <img
        height="20px"
        src="icons/epub.svg"
        alt="epub.svg"
      >
    </div>
    <q-btn
      :ripple="false"
      label="檔案"
      unelevated
      square
      flat
    >
      <q-menu
        w="fit"
      >
        <q-list>
          <q-item
            v-close-popup
            clickable
            @click="open_epub_file"
          >
            <q-item-section>
              開啟
            </q-item-section>
          </q-item>
          <q-item clickable>
            <q-item-section>
              新增
            </q-item-section>
            <q-item-section side>
              <div
                class="i-ic:round-keyboard-arrow-right"
                h="20"
                w="20"
              />
            </q-item-section>
            <q-menu
              anchor="top end"
              self="top start"
            >
              <q-list>
                <q-item
                  v-close-popup
                  clickable
                  @click="create_epub(2)"
                >
                  <q-item-section>EPUB 2</q-item-section>
                </q-item>
                <q-item
                  v-close-popup
                  clickable
                  @click="create_epub(3)"
                >
                  <q-item-section>EPUB 3</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-item>
          <q-separator class="sprt" />
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="save_epub"
          >
            <q-item-section>
              儲存
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="save_epub_to"
          >
            <q-item-section>
              另存為
            </q-item-section>
          </q-item>
          <q-separator class="sprt" />
          <q-item
            v-close-popup
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="close_epub"
          >
            <q-item-section>
              關閉目前檔案
            </q-item-section>
          </q-item>
          <q-separator class="sprt" />
          <q-item
            v-close-popup
            clickable
            @click="close_window"
          >
            <q-item-section>
              退出
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <q-btn
      :ripple="false"
      label="編輯"
      unelevated
      square
      flat
    >
      <q-menu
        w="fit"
      >
        <q-list>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="undo"
          >
            <q-item-section>
              復原
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="redo"
          >
            <q-item-section>
              重做
            </q-item-section>
          </q-item>
          <q-separator class="sprt" />
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="split_at_cursor"
          >
            <q-item-section>
              在游標位置分割
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="split_at_marker"
          >
            <q-item-section>
              在標記位置分割
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <q-btn
      :ripple="false"
      label="插入"
      unelevated
      square
      flat
    >
      <q-menu
        w="fit"
      >
        <q-list>
          <q-item
            v-close-popup
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="insert_file"
          >
            <q-item-section>
              檔案
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="insert_split_marker"
          >
            <q-item-section>
              分割標記
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <q-btn
      :ripple="false"
      label="書籍"
      unelevated
      square
      flat
    >
      <q-menu
        w="fit"
      >
        <q-list>
          <q-item
            v-close-popup
            :disable="!epub.editable || problems.running"
            clickable
            @click="problems.checkFull"
          >
            <q-item-section>檢查書籍</q-item-section>
            <q-item-section side>
              F7
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup
            :disable="!epub.editable || archive.busy"
            clickable
            @click="archive.preview"
          >
            <q-item-section>自動歸檔資源…</q-item-section>
          </q-item>
          <q-item
            v-close-popup
            :disable="!archive.backup || archive.busy"
            clickable
            @click="archive.visible = true"
          >
            <q-item-section>變更前備份與還原…</q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="cover_setting = true"
          >
            <q-item-section>
              封面設定
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="edit_metadata"
          >
            <q-item-section>
              編輯中繼資料
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup="epub.editable"
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="contents_setting = true"
          >
            <q-item-section>
              編輯目錄
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <q-btn
      :ripple="false"
      label="檢視"
      unelevated
      square
      flat
    >
      <q-menu>
        <q-list>
          <q-item
            v-close-popup
            :disable="!epub.editable"
            clickable
            @click="problems.visible = !problems.visible"
          >
            <q-item-section>問題面板</q-item-section>
            <q-item-section side>
              Ctrl+Shift+M
            </q-item-section>
          </q-item>
          <q-item
            :disable="!epub.editable"
            :clickable="epub.editable"
            @click="toggle_preview"
          >
            <q-item-section>
              預覽
            </q-item-section>
            <q-item-section
              side
            >
              <div
                v-if="preview.display"
                class="i-ic:baseline-check-box"
                h="20"
                w="20"
              />
              <div
                v-else
                class="i-ic:baseline-check-box-outline-blank"
                h="20"
                w="20"
              />
            </q-item-section>
          </q-item>
          <q-separator />
          <EditorAppearance class="view-appearance q-pa-sm" />
        </q-list>
      </q-menu>
    </q-btn>
    <q-btn
      :ripple="false"
      label="說明"
      unelevated
      square
      flat
    >
      <q-menu>
        <q-list>
          <q-item
            v-close-popup
            clickable
            @click="check_update()"
          >
            <q-item-section>
              檢查更新
            </q-item-section>
          </q-item>
          <q-item
            v-close-popup
            clickable
            @click="about"
          >
            <q-item-section>
              關於
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <div class="titlebar-buttons">
      <div
        id="titlebar-minimize"
        w="36"
        h="36"
        m="r-15"
        class="titlebar-button i-mdi:window-minimize"
        @click="appWindow.minimize()"
      />
      <div
        v-if="is_maximized"
        id="titlebar-maximize"
        w="36"
        h="36"
        m="r-15"
        class="titlebar-button i-bx:windows"
        @click="toggle_maximize"
      />
      <div
        v-else
        id="titlebar-unmaximize"
        w="36"
        h="36"
        m="r-15"
        class="titlebar-button i-bx:window"
        @click="toggle_maximize"
      />
      <div
        id="titlebar-close"
        w="36"
        h="36"
        m="r-15"
        class="titlebar-button i-mdi:close-thick"
        @click="appWindow.close()"
      />
    </div>
    <q-dialog
      v-model="show_insert_file"
      no-shake
      no-backdrop-dismiss
    >
      <InsertFile @close="show_insert_file = false" />
    </q-dialog>
  </div>
</template>

<style scoped>
.view-appearance { width: 280px; max-width: calc(100vw - 24px); }
.epub-drop-overlay { position: fixed; inset: 40px 8px 35px; z-index: 2500; pointer-events: none; border: 3px dashed var(--vscode-focusBorder, #80bfff); background: #202432df; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 24px; }
</style>

<style scoped>
.titlebar {
    background: var(--vscode-button-background);
    user-select: none;
    display: flex;
    justify-content: content-between;
    align-items: middle;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    box-sizing: border-box;
    border-width: 0 0 1px 0;
    border-style: solid;
    border-color: var(--vscode-textSeparator-foreground);
  }
.titlebar-buttons {
  position:absolute;
  width: fit-content;
  right: 0;
  display: flex;
  justify-content: flex-end;
  align-items: middle;
}
.titlebar-button {
  background-color: var(--vscode-button-foreground);
  opacity: 0.65;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 30px;
  height: 30px;
  user-select: none;
  -webkit-user-select: none;
}
.titlebar-button:hover {
  opacity: 1;
}
.q-btn {
  background-color: transparent;
}
</style>
