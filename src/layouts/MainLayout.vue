<script setup lang="ts">
import { getCurrentWindow } from '@tauri-apps/api/window'
import TitleBar from '@/components/TitleBar.vue'
import { useCompRef } from '@/composables/useComp'
import { contents_setting } from '@/composables/contents_setting'
import { cover_setting } from '@/composables/cover_setting'
import { DISPLAY } from '@/static'
import { useEPUB } from '@/stores/epub'
import { check_update } from '@/notif/update'
import { useOption } from '@/stores/option'
import { useTheme } from '@/stores/theme'
import { useProblems } from '@/stores/problems'
import { changed } from '@/invoke'
import { answerUnsaved, confirmUnsaved, unsavedVisible } from '@/composables/unsaved'

const titlebar = useCompRef(TitleBar)
const epub = useEPUB()
const option = useOption()
const theme = useTheme()
const problems = useProblems()
let unlistenClose: (()=> void) | undefined
onMounted(async() => {
    const window = getCurrentWindow()
    unlistenClose = await window.onCloseRequested(async event => {
        event.preventDefault()
        if (unsavedVisible.value) {
            answerUnsaved('cancel')

            return
        }
        if (epub.is_saving || epub.is_working) return
        if ((changed.dirty || epub.editable && !epub.save_path) && !await confirmUnsaved()) return
        await epub.close_epub()
        await window.destroy()
    })
})
onBeforeUnmount(() => unlistenClose?.())

onBeforeMount(() => {
    document.documentElement.classList.add('monaco-component')

    document.addEventListener('keydown', function(e: KeyboardEvent) {
        if (epub.editable && (e.key === 'F7' || e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm')) {
            e.preventDefault()
            if (e.key === 'F7') {
                problems.checkFull()
            }
            else {
                problems.visible = !problems.visible
            }
        }
        if (epub.display === DISPLAY.CODE) {
            if ((e.key === '-' || e.key === '_') && e.ctrlKey) {
                e.preventDefault()
                option.value.font_size = Math.max(option.value.font_size - 2, 14)
            }
            else if ((e.key === '+' || e.key === '=') && e.ctrlKey) {
                e.preventDefault()
                option.value.font_size = Math.min(option.value.font_size + 2, 40)
            }
        }
    })

    if (window.location.hostname !== 'tauri.localhost') {
        return
    }

    document.addEventListener('keydown', function(e: KeyboardEvent) {
        if (
            e.key === 'F5'
            || e.ctrlKey && e.key === 'r'
            || e.metaKey && e.key === 'r'
        ) {
            e.preventDefault()
        }
        else if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            titlebar.value.save_epub()
        }
    })

    document.addEventListener('contextmenu', e => {
        e.preventDefault()

        return false
    }, { capture: true })

    check_update(false)
})

function open() {
    titlebar.value.open_epub_file()
}

function save() {
    titlebar.value.save_epub()
}

function create(version: number) {
    titlebar.value.create_epub(version)
}

function set_meta() {
    titlebar.value.edit_metadata()
}

function toggle_preview() {
    titlebar.value.toggle_preview()
}

function insert_file() {
    titlebar.value.insert_file()
}

function insert_split_marker() {
    titlebar.value.insert_split_marker()
}

function split_at_marker() {
    titlebar.value.split_at_marker()
}

function split_at_cursor() {
    titlebar.value.split_at_cursor()
}

async function open_recent(path: string) {
    await titlebar.value.open_path(path)
}
</script>

<template>
  <q-layout>
    <SaveChangesDialog />
    <QuickOpen />
    <q-inner-loading
      :showing="epub.is_working"
      :dark="theme.dark"
      z-index="3000"
    >
      <q-spinner-hourglass
        size="50px"
        text="var-eb-fg"
      />
    </q-inner-loading>
    <q-page-container pst="abs t-37 r-0 l-0">
      <TitleBar
        ref="titlebar"
      />
      <ToolBar
        @open="open"
        @save="save"
        @create="create"
        @meta="set_meta"
        @cover="cover_setting = true"
        @contents="contents_setting = true"
        @preview="toggle_preview"
        @insert-file="insert_file"
        @insert-marker="insert_split_marker"
        @split-at-marker="split_at_marker"
        @split-at-cursor="split_at_cursor"
      />
      <router-view />
      
      <q-page
        v-show="!epub.editable"
        pst="rel"
        style="min-height: inherit;"
      >
        <Welcome
          @open="open"
          @create="create"
          @recent="open_recent"
        />
      </q-page>
      <StatusBar />
    </q-page-container>
  </q-layout>
</template>
