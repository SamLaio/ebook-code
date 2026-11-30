<script setup lang="ts">
const route = useRoute()
</script>

<template>
  <div class="navi">
    <q-tabs vertical>
      <q-route-tab
        name="檔案"
        aria-label="書籍資源管理"
        to="/"
        exact
      >
        <q-tooltip
          anchor="center right"
          self="center left"
        >
          {{ route.path === '/' ? '目前側欄：書籍資源管理' : '書籍資源管理' }}
        </q-tooltip>
        <div
          w="36"
          h="36"
          class="i-ic:baseline-folder"
        />
      </q-route-tab>
      <q-route-tab
        name="目錄"
        aria-label="目錄"
        to="/contents"
        exact
      >
        <q-tooltip
          anchor="center right"
          self="center left"
        >
          {{ route.path === '/contents' ? '目前側欄：目錄' : '目錄' }}
        </q-tooltip>
        <div
          w="36"
          h="36"
          class="i-ic:baseline-list-alt"
        />
      </q-route-tab>
      <q-route-tab
        name="搜尋"
        aria-label="全書搜尋"
        to="/search"
        exact
      >
        <q-tooltip
          anchor="center right"
          self="center left"
        >
          {{ route.path === '/search' ? '目前側欄：全書搜尋' : '全書搜尋' }}
        </q-tooltip>
        <div
          w="36"
          h="36"
          class="i-ic:baseline-search"
        />
      </q-route-tab>
      <q-route-tab
        name="設定"
        aria-label="設定"
        to="/option"
        exact
      >
        <q-tooltip
          anchor="center right"
          self="center left"
        >
          {{ route.path === '/option' ? '目前側欄：設定' : '設定' }}
        </q-tooltip>
        <div
          w="36"
          h="36"
          class="i-ic:baseline-settings"
        />
      </q-route-tab>
    </q-tabs>
  </div>
</template>

<style scoped>
.navi {
  color: var(--vscode-menu-foreground);
  width: 60px;
  padding: 0;
  background-color: var(--vscode-menu-background);
  border-width: 0 1px 0 0;
  border-style: solid;
  border-color: var(--vscode-textSeparator-foreground);
}
</style>
