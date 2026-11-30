#  Ebook Code

EPUB文档编辑器，目前正在开发中。

介面已改為正體中文（臺灣用語），包含主要選單、設定、對話框、錯誤訊息與 Monaco 編輯器選單。
介面語言不會自動變更開啟書籍的正文、檔名或語言中繼資料。

## 開啟 EPUB

工具列另提供「EPUB 2 轉 EPUB 3」與「字型子集化」。兩者先預覽、備份，再套用至未儲存工作副本；套用後執行 EPUBCheck，原檔需另按儲存才會更新。

轉換直接呼叫內嵌的 epub223 1.12 完整核心（包含其 XHTML、OPF、導覽與修復流程），不另外維護精簡版規則。核心原始碼與授權保留於 `third_party/epub223`；Python 與套件會封裝進單一 EXE，執行時不需另裝環境。開啟視窗只顯示說明，按套用才執行轉換；完成後保留結果與還原按鈕，關閉後可由工具列 2→3 重開。未啟用簡轉正或 Kindle 模式。EPUBCheck 作為轉換後驗證，並非轉換的前置條件。

字型子集化使用內嵌 HarfBuzz，支援一般 TTF／OTF，依全部文字資源（含 CSS、SVG、屬性及大小寫變體）收集字元，驗證輸出仍含原字型中對應的必要字形，僅套用縮小成功的字型。WOFF、加密／混淆宣告與不支援的特殊排版表保留並說明原因。字型內嵌旗標可由使用者明確勾選忽略；不要求提供授權文件。新增正文後可能需重新匯入完整字型，動態指令碼所產生的任意新文字不在靜態子集範圍內。

字型元件來源：[mkwebfont_hb-subset](https://crates.io/crates/mkwebfont_hb-subset)（MIT）、[HarfBuzz](https://github.com/harfbuzz/harfbuzz)（MIT 類授權）、[ttf-parser](https://github.com/harfbuzz/ttf-parser)（MIT 選項）。完整聲明內嵌於字型子集化對話框。程式圖示改為自行繪製的白底灰色書頁與程式碼圖案，可用 `python scripts/create-app-icon.py`（Pillow）重建。

可將一個 EPUB 拖入程式視窗：目前沒有未儲存修改時直接開啟；有修改時先提示，取消會保留原書。
開啟失敗也會保留原書的未儲存標記。一次拖入多個 EPUB 會提示改為一次一個，其他類型檔案不會取代目前書籍。

拖曳監聽已對齊 Rust 端 Tauri `2.0.0-beta.23` 的事件協定，修正新版 JS API 事件名稱不同造成完全無法收到檔案拖入的問題。

也可在命令列啟動時指定 EPUB（相對路徑以命令執行所在目錄為準，含空白的路徑請加雙引號）：

```powershell
.\EbookCode-v0.6.3.1.exe .\xxxx.epub
.\EbookCode-v0.6.3.1.exe "D:\Books\我的書籍.epub"
```

## 檢查書籍與問題面板

檢查與歸檔的規範來源、規則對照及未涵蓋範圍，見 [EPUB 公開規格依據](docs/epub-rules.md)。

「書籍 → 自動歸檔資源」可預覽並整理內部資源，套用時同步改寫相對連結、保留 ID 與閱讀順序。
歸檔獨立於書籍檢查，既有遺失資源、失效錨點或其他內容錯誤不阻擋整理，也不會被順便修復／刪除。無法判定的引用則列出保留原位的原因，避免搬移破壞連結。
本機桌面回歸以 `testFile/杀破狼.epub` 的副本測試，原檔不覆寫、不納入 Git。`scripts/qa-archive.ts` 可比對原始與打散資料夾後的本機 JSON 快照，確認歸回後正文／引用一致、既有問題不變及重複執行不再搬移。
整理前會建立 `EbookCodeData/backups` 備份；可從「變更前備份與還原」復原。資料夾名稱為工具慣例，EPUB 規格並未強制。

選擇「書籍 → 檢查書籍」（F7），會在底部列出錯誤、警告、來源檔案及行號。
參考 [Calibre Editor 的檢查流程](https://manual.calibre-ebook.com/edit.html#checking-the-book)，點選問題或右側的「檔案:行號」即可開啟來源檔案、置中顯示該行並將游標移至該行。
使用「檢視 → 問題面板」（Ctrl+Shift+M）或狀態列可開關面板；可依嚴重程度、訊息與檔名篩選。

內建檢查涵蓋 XML 格式、必要中繼資料、manifest 資源與重複 ID、未列入清單的檔案、spine 閱讀順序、EPUB 2 NCX、EPUB 3 導覽目錄，以及 XHTML／SVG／NCX／CSS 內部資源連結與錨點。
檢查前會將使用者已編輯的程式碼、中繼資料及資源清單同步至快取，不會儲存 EPUB、刪除正文或自動修復。

檢查後可另外選「安全自動修復…」：逐項修復路徑大小寫、重複空白／相同 XHTML 標題、EPUB 2 itemref 不支援的 properties、具有備援的失效字型來源，以及 EPUB 3 修改時間與 nav 標記。可修的先套用，未能修復的問題保留手動處理；差異預覽與備份後才修改工作副本，套用後自動以 EPUBCheck 重檢並列出剩餘問題。

F7／「檢查書籍」現在執行內嵌的官方 EPUBCheck 5.4.0，結果以正體中文列在問題面板，可定位至檔案、行與列。原有內建規則另由「快速檢查」執行。檢查會臨時封裝目前工作內容，包含未儲存編輯，並非驗證原始 ZIP 的既有壓縮欄位。過程不覆寫原書，超過兩分鐘會停止並回報失敗。

Windows x64 EXE 內嵌 EPUBCheck 與 Temurin 21 JRE；首次執行官方檢查時解壓到 EXE 旁 `EbookCodeData/tools`，不安裝全域 Java、不設定 JAVA_HOME，之後可離線檢查。開發者編譯前先執行 `./scripts/prepare-epubcheck.ps1`（固定官方版本及 SHA-256），再執行原建置流程。工具 ZIP 為可重建產物，不納入 Git。

目錄編輯支援核取方塊、Ctrl／Shift 複選，可批次上移、下移、進一層、退一層。工具列依序為新增 EPUB 2／3、開檔、存檔；主題選擇移至設定。
修改後會標示結果已過期，請重新按「檢查書籍」。外部網址不會連線檢查；ZIP 封裝細節與完整 EPUB 規範驗證仍需另用 EPUBCheck。

## 可借鑑的後續方向

產品定位為 EPUB 編輯與修正，不規劃 TXT 轉 EPUB。
已比較本機的 ezPub 與 epub223，這輪保留為設計與測試參考，尚未移植其修復功能。

| 來源 | 值得借鑑的做法 | 適用於 Ebook Code 的方向 |
| --- | --- | --- |
| ezPub `internal/book/chapters.go` | 可編輯的章節清單與階層、套用前先驗證順序 | 借鑑既有 EPUB 的章節管理與閱讀順序檢視，不加入 TXT 建書流程 |
| ezPub `internal/convert/fonts.go` | 尋找 EXE 旁的 pyftsubset、維持字型檔名，子集化失敗回報原因 | 字型子集化作為獨立、可選的工具操作，保持 CSS 引用一致 |
| epub223 `epub3itizer/conversion.py`、`repair.py` | 分階段整理 OPF、閱讀順序、導覽、資源 MIME 與連結 | 已加入「檢查書籍」與可定位的「問題」面板；安全修復仍為後續方向 |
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
work/                 # 解壓、編輯、轉換與檢查暫存
EbookCodeData/
  backups/            # 操作前備份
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


## 外部資源加入與未儲存提示

「新增檔案」可瀏覽外部檔案並複選加入，支援圖片、UTF-8 XHTML、CSS、字型、音訊、視訊、指令碼及其他支援格式。加入時建立備份與新工作副本，更新 OPF manifest；XHTML 加到閱讀順序末尾。同名資源自動加編號，不覆寫。原 EPUB 另按儲存才更新。媒體加入書籍與插入編輯游標為獨立操作。

依 EPUB 2／3 區分 MIME 與核心格式；非核心格式需選既有 XHTML 替代資源。EPUB 3 視訊依 exempt resources 處理，播放相容性仍依閱讀器。XHTML 引用的 CSS、圖片與字型須另外加入，工具不會自動搬入整個外部網站或改寫其相依路徑。

切換、新建、關閉書籍或程式時，未儲存內容先詢問「是否儲存目前的變更？」：Y 儲存後繼續、N 不儲存後繼續、取消／Esc 返回編輯。取消另存新檔或儲存失敗時，也保留目前書籍。

工具列新增按鈕：空白文件圖示直接建立 EPUB 3；右側箭頭選擇 EPUB 2／3。
章節拆分：虛線圖示先插入分割標記，再由「依分割標記拆成多個章節檔案」執行；「在游標處拆成前後兩個章節檔案」則直接在目前位置拆檔。

EXE 旁的 `work/` 集中放置解壓、編輯、轉換與檢查暫存。`EbookCodeData/backups/` 保留操作前備份；舊快取不會自動刪除。工具列彎箭頭為目前文字編輯器的復原／重做，非整本書操作的歷史紀錄。

Ctrl+P 快速開啟：輸入檔名或 EPUB 內路徑，即時篩選並支援模糊比對；方向鍵選擇、Enter／滑鼠開啟文字及圖片、Esc 取消。其他二進位資源可確認存在與路徑。搜尋包含未列入 OPF 的實體檔案，並於每次開啟重新取得目前書籍清單。資源側欄移除大標題，切換按鈕提示目前側欄名稱。
