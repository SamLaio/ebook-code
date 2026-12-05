# 開發與建置

使用者功能、安裝及操作見 [README](../README.md)，版本紀錄見 [CHANGELOG](../CHANGELOG.md)，提交與發版規則見 [專案慣例](../AGENTS.md)。

## 技術與版本

v1.0.1 使用 Ultralight／C++ 宿主、Vue 3、Quasar、Pinia、Monaco 與 Rust 書籍處理後端。正式發行只提供 Ultralight 版，不建置 WebView2 版本。

Windows 10 1903 以後／Windows 11 使用程式 manifest 的 UTF-8 字碼頁與長路徑宣告，不修改系統語言設定；依據見 [Microsoft 的 UTF-8 程序字碼頁說明](https://learn.microsoft.com/en-us/windows/apps/design/globalizing/use-utf8-code-page)。

以 package.json 的合法 SemVer 1.0.1 為基準，同步 src-tauri/tauri.conf.json、Cargo.toml 與 Cargo.lock。CMake 從 package.json 產生 EXE 版本資源，橋接向前端提供同一版號；Rust 副本由原始 manifest 產生版本。

## 建置

需要 Node.js、pnpm 9.15.9、Rust 1.89 以上、Python、Visual Studio 2022 Build Tools（MSVC／Windows SDK／CMake）與 7-Zip。使用者執行程式不需安裝上述工具。

```powershell
npx pnpm@9.15.9 install --frozen-lockfile
.\scripts\prepare-epubcheck.ps1
.\scripts\prepare-converter.ps1
.\scripts\prepare-ultralight.ps1 -SdkArchive "D:\Downloads\ul-sdk-2.0.0-beta.3-win-x64-free.7z"
.\desktop\ultralight\build.ps1 -Package
```

Ultralight SDK 從[官方下載頁](https://ultralig.ht/download)取得；準備腳本驗證固定 SHA-256，並準備 Temurin 21 的 jlink 執行環境及 LZMA 解壓器。快取統一放 .build-tools/，不提交 SDK、JDK、EXE 或工具 ZIP。完整建置結構見 [桌面宿主說明](../desktop/ultralight/README.md)。

src/ 與 src-tauri/src/ 保留共用介面及書籍處理來源；desktop/ultralight/prepare.py 在 testFile/ultralight-integrated 建立編譯副本，套用引擎相容性調整。不要直接維護產生的副本。

## 測試與驗證

```powershell
node node_modules/vitest/vitest.mjs run
cargo test --locked --lib --manifest-path src-tauri/Cargo.toml
node node_modules/typescript/bin/tsc --noEmit --skipLibCheck
node node_modules/eslint/bin/eslint.js src/components/TitleBar.vue
node desktop/ultralight/tests.mjs
node desktop/ultralight/bridge-test.mjs
python desktop/ultralight/backend-test.py
python desktop/ultralight/unicode-check-test.py
python desktop/ultralight/package-test.py
python desktop/ultralight/icon-test.py
```

EPUBCheck 啟動器依 [JNI Invocation API](https://docs.oracle.com/en/java/javase/21/docs/specs/jni/invocation.html) 與 [JNI 字串介面](https://docs.oracle.com/en/java/javase/21/docs/specs/jni/functions.html) 直接載入內附 JVM，以 UTF-16 傳遞路徑；官方 EPUBCheck JAR 與 Java 元件保持原樣。

宿主 CMake 建置包含 CTest：真實 HTTP 路徑隔離，以及 Windows 管線的非阻塞要求、129 MiB 回應和後續要求。產生的 Rust 後端另外執行 19 項書籍處理測試。不能把單元測試當作桌面、跨視窗拖曳、輸入法或影音編碼驗收。

測試書籍、素材、報告及桌面驗證副本集中於被 Git 忽略的 testFile/。使用者原書只以副本測試；完整管線測試包含《杀破狼》的轉換預覽、套用及備份，核對原書雜湊不變。GitHub 不執行自動建置／測試 Actions。

## 乾淨系統與實際斷網驗收（v1.0.1）

驗收日期：2026-12-05（Asia/Taipei）。使用與 GitHub 正式版相同的 `EbookCode-v1.0.1.exe`，大小為 98,011,817 bytes，低於 100,000,000 bytes；SHA-256 為 `9591521021849ef9add86977c5c3caf65f1b66b23255ed424429eb4076e834b5`。本次只補充驗收文件，程式、版號及發行附件維持不變。

### 環境與隔離方式

- 客體由[微軟官方 Windows 10 Enterprise LTSC 2021 Evaluation x64 ISO](https://software-download.microsoft.com/download/pr/19044.1288.211006-0501.21h2_release_svc_refresh_CLIENT_LTSC_EVAL_x64FRE_en-us.iso)安裝，系統版本為 10.0.19044。原先在 Docker／QEMU 建立，因 Docker／WSL2 沒有 KVM，後續沿用同一客體磁碟改用 VirtualBox 7.0.10。
- VirtualBox 配置為 2 CPU、4096 MiB、VirtIO SCSI、VBoxSVGA，停用 3D 加速，使用 `paravirtprovider=minimal`；未安裝 Guest Additions。
- 啟動編輯器前的盤點確認系統沒有 WebView2、Java 或 Python 的安裝項目、系統命令及預裝目錄。實際載入的 Ultralight、Rust 後端及 Visual C++ DLL 來自 EXE 旁的 `EbookCodeData/Ultralight/`；官方檢查使用內附 Java。
- 客體從安裝起沒有網路卡，VirtualBox 八個 NIC 均為 `none`，沒有預設路由，外部 TCP 連線失敗；未啟用共用資料夾、剪貼簿或拖放。主機網路保持原設定，HTTPS 連線核對為 HTTP 200。
- 透過 VirtualBox 原生鍵盤、滑鼠與畫面擷取操作正式 EXE；使用自行建立的 EPUB 2／3，不覆寫使用者原書。

### 操作與輸出結果

| 項目 | 實際結果 |
| --- | --- |
| 開檔與編輯 | EPUB 2／3 均可開啟章節、顯示語法上色並輸入文字；既有正體中文與 ID 保留。 |
| 儲存後重新開啟 | 兩本均由開檔對話框重新讀取，新增文字保留。另以唯讀方式取出實際輸出 EPUB，核對 XML、資源內容及 ZIP 結構。 |
| 官方 EPUBCheck 5.4.0 | 兩本均取得零錯誤、零警告；前景執行曾逾時，最小化後重試完成，限制詳見下節。 |
| XHTML 與書內資源補全 | 標籤、連結 CSS 的類別、書內檔名與跨檔錨點均顯示候選並實際插入；補全後的連結儲存及重開後保留。 |
| CSS 補全 | 逐字輸入 `col` 後可插入 `color:`，輸入 `re` 後可選取並插入 `red`；儲存後再次通過官方檢查。 |

輸出比對確認：EPUB 3 只有測試章節變更；EPUB 2 只有測試章節與測試 CSS 變更，沒有新增或遺失資源。其餘 ZIP 項目的內容 SHA-256 與原測試書相同，兩者的 `mimetype` 均為 ZIP 第一項且使用 Stored、不壓縮。

首次解壓及後續啟動的日誌分別記錄 `cache-prepared`、`cache-hit`，對應同一 payload 雜湊。本次涵蓋的操作可在不預裝 WebView2、Java 或 Python、客體實際斷網的條件下完成。

### 虛擬機限制與判讀

VirtualBox 日誌記錄 `VT-x is not available`，實際使用 NEM／Hyper-V 相容模式，並提示 `Snail execution mode is active`。Ultralight 日誌另確認使用 `Microsoft Basic Render Driver (software)`、0 MB 專用顯示記憶體；介面透過軟體圖形裝置繪製，不能因 View 顯示 `is_accelerated: 1` 就認定使用實體 GPU。

EPUB 2／3 的前景檢查均曾超過程式固定的 120 秒限制，後端因此終止尚未結束的 Java 檢查程序；最小化後重試可完成。慢速虛擬化加上介面軟體繪圖、與 Java 爭用 CPU，是現有證據支持的解釋；未取得逐程序的前後耗時剖析，不能宣稱已證明唯一根因。也不能把最小化重試成功記成前景使用全程無異常。

本次保留此環境限制，不因虛擬機結果調整正式程式或放寬逾時。驗收只涵蓋上述 Windows 10 客體、測試書與操作，不推論一般實機的速度、其他 Windows 版本或影音等其他功能均已通過。

保存狀態恢復後的追加序列盤點曾逾時，未使用空白回傳作為證據。驗收後客體收到 ACPI 關機請求仍未回報關機完成，因此以 VirtualBox saved state 保留，確認停止寫入後才唯讀取出 EPUB；保存狀態不等於正常關機完成。

原始畫面、盤點、日誌與內容比對保留於被 Git 忽略的 `testFile/qa/docker-windows-v1.0.1/`，不納入版本庫或發行包。

## 發版輸出

完整單檔為 testFile/ultralight-integrated/EbookCode-Ultralight-Portable.exe。先完成實際桌面、後端及封裝驗證，再執行：

```powershell
python desktop/ultralight/release.py
```

腳本核對版本、完整 EXE 小於 100,000,000 bytes、封裝與圖示結果，產出 release/v<版本>/EbookCode-v<版本>.exe、同名 ZIP 及 release-notes.md。Release 說明取自 CHANGELOG；ZIP 含 EXE、README.txt、EPUB 規格依據、專案授權及 Ultralight 原始授權／終端使用者條款／第三方聲明。逐一核對 ZIP 中 EXE 的 SHA-256，不混入書籍、work、設定、備份或私鑰。

release/ 不加入 Git。使用者明確要求 release 才建立 tag 並上傳已核對附件。元件解壓至 EXE 旁 EbookCodeData/Ultralight，工作副本位於 work；不要在程式運作中刪除這些目錄。

## 簽章與私密資料

Ultralight 免安裝版不使用 Tauri updater 簽章，手動由 GitHub Release 下載新版。既有專案內 ~/.tauri/ 私鑰、密碼及設定繼續保持本機且排除 Git，不重建、不輸出、不放入發行包。

Windows Authenticode 程式碼簽章與更新簽章不同；未設定 Windows 憑證時，不宣稱 EXE 具有發行者簽章。

## 授權與第三方元件

本專案採用 [GNU GPL v3](../LICENSE)。第三方元件保留各自的授權與來源聲明：

| 專案 | 在本專案的用途 | 原始碼與授權保存位置 |
| --- | --- | --- |
| [taiyuuki/eb-code](https://github.com/taiyuuki/eb-code) | 本專案的原始 EPUB 編輯器 | 原始碼版本歷史與根目錄 [LICENSE](../LICENSE) |
| [SamLaio/epub223](https://github.com/SamLaio/epub223) | EPUB 2 轉 EPUB 3 與相關修復核心 | [內嵌來源](../third_party/epub223/)、[授權](../third_party/epub223/LICENSE)，並隨轉換工具封裝 |
| [EPUBCheck](https://github.com/w3c/epubcheck) | 官方 EPUB 規範檢查 | 內嵌 EPUBCheck 工具及其授權檔 |
| [Eclipse Temurin 21](https://github.com/adoptium/temurin21-binaries) | 執行 EPUBCheck 的 JRE | 內嵌 Java 執行環境及其授權檔；[專案網站](https://adoptium.net/) |
| [Python／CPython](https://github.com/python/cpython) | 執行 epub223 轉換核心 | 內嵌 Python 執行環境及其授權檔；[專案網站](https://www.python.org/) |
| [Ultralight](https://ultralig.ht/) | v1.0.0 的桌面介面引擎 | [原始授權、終端使用者條款及第三方聲明](../third_party/ultralight/)；動態 DLL 與聲明一併封裝 |
| [mkwebfont_hb-subset 0.5.0](https://crates.io/crates/mkwebfont_hb-subset/0.5.0)／[hb-subset-rs 原始碼](https://github.com/henkkuli/hb-subset-rs) | 提供 HarfBuzz 字型子集化介面 | [字型元件授權聲明](../src/assets/font-licenses.txt)，亦顯示於字型子集化視窗 |
| [HarfBuzz](https://github.com/harfbuzz/harfbuzz) | 字型子集化與排版資料處理 | 字型元件授權聲明與內嵌元件 |
| [ttf-parser](https://github.com/harfbuzz/ttf-parser) | 解析字型並驗證必要字形 | 字型元件授權聲明與內嵌元件 |

epub223 沿用並調整的轉換核心源自 [Kevin B. Hendricks／ePub3-itizer](https://github.com/kevinhendricks/ePub3-itizer)，並具有 [Sigil](https://github.com/Sigil-Ebook/Sigil) 的 plugin 開發脈絡；本程式轉換時不需啟動 Sigil。個別上游檔案仍以其原始署名與授權為準，詳見 [epub223 來源與致謝](../third_party/epub223/README.md#第三方來源與致謝)。

轉換環境另封裝以下相依套件，各套件授權檔隨內嵌 Python 套件保存：

- [lxml](https://github.com/lxml/lxml)：XML／XHTML 處理。
- [Pillow](https://github.com/python-pillow/Pillow)：圖片處理。
- [tinycss2](https://github.com/Kozea/tinycss2)：CSS 解析。
- [webencodings](https://github.com/gsnedders/python-webencodings)：網頁文字編碼處理。

## 書內智慧補全

src/editor/completion.ts 提供書內路徑、ID、CSS 類別與 EPUB 詞彙索引；completion-provider.ts 負責 Monaco、Emmet、非同步取消與組字期間保護。開書及資源結構改變時讀取工作副本，編輯時只更新受影響文字快取，提示不會儲存或修改書籍。

規格來源：[EPUB 3 結構語意詞彙](https://www.w3.org/TR/epub-ssv-11/)、[OPS 2.0.1](https://idpf.org/epub/20/spec/OPS_2.0.1_draft.htm)、[Monaco CompletionItemProvider](https://microsoft.github.io/monaco-editor/typedoc/interfaces/editor_editor_api.languages.CompletionItemProvider.html)。提示是編輯輔助，正式內容仍由 EPUBCheck 檢查。

回歸測試為 tests/completion.spec.ts、tests/completion-provider.spec.ts；桌面另測資源與錨點插入、片段佔位、復原、取消、主題與設定持續性。
