# 開發與建置

本文件說明開發環境、驗證、發版輸出與簽章。使用者操作見 [README](../README.md)，版本修改見 [CHANGELOG](../CHANGELOG.md)，協作規則見 [專案慣例](../AGENTS.md)。

## 技術與環境

本專案使用 Vue 3、Quasar、Pinia、Monaco 與 Tauri／Rust。Windows 建置需 Node.js、pnpm 9.15.9、Rust 1.89 以上與 MSVC C++ 建置工具；首次準備內嵌轉換環境另需 Python 與 pip。

內部版本使用合法 SemVer `0.6.3+3`，使用者顯示版本為 `v0.6.3.3`。版本核對以 `src-tauri/tauri.conf.json` 為基準，保持 package.json、Cargo.toml 及相關 lockfile 一致。

## 安裝相依套件與建置

在專案根目錄執行：

```powershell
npx pnpm@9.15.9 install --frozen-lockfile

# 準備內嵌 EPUBCheck／JRE、轉換工具與 WebView2
.\scripts\prepare-epubcheck.ps1
.\scripts\prepare-converter.ps1
.\scripts\prepare-webview2.ps1

# 啟動桌面開發模式
npm run tauri:dev

# 系統 WebView2 版：使用者需預先安裝 Runtime
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle

# 內嵌 WebView2 版：首次啟動自動解壓 Runtime
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --features embedded-webview2
```

準備腳本的下載與解壓快取放 `.build-tools/`，產出的內嵌工具 ZIP 放 `src-tauri/resources/`，均不提交。Rust 透過 `include_bytes!` 讀入 ZIP，因此全新環境必須先準備資源，再編譯或執行 Rust 測試。

WebView2 準備腳本固定下載微軟官方的 158.0.4370.45 x64 CAB，核對 SHA-256 並驗證執行檔的 Microsoft 簽章，保留完整 Runtime 與原始授權。升級 Runtime 時同步更新腳本的版本、網址與雜湊，以及 `src-tauri/src/webview_runtime.rs` 的版本。首次啟動先以程序間檔案鎖保護解壓流程，在暫存目錄完成後才啟用；後續檢查快取檔案與大小，缺少或不完整時重新準備。Windows 的 AppContainer 讀取權限在啟用前設定，命令失敗時不使用半套元件。

內嵌版以 Cargo feature `embedded-webview2` 啟用；未啟用時不將 Runtime ZIP 編入 EXE，使用系統 WebView2。內嵌版在建立介面前固定指定解壓的 Runtime 目錄，不依賴系統已安裝的 Runtime。這是免安裝 EXE 的啟動流程，並非 Tauri 安裝包的 WebView2 下載選項。實作依據為 [微軟 Fixed Version 部署說明](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#the-fixed-version-runtime-distribution-mode)。固定版不會自行更新，由本專案隨新版程式更新；不支援從 UNC／網路共用位置執行。

程式建置結果為 `src-tauri/target/release/eb-code.exe`。首次建置字型元件可能需要可供 bindgen 使用的 LLVM／libclang 環境；`.cargo/config.toml` 保留 MSVC 大型編譯單元所需選項。

正式產物一律經上述 Tauri CLI 指令建置，不以單獨的 `cargo build --release` 代替，避免漏掉內建頁面與自訂協定設定。重用已核對的前端產物時，可用 Tauri 的設定覆寫略過重複前端建置，但仍須以 Tauri CLI 產出 EXE 並完成實際桌面驗證。

## 測試與驗證

```powershell
node node_modules/vitest/vitest.mjs run
cargo test --locked --lib --manifest-path src-tauri/Cargo.toml
node node_modules/typescript/bin/tsc --noEmit --skipLibCheck
node node_modules/eslint/bin/eslint.js <變更檔案>
```

`npm run lint` 會自動修改檔案，僅需檢查時使用上面的 ESLint 指令。桌面操作須另行驗證，不能以單元測試取代。具體執行結果與範圍記錄於對應變更，不把歷史測試結果當作新修改已通過。

測試在本機依上述指令執行；專案保留測試程式，不使用 GitHub Actions 自動測試或上游跨平台安裝包發布流程。發布 EXE／ZIP 使用已驗證的版本產物。

測試書籍、素材、報告及桌面驗證副本集中於 `testFile/`，整個目錄排除 Git；需維護的自動化測試程式保留於 `tests/`。使用者原書只以副本測試。

## 發版輸出

核對版本後，先建置系統版並將 EXE 複製至根目錄的 `release/v<顯示版本>/EbookCode-v<顯示版本>-system-webview2.exe`，再建置內嵌版，複製為 `EbookCode-v<顯示版本>-embedded-webview2.exe`，避免後一次建置覆蓋前一個產物。每種版本各附同名 ZIP，內含對應版本的 README.txt。版本說明為同層的 `release-notes.md`，由根目錄 CHANGELOG 的對應紀錄整理，並附兩種版本的檔名、WebView2 需求、首次解壓行為及下載選擇。

每個 ZIP 包含對應 EXE、`README.txt` 與 `EPUB規格依據.md`；內嵌版另附供啟動前閱讀的 `Microsoft-WebView2-LICENSE.html`。不包含書籍、設定、工作副本、備份或金鑰。打包後逐一核對清單，確認各 ZIP 內 EXE 的 SHA-256 與對應已驗證的 EXE 相同。

整個 `release/` 為發版輸出，不納入 Git。發版前檢查與操作授權依 AGENTS.md 執行；發布時將對應版本說明、EXE 與 ZIP 上傳 GitHub Release。

桌面驗證在 `testFile/qa/` 的 EXE 副本執行，保持發版輸出乾淨。執行時在 EXE 旁建立 `work/` 與 `EbookCodeData/`；備份與未儲存工作副本須保留，不在程式運作中清除。

## 簽章與私密檔案

免安裝 `--no-bundle` 建置不需 updater 簽章金鑰。需要簽署更新時，沿用專案根目錄下 `~/.tauri/myapp.key` 與 `password.key`；此處 `~` 是專案內資料夾，不是使用者家目錄。公鑰為 `myapp.key.pub`。

`scripts/tauri-build.ts` 讀取金鑰與密碼，傳給 `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。簽署前核對 updater 公鑰及端點，避免既有同名環境變數覆蓋預期來源。

私鑰、密碼、環境設定、憑證及本機簽章腳本須排除 Git，也不得加入發行 ZIP；不輸出秘密內容、不覆蓋既有金鑰。Tauri 更新簽章與 Windows Authenticode 程式碼簽章是不同機制。

## 授權與第三方元件

本專案採用 [GNU GPL v3](../LICENSE)。第三方元件保留各自的授權與來源聲明：

| 專案 | 在本專案的用途 | 原始碼與授權保存位置 |
| --- | --- | --- |
| [taiyuuki/eb-code](https://github.com/taiyuuki/eb-code) | 本專案的原始 EPUB 編輯器 | 原始碼版本歷史與根目錄 [LICENSE](../LICENSE) |
| [SamLaio/epub223](https://github.com/SamLaio/epub223) | EPUB 2 轉 EPUB 3 與相關修復核心 | [內嵌來源](../third_party/epub223/)、[授權](../third_party/epub223/LICENSE)，並隨轉換工具封裝 |
| [EPUBCheck](https://github.com/w3c/epubcheck) | 官方 EPUB 規範檢查 | 內嵌 EPUBCheck 工具及其授權檔 |
| [Eclipse Temurin 21](https://github.com/adoptium/temurin21-binaries) | 執行 EPUBCheck 的 JRE | 內嵌 Java 執行環境及其授權檔；[專案網站](https://adoptium.net/) |
| [Python／CPython](https://github.com/python/cpython) | 執行 epub223 轉換核心 | 內嵌 Python 執行環境及其授權檔；[專案網站](https://www.python.org/) |
| [Microsoft Edge WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) | 免安裝的介面執行環境 | [原始授權](../src-tauri/resources/webview2-license.html)、[元件說明](../src-tauri/resources/webview2-notice.md)，亦隨 Runtime 解壓於 EbookCodeData/WebView2 |
| [mkwebfont_hb-subset 0.5.0](https://crates.io/crates/mkwebfont_hb-subset/0.5.0)／[hb-subset-rs 原始碼](https://github.com/henkkuli/hb-subset-rs) | 提供 HarfBuzz 字型子集化介面 | [字型元件授權聲明](../src/assets/font-licenses.txt)，亦顯示於字型子集化視窗 |
| [HarfBuzz](https://github.com/harfbuzz/harfbuzz) | 字型子集化與排版資料處理 | 字型元件授權聲明與內嵌元件 |
| [ttf-parser](https://github.com/harfbuzz/ttf-parser) | 解析字型並驗證必要字形 | 字型元件授權聲明與內嵌元件 |

epub223 沿用並調整的轉換核心源自 [Kevin B. Hendricks／ePub3-itizer](https://github.com/kevinhendricks/ePub3-itizer)，並具有 [Sigil](https://github.com/Sigil-Ebook/Sigil) 的 plugin 開發脈絡；本程式轉換時不需啟動 Sigil。個別上游檔案仍以其原始署名與授權為準，詳見 [epub223 來源與致謝](../third_party/epub223/README.md#第三方來源與致謝)。

轉換環境另封裝以下相依套件，各套件授權檔隨內嵌 Python 套件保存：

- [lxml](https://github.com/lxml/lxml)：XML／XHTML 處理。
- [Pillow](https://github.com/python-pillow/Pillow)：圖片處理。
- [tinycss2](https://github.com/Kozea/tinycss2)：CSS 解析。
- [webencodings](https://github.com/gsnedders/python-webencodings)：網頁文字編碼處理。
