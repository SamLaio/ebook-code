<script setup lang="ts">
import { useArchive } from '@/stores/archive'

const archive = useArchive()
</script>

<template>
  <q-dialog v-model="archive.visible" :persistent="archive.busy">
    <q-card class="archive-dialog">
      <q-card-section>
        <h2>自動歸檔 EPUB 資源</h2>
        <p>依資源類型整理至 OPF 所在目錄下的 Text、Styles、Images、Fonts、Audio、Video 與 Overlays。</p>
        <p>資料夾名稱是本工具的慣例，EPUB 規格並未強制。套用時同步更新相對連結，保留 ID、錨點、正文與閱讀順序。</p>
        <p>先備份再建立新的工作副本，原 EPUB 需另按儲存才會更新。</p>
        <p v-if="archive.error" role="alert">{{ archive.error }}</p>
        <p v-if="archive.stale && archive.plan" role="status">內容已變更，請重新預覽。</p>
        <p v-if="archive.busy" role="status">正在處理…</p>
        <p v-else-if="archive.plan && !archive.plan.moves.length">資源已整理完成，沒有需要搬移的檔案。</p>
        <div v-if="archive.plan?.moves.length" class="archive-moves">
          <table>
            <thead><tr><th>原路徑</th><th>歸檔後路徑</th></tr></thead>
            <tbody><tr v-for="move in archive.plan.moves" :key="move.from"><td>{{ move.from }}</td><td>{{ move.to }}</td></tr></tbody>
          </table>
        </div>
        <p v-if="archive.backup">還原會取代目前工作內容，包含整理後的未儲存修改。</p>
        <p v-if="archive.backup" class="archive-backup">整理前備份：{{ archive.backup }}</p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="取消" :disable="archive.busy" @click="archive.visible = false" />
        <q-btn flat label="重新預覽" :disable="archive.busy" @click="archive.preview" />
        <q-btn flat label="還原整理前內容" :disable="!archive.backup || archive.busy" @click="archive.restore" />
        <q-btn label="套用歸檔" :disable="archive.busy || archive.stale || !archive.plan?.moves.length" @click="archive.apply" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.archive-dialog { width: 900px; max-width: 90vw; background: var(--eb-bg); color: var(--eb-fg); }
h2 { font-size: 20px; line-height: 1.5; margin: 0 0 12px; }
.archive-moves { max-height: 45vh; overflow: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; }
td, th { padding: 8px; border-bottom: 1px solid #8885; overflow-wrap: anywhere; }
.archive-backup { overflow-wrap: anywhere; }
</style>
