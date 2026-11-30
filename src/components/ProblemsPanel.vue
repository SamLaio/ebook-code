<script setup lang="ts">
import { useProblems } from '@/stores/problems'
import { useArchive } from '@/stores/archive'

const problems = useProblems()
const archive = useArchive()
const filter = ref('all')
const search = ref('')
const results = computed(() => problems.problems.filter(p => (filter.value === 'all' || p.severity === filter.value)
    && `${p.path} ${p.message}`.toLowerCase().includes(search.value.toLowerCase())))
</script>

<template>
  <section
    v-if="problems.visible"
    class="problems-panel"
    aria-label="問題面板"
  >
    <div class="problems-toolbar">
      <strong>問題</strong>
      <span aria-live="polite">{{ problems.errors }} 個錯誤 · {{ problems.warnings }} 個警告</span>
      <span
        v-if="problems.stale"
        class="problems-stale"
      >結果已過期，請重新檢查</span>
      <q-space />
      <q-btn flat dense label="安全自動修復…" :disable="!problems.checked || problems.stale || problems.running || archive.busy" @click="archive.previewRepair" />
      <q-btn
        flat dense label="快速檢查" :disable="problems.running" @click="problems.check()"
      />
      <q-btn
        flat
        dense
        label="EPUBCheck 檢查"
        :loading="problems.running"
        @click="problems.checkFull"
      />
      <q-btn
        flat
        dense
        label="關閉"
        aria-label="關閉問題面板"
        @click="problems.visible = false"
      />
    </div>
    <div class="problems-toolbar">
      <label>篩選 <select
        v-model="filter"
        aria-label="問題嚴重程度"
      ><option value="all">全部</option><option value="error">錯誤</option><option value="warning">警告</option></select></label>
      <input
        v-model="search"
        aria-label="搜尋問題"
        placeholder="搜尋訊息或檔案"
        class="problems-search"
      >
      <span class="problems-note">{{ problems.engine }} · 檢查目前工作內容，原 EPUB 不會被覆寫</span>
    </div>
    <div
      class="problems-results"
      role="region"
      aria-label="書籍檢查結果"
      aria-live="polite"
      :aria-busy="problems.running"
    >
      <p
        v-if="problems.error"
        role="alert"
      >
        {{ problems.error }}
      </p>
      <p v-else-if="problems.running">
        正在檢查書籍…
      </p>
      <p v-else-if="!problems.checked">
        按「EPUBCheck 檢查」檢查目前編輯中的書籍。
      </p>
      <p v-else-if="!problems.problems.length">
        未發現問題。
      </p>
      <p v-else-if="!results.length">
        沒有符合篩選條件的問題。
      </p>
      <button
        v-for="(problem, index) in results"
        :key="index"
        class="problem-row"
        @click="problems.open(problem)"
      >
        <span :class="problem.severity === 'error' ? 'problem-error' : 'problem-warning'">{{ problem.severity === 'error' ? '⊗ 錯誤' : '⚠ 警告' }}</span>
        <span class="problem-message">{{ problem.code }} · {{ problem.message }}</span>
        <span class="problem-location">{{ problem.path ? `${problem.path}:${problem.line}${problem.column ? `:${problem.column}` : ''}` : '全書' }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.problems-panel { height: 250px; min-height: 130px; max-height: 65vh; resize: vertical; overflow: hidden; display: flex; flex-direction: column; border-top: 1px solid var(--vscode-panel-border, #777); background: var(--eb-bg); color: var(--eb-fg); }
.problems-toolbar { display: flex; align-items: center; gap: 12px; padding: 5px 12px; flex-wrap: wrap; }
.problems-toolbar select, .problems-search { box-sizing: border-box; height: 28px; min-height: 0; font: inherit; line-height: 20px; color: inherit; background: var(--eb-bg); border: 1px solid #888; padding: 3px 6px; }
.problems-search { width: 210px; max-width: 100%; padding-block: 3px !important; background-clip: padding-box !important; }
.problems-results { overflow: auto; flex: 1; min-height: 0; padding: 0 10px 6px; }
.problem-row { display: flex; align-items: baseline; gap: 12px; width: 100%; text-align: left; border: 0; background: transparent; color: inherit; cursor: pointer; padding: 5px; }
.problem-row:hover { background: var(--vscode-list-hoverBackground, #8883); }
.problem-row:focus-visible { outline: 1px solid currentColor; outline-offset: -1px; }
.problem-message { flex: 1; overflow-wrap: anywhere; }
.problem-location { opacity: .8; overflow-wrap: anywhere; max-width: 40%; }
.problem-error { color: var(--vscode-errorForeground, #e95151); white-space: nowrap; }
.problem-warning, .problems-stale { color: var(--vscode-editorWarning-foreground, #bd8700); }
.problems-note { opacity: .75; font-size: 12px; }
</style>
