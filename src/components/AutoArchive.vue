<script setup lang="ts">
import { useArchive } from '@/stores/archive'

const archive = useArchive()
</script>

<template>
  <q-dialog v-model="archive.visible" :persistent="archive.busy">
    <q-card class="archive-dialog">
      <q-card-section>
        <h2>{{ archive.mode === 'repair' ? '安全自動修復' : '自動歸檔 EPUB 資源' }}</h2>
        <template v-if="archive.mode === 'archive'">
          <p>依資源類型整理至 OPF 所在目錄下的 Text、Styles、Images、Fonts、Audio、Video 與 Overlays。</p>
          <p>資料夾名稱是本工具的慣例，EPUB 規格並未強制。套用時同步更新相對連結，保留 ID、錨點、正文與閱讀順序。</p>
          <p>歸檔不要求先通過書籍檢查；既有遺失資源、失效錨點與其他內容問題保留，不會自動修復或刪除。</p>
        </template>
        <p v-else>只修正可確認的路徑大小寫、EPUB 3 修改時間及唯一導覽文件標記。遺失檔案、不明錨點、重複 ID 與有歧義的問題保留手動處理。</p>
        <p>先備份再建立新的工作副本，原 EPUB 需另按儲存才會更新。</p>
        <p v-if="archive.error" role="alert">{{ archive.error }}</p>
        <p v-if="archive.stale && archive.plan" role="status">內容已變更，請重新預覽。</p>
        <p v-if="archive.busy" role="status">正在處理…</p>
        <p v-else-if="archive.plan && !archive.hasChanges">{{ archive.mode === 'repair' ? '目前沒有可安全自動修復的項目，請由問題面板定位其他問題。' : archive.plan.skipped?.length ? '本次沒有可安全搬移的資源，原內容維持不變。' : '資源已整理完成，沒有需要搬移的檔案。' }}</p>
        <ul v-if="archive.mode === 'archive' && archive.plan?.skipped?.length" class="archive-skipped">
          <li v-for="item in archive.plan.skipped" :key="item.path">保留原位：{{ item.path }} · {{ item.reason }}</li>
        </ul>
        <div v-if="archive.mode === 'repair' && archive.repairs.length" class="archive-moves">
          <details v-for="change in archive.repairs" :key="change.path" open class="repair-diff">
            <summary>{{ change.path }}：{{ change.description }}</summary>
            <pre>{{ change.diff }}</pre>
          </details>
        </div>
        <div v-if="archive.plan?.moves.length" class="archive-moves">
          <table>
            <thead><tr><th>原路徑</th><th>歸檔後路徑</th></tr></thead>
            <tbody><tr v-for="move in archive.plan.moves" :key="move.from"><td>{{ move.from }}</td><td>{{ move.to }}</td></tr></tbody>
          </table>
        </div>
        <p v-if="archive.backup">還原會取代目前工作內容，包含整理後的未儲存修改。</p>
        <p v-if="archive.backup" class="archive-backup">變更前備份：{{ archive.backup }}</p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="取消" :disable="archive.busy" @click="archive.visible = false" />
        <q-btn flat label="重新預覽" :disable="archive.busy" @click="archive.refreshPreview" />
        <q-btn flat label="還原變更前內容" :disable="!archive.backup || archive.busy" @click="archive.restore" />
        <q-btn :label="archive.mode === 'repair' ? '套用安全修復' : '套用歸檔'" :disable="archive.busy || archive.stale || !archive.hasChanges" @click="archive.apply" />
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
.repair-diff { margin-bottom: 12px; }
.repair-diff summary { cursor: pointer; font-weight: bold; }
.repair-diff pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; padding: 8px; background: #8882; }
</style>
