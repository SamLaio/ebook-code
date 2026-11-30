# Ebook Code

EPUB 2／3 桌面編輯器，提供程式碼編輯、即時預覽、資源管理、目錄編輯與書籍檢查。介面與操作方向參考 VS Code，使用正體中文（臺灣用語）。主要用途為編輯與修正 EPUB，不提供 TXT 轉 EPUB 流程。

目前版本為 **v0.6.3.1**；內部套件版本為 `0.6.3+1`。

## 下載與啟動

本機整理後的免安裝產物集中在 [release/v0.6.3.1](release/v0.6.3.1/)，版本變更見 [本機版本說明](release/v0.6.3.1/release-notes.md)。整個 `release/` 是本機建置輸出，不納入版本庫，也不代表已發布至 GitHub。

1. 將 `EbookCode-v0.6.3.1.zip` 解壓縮至有寫入權限的資料夾。
2. 執行 `EbookCode-v0.6.3.1.exe`，不需安裝程式。
3. 執行環境需為 Windows x64，並具備 Microsoft Edge WebView2 Runtime。書籍檢查與轉換所需的 Java／Python 已內嵌，不需另外安裝。

也可單獨複製 EXE 使用。首次執行相關功能時會解壓內嵌工具，請預留磁碟空間。預覽使用本機服務，不會將書籍上傳至外部網站。

## 開啟與儲存書籍

- 點資料夾圖示開啟 EPUB，或將一個 EPUB 拖入視窗。
- 工具列的空白文件圖示預設新增 EPUB 3；旁邊箭頭可選 EPUB 2／3。
- 可由命令列指定 EPUB；相對路徑以啟動命令所在目錄為準，含空白的路徑需加引號。

```powershell
.\EbookCode-v0.6.3.1.exe .\xxxx.epub
.\EbookCode-v0.6.3.1.exe "D:\Books\我的書籍.epub"
```

新建、切換書籍或關閉時，若有未儲存內容，會詢問是否儲存：**Y** 儲存後繼續、**N** 不儲存後繼續、**取消／Esc** 回到編輯畫面。取消另存新檔或儲存失敗時保留目前書籍與未儲存狀態。

儲存採先寫完整暫存檔、成功後才替換原書的方式；EPUB 的 `mimetype` 固定為 ZIP 第一項且不壓縮。

## 編輯與資源管理

- Monaco 程式碼編輯器：語法高亮、提示、補全、分頁與即時預覽。
- Ctrl+P 檢索目前 EPUB 的檔名或路徑，支援模糊比對；方向鍵選擇、Enter 或滑鼠開啟、Esc 取消。清單包含未列入 OPF 的實體檔案；其他二進位資源可確認存在與路徑。
- 全書搜尋與取代支援正規表示式；可編輯中繼資料、封面、目錄與資源。
- 目錄編輯支援核取方塊及 Ctrl／Shift 複選，可批次上移、下移、進一層、退一層。
- 工具列的彎箭頭為目前文字檔案的復原／重做，不是整本書批次操作的歷史紀錄。
- 主題位於左側齒輪設定。側欄使用圖示提示目前功能，分頁及預覽標題列已縮減留白。

### 加入外部檔案

「新增檔案」可瀏覽並複選外部圖片、UTF-8 XHTML、CSS、字型、音訊、視訊、指令碼等支援資源。依 EPUB 2／3 判斷 MIME 與格式限制；需要替代資源時，由使用者選擇既有 XHTML。

加入時更新 OPF manifest，XHTML 加至閱讀順序末尾；同名檔案加編號，不覆寫既有資源。加入書籍與插入編輯游標是不同操作。XHTML 引用的 CSS、圖片或字型須另外加入，工具不會自動匯入整個網站或改寫所有外部相依路徑。

### 拆分章節

- 「插入分割標記」：在編輯位置放入標記，本身不拆檔。
- 「依分割標記拆成多個章節檔案」：先插入標記，再執行此按鈕。
- 「在游標處拆成前後兩個章節檔案」：直接依目前位置拆成兩份章節檔案。

## 檢查書籍與問題面板

**F7／檢查書籍** 執行內嵌的官方 EPUBCheck 5.4.0；**快速檢查** 執行內建結構與連結規則。問題面板列出錯誤、警告、檔案、行與列，點選問題可跳到來源位置，也可依嚴重程度、訊息與檔名篩選。

兩種檢查都針對目前工作內容，包括未儲存編輯，不會覆寫原 EPUB。官方檢查會臨時封裝工作副本，並非直接驗證原始 ZIP 的壓縮欄位；超過兩分鐘會停止並回報。

內建規則涵蓋 XML、必要中繼資料、manifest、spine、重複 ID、未列入清單的資源、EPUB 2 NCX、EPUB 3 導覽，以及 XHTML／SVG／NCX／CSS 的內部連結與錨點。外部網址不會連線檢查；編輯後結果會標示過期，需重新檢查。

規範來源與範圍見 [EPUB 公開規格依據](docs/epub-rules.md)。

### 自動修復

「安全自動修復」先顯示可套用差異，備份後修復能確認的問題，例如路徑大小寫、重複 XHTML 標題、EPUB 2 不支援的 itemref properties、具備援的失效字型來源，以及 EPUB 3 修改時間與導覽標記。

能修的先修，不能修的保留供手動處理；不因其他問題阻擋所有可修項目。套用後執行 EPUBCheck，剩餘問題仍列在面板。原 EPUB 另按儲存才更新。

### 自動歸檔

歸檔獨立於檢查，依類型整理可判定的資源並同步更新 OPF 與相對引用，保留 ID、錨點、正文及閱讀順序。既有遺失資源或失效連結不阻擋其他資源整理；無法安全判定的項目保留原位並列出原因。

`Text`、`Styles`、`Images`、`Fonts` 等資料夾名稱是本工具慣例，不是 EPUB 規格強制要求。

## EPUB 2 轉 EPUB 3

工具列「2→3」使用內嵌 epub223 1.12 完整核心，處理 XHTML、OPF、中繼資料、目錄及相容性修復。開啟視窗僅顯示說明，**按套用才執行**；完成後顯示變更，並保留可再次開啟的還原入口。

轉換前建立備份，結果只寫入工作副本；套用後執行 EPUBCheck。核心可能清理舊式結構與內容，請檢視差異。轉換不補造遺失資源，不啟用簡轉正或 Kindle 模式，也不以 EPUBCheck 通過作為執行前提。

## 字型子集化

工具列的字型子集化功能使用 HarfBuzz，支援一般 TTF／OTF，依書內靜態文字資源收集字元。驗證必要字形仍存在後，只套用有效且縮小成功的結果；WOFF、加密／混淆宣告及不支援的特殊排版表保留並列出原因。

字型內嵌旗標可由使用者明確勾選忽略，不要求提供授權文件。之後新增文字可能需要重新匯入完整字型；動態指令碼產生的任意新文字不在靜態子集範圍內。套用前備份，完成後執行 EPUBCheck。

## 常用快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| Ctrl+S | 儲存書籍 |
| Ctrl+P | 快速檢索目前 EPUB 內的檔案 |
| Ctrl+Z／Ctrl+Y | 目前文字編輯器的復原／重做 |
| F7 | 執行官方 EPUBCheck |
| Ctrl+Shift+M | 開啟／關閉問題面板 |
| Y／N／Esc | 未儲存對話框的儲存／不儲存／取消 |

## 資料夾與資料保存

```text
release/v0.6.3.1/
  EbookCode-v0.6.3.1.exe
  EbookCode-v0.6.3.1.zip
  release-notes.md
  README.txt
  EPUB規格依據.md
.build-tools/            # 本機建置工具與下載快取，不提交
testFile/               # 測試書籍、素材、報告與 QA 紀錄，不提交
  qa/
tests/                   # 自動化測試程式，隨原始碼維護
```

執行程式後會在 EXE 旁建立 `work/`（解壓、編輯、轉換與檢查暫存）及 `EbookCodeData/`（備份、工具、偏好設定與視窗資料），不依啟動時的工作目錄。發版輸出保持乾淨，桌面驗證使用 `testFile/qa/` 內的 EXE 副本。

移動程式時一併帶走 `EbookCodeData/` 可保留設定及備份。`work/` 可能含尚未儲存內容，不應在程式運作中清除；備份與舊快取不會自動刪除。整理前的執行資料保留於 `testFile/qa/舊執行資料-v0.6.3.1/`。

舊 `portable/` 已拆分至版本、測試與建置工具目錄，不再作為發行位置。測試素材集中於 `testFile/`；`tests/` 是需維護的自動化測試原始碼。使用者原書僅以副本測試，不納入 Git。

## 開發與建置

技術組合為 Vue 3、Quasar、Pinia、Monaco 與 Tauri／Rust。Windows 建置需 Node.js、pnpm 9.15.9、Rust 與 MSVC C++ 建置工具；首次準備內嵌轉換工具另需 Python 及 pip，使用者執行 EXE 時不需這些開發環境。

```powershell
# 安裝鎖定版本的相依套件
npx pnpm@9.15.9 install --frozen-lockfile

# 準備內嵌 EPUBCheck／JRE 與轉換工具
.\scripts\prepare-epubcheck.ps1
.\scripts\prepare-converter.ps1

# 啟動桌面開發模式
npm run tauri:dev

# 只建置免安裝 EXE
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle
```

建置結果為 `src-tauri/target/release/eb-code.exe`。核對版本後複製至專案根目錄的 `release/v<顯示版本>/` 並重新命名。ZIP 僅包含 EXE、`README.txt` 與 `EPUB規格依據.md`，不包含測試資料、設定、工作副本、備份或金鑰。發版前檢查依 [專案慣例](AGENTS.md) 執行。

### 驗證指令

```powershell
node node_modules/vitest/vitest.mjs run
cargo test --locked --lib --manifest-path src-tauri/Cargo.toml
node node_modules/typescript/bin/tsc --noEmit --skipLibCheck
node node_modules/eslint/bin/eslint.js <變更檔案>
```

`npm run lint` 會自動修改檔案，僅需檢查時使用上面的 ESLint 指令。桌面操作須另行驗證，不能以單元測試取代。

### 簽章與私密檔案

免安裝 `--no-bundle` 建置不需更新簽章金鑰。需要簽署更新時，沿用專案根目錄下 `~/.tauri/myapp.key` 與 `password.key`；此處的 `~` 是專案內資料夾，不是使用者家目錄。公鑰為 `myapp.key.pub`。

私鑰、密碼、環境設定、憑證及本機簽章腳本均須排除 Git，也不得加入發行 ZIP；不輸出秘密內容、不覆蓋既有金鑰。Tauri 更新簽章與 Windows Authenticode 程式碼簽章是不同機制。

## 授權與第三方元件

本專案採用 [GNU GPL v3](LICENSE)。第三方元件保留各自的授權與來源聲明：

- epub223 原始碼與授權位於 `third_party/epub223/`，也隨內嵌轉換工具保存。
- EPUBCheck、Temurin JRE、Python 及相依套件的授權保留於內嵌工具中。
- 字型處理使用 mkwebfont_hb-subset、HarfBuzz 與 ttf-parser，完整聲明可在字型子集化視窗查看。
