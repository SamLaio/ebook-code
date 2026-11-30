<script setup lang="ts">
import { useArchive } from '@/stores/archive'

const archive = useArchive()
</script>

<template>
  <q-dialog
    v-model="archive.visible"
    :persistent="archive.busy"
  >
    <q-card class="archive-dialog">
      <q-card-section>
        <h2>{{ archive.mode === 'convert' ? 'EPUB 2 轉 EPUB 3' : archive.mode === 'repair' ? '安全自動修復' : '自動歸檔 EPUB 資源' }}</h2>
        <template v-if="archive.mode === 'convert'">
          <p>按「套用 EPUB 3 轉換」才會啟動內建 epub223 1.12 核心，處理 XHTML、OPF、中繼資料、目錄與相容性修復。</p>
          <p>核心可能清理舊式標記、修復結構與引用；完成後列出實際變更，並可還原轉換前內容。此操作不包含簡轉正或字型子集化。</p>
          <p>轉換不會補造遺失資源；套用後自動執行 EPUBCheck，剩餘問題留在問題面板。</p>
          <p role="status">
            {{ archive.conversionApplied ? '已完成轉換。可關閉後由工具列 2→3 再次開啟結果與還原。' : '尚未執行轉換。' }}
          </p>
        </template>
        <template v-if="archive.mode === 'archive'">
          <p>依資源類型整理至 OPF 所在目錄下的 Text、Styles、Images、Fonts、Audio、Video 與 Overlays。</p>
          <p>資料夾名稱是本工具的慣例，EPUB 規格並未強制。套用時同步更新相對連結，保留 ID、錨點、正文與閱讀順序。</p>
          <p>歸檔不要求先通過書籍檢查；既有遺失資源、失效錨點與其他內容問題保留，不會自動修復或刪除。</p>
        </template>
        <template v-else-if="archive.mode === 'repair'">
          <p>逐項修正可判定的問題：資源路徑大小寫、重複空白／相同標題、EPUB 2 不支援的閱讀順序屬性、具備備援的失效字型來源，以及 EPUB 3 修改時間與導覽標記。</p>
          <p>能修的先修，不能修的保留，不會阻擋其他修復。字型清理會保留 local()／包內字型備援；無備援的缺檔不猜補。</p>
          <p>套用後自動以 EPUBCheck 重新檢查，剩餘問題留在問題面板，點選即可手動修正。</p>
        </template>
        <p>先備份再建立新的工作副本，原 EPUB 需另按儲存才會更新。</p>
        <p
          v-if="archive.error"
          role="alert"
        >
          {{ archive.error }}
        </p>
        <p
          v-if="archive.stale && archive.plan"
          role="status"
        >
          內容已變更，請重新預覽。
        </p>
        <p
          v-if="archive.busy"
          role="status"
        >
          正在處理…
        </p>
        <p v-else-if="archive.plan && !archive.hasChanges">
          {{ archive.mode === 'repair' ? '本次沒有符合已支援規則的修復；剩餘問題保留手動處理。' : archive.plan.skipped?.length ? '本次沒有可安全搬移的資源，原內容維持不變。' : '資源已整理完成，沒有需要搬移的檔案。' }}
        </p>
        <p v-if="archive.mode === 'repair' && archive.repairs.length">
          將修復 {{ archive.repairs.length }} 個檔案；下方的待手動問題不會阻擋套用。
        </p>
        <ul
          v-if="archive.mode === 'archive' && archive.plan?.skipped?.length"
          class="archive-skipped"
        >
          <li
            v-for="item in archive.plan.skipped"
            :key="item.path"
          >
            保留原位：{{ item.path }} · {{ item.reason }}
          </li>
        </ul>
        <div
          v-if="archive.mode !== 'archive' && archive.repairs.length"
          class="archive-moves"
        >
          <details
            v-for="change in archive.repairs"
            :key="change.path"
            open
            class="repair-diff"
          >
            <summary>{{ change.path }}：{{ change.description }}</summary>
            <pre>{{ change.diff }}</pre>
          </details>
        </div>
        <details
          v-if="archive.mode === 'repair' && archive.remaining.length"
          class="repair-remaining"
        >
          <summary>保留手動處理：{{ archive.remaining.length }} 項（快速規則預演，完整結果以套用後 EPUBCheck 為準）</summary>
          <ul>
            <li
              v-for="(problem, index) in archive.remaining"
              :key="index"
            >
              {{ problem.path }}:{{ problem.line }} · {{ problem.message }}
            </li>
          </ul>
        </details>
        <div
          v-if="archive.plan?.moves.length"
          class="archive-moves"
        >
          <table>
            <thead><tr><th>原路徑</th><th>歸檔後路徑</th></tr></thead>
            <tbody>
              <tr
                v-for="move in archive.plan.moves"
                :key="move.from"
              >
                <td>{{ move.from }}</td><td>{{ move.to }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="archive.backup">
          還原會取代目前工作內容，包含整理後的未儲存修改。
        </p>
        <p
          v-if="archive.backup"
          class="archive-backup"
        >
          變更前備份：{{ archive.backup }}
        </p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn
          flat
          :label="archive.conversionApplied ? '關閉' : '取消'"
          :disable="archive.busy"
          @click="archive.visible = false"
        />
        <q-btn
          v-if="archive.mode !== 'convert'"
          flat
          label="重新預覽"
          :disable="archive.busy"
          @click="archive.refreshPreview"
        />
        <q-btn
          flat
          label="還原變更前內容"
          :disable="!archive.backup || archive.busy"
          @click="archive.restore"
        />
        <q-btn
          :label="archive.mode === 'convert' ? '套用 EPUB 3 轉換' : archive.mode === 'repair' ? '套用可修復項目' : '套用歸檔'"
          :disable="!archive.canApply"
          @click="archive.apply"
        />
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
.repair-remaining { margin-top: 12px; max-height: 20vh; overflow: auto; overflow-wrap: anywhere; }
</style>
