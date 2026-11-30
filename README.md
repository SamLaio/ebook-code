#  Ebook Code

EPUB文档编辑器，目前正在开发中。

介面已改為正體中文（臺灣用語），包含主要選單、設定、對話框、錯誤訊息與 Monaco 編輯器選單。
介面語言不會自動變更開啟書籍的正文、檔名或語言中繼資料。

## 可借鑑的後續方向

產品定位為 EPUB 編輯與修正，不規劃 TXT 轉 EPUB。
已比較本機的 ezPub 與 epub223，這輪保留為設計與測試參考，尚未移植其修復功能。

| 來源 | 值得借鑑的做法 | 適用於 Ebook Code 的方向 |
| --- | --- | --- |
| ezPub `internal/book/chapters.go` | 可編輯的章節清單與階層、套用前先驗證順序 | 借鑑既有 EPUB 的章節管理與閱讀順序檢視，不加入 TXT 建書流程 |
| ezPub `internal/convert/fonts.go` | 尋找 EXE 旁的 pyftsubset、維持字型檔名，子集化失敗回報原因 | 字型子集化作為獨立、可選的工具操作，保持 CSS 引用一致 |
| epub223 `epub3itizer/conversion.py`、`repair.py` | 分階段整理 OPF、閱讀順序、導覽、資源 MIME 與連結 | 優先做類似 VS Code「問題」面板的「檢查書籍」，讓問題可定位並逐項修正 |
| epub223 `docs/repair.md`、`tests/` | 只修可確認的錯誤，保留正文、ID 與錨點，針對真實問題補回歸案例 | 修復前顯示修改差異，不猜刪正文；外部 EPUBCheck 與修復操作分開 |

## v0.6.3.1 免安裝版

這次修正儲存前尚未寫入的編輯內容、空白內容無法寫入、並行請求互相覆蓋，
以及儲存失敗後未儲存標記消失、介面卡在儲存中等問題。
EPUB 會先完整寫入同目錄暫存檔，成功後才替換原檔；`mimetype` 固定為第一個、不壓縮的 ZIP 項目。

介面方向延續 VS Code：檔案總管、編輯分頁、快捷鍵與可靠的未儲存狀態。

2026-11-30 已完成 Windows 桌面主要流程驗證，另修正全域文字選取攔截造成元資料欄位無法用滑鼠編輯，
以及儲存 OPF 時誤加入 NCX DOCTYPE 的問題。已實測 EPUB 2／3 新建、原生選檔開啟、
繁體中文編輯、儲存與重開、空內容、分頁切換、預覽、元資料、搜尋替換、取消關閉，
以及輸出檔鎖定時原檔不變、保留未儲存狀態並可重試成功。

使用 pnpm 9 安裝依賴後，在 Windows 上執行（建置端需 Rust 與 MSVC 建置工具）：

```powershell
npx pnpm@9.15.9 install --frozen-lockfile
npm run tauri:portable
```

輸出為 `src-tauri/target/release/eb-code.exe`，可單獨複製及重新命名，免製作安裝包、免更新簽章金鑰。
執行端需有 WebView2 Runtime，並將程式放在有寫入權限的資料夾。
程式依 EXE 所在位置建立資料夾，不依賴啟動時的工作目錄：

```text
EbookCode-v0.6.3.1.exe
EbookCodeData/
  .EBCode/cache/       # 解壓與編輯中的書籍快取
  webview/            # WebView2 資料、主題、偏好設定與最近開啟紀錄
  window-state.json   # 視窗位置與大小
```

移動程式時一併帶走 `EbookCodeData` 即可保留設定。舊使用者目錄的 `.EBCode` 不會被搬移或刪除。
內部套件版本使用合法的 SemVer `0.6.3+1`，關於視窗與發行檔名顯示 `v0.6.3.1`。

安裝包／更新簽章金鑰放在專案的 `~/.tauri/myapp.key`，密碼檔為同目錄的 `password.key`；
私鑰與密碼檔已由 `.gitignore` 排除。`myapp.key.pub` 是可公開的驗證公鑰。

驗證指令：`npm test -- --run`、`cargo test --locked --lib --manifest-path src-tauri/Cargo.toml`。

# Preview

![pre01](./res/pre01.jpg)
![pre02](./res/pre02.png)
![pre03](./res/pre03.gif)
![pre04](./res/pre04.gif)
![pre05](./res/pre05.gif)

## Features

* 支持创建ePub2和ePub3。
* 内置几十种界面主题。
* 代码高亮、代码提示和补全。
* 实时预览。
* 全书搜索、替换，支持正则。
* 增、删、改以及重命名ePub内的文件。
* 批量删除、重命名xhtml文件。
* 编辑元数据、封面、目录等等。
* 添加语义。
* 自动生成目录。
* 文件分割。
* ePub3兼容ePub2。
* 自动检测更新。

## TODO

* 多文件批量处理
* 支持插件
* 字体子集化
* 自定义主题颜色
* 文件合并
* 代码片段

## Run the app

### Install the dependencies

```bash
pnpm install
```

### Start the app in development mode

```bash
pnpm tauri:dev
```

### Lint the files

```bash
pnpm lint
```

### Build the app

```bash
pnpm tauri:build
```

### 关于打包

程序打包需要秘钥，参考 [tauri-plugin-updater](https://v2.tauri.app/plugin/updater)。

生成秘钥命令

```bash
pnpm gen-key
```

或者

```bash
pnpm tauri signer generate -w ./~/.tauri/myapp.key
```

生成秘钥过程中，会要求你输入一个密码，你可以选择输入密码，或者选择留空。

然后创建密码文件~/.tauri/password.key，内容就是输入的那个密码，如果留空了，创建一个空白文件即可。

然后将myapp.key.pub的文件内容写入src-tauri/tauriconf.json中的`plugin.updater.pubkey`字段。

最后运行`pnpm tauri:build`打包。
