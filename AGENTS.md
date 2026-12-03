# Ebook Code 專案慣例

本檔適用於本專案的程式修改、文件維護、測試與發版。使用者當次明確指示優先於本檔。

## 專案定位

- 本專案是以 Tauri／Rust、Vue 3、Quasar、Pinia 與 Monaco 建立的 Windows EPUB 編輯器。
- 主體操作方向對齊 VS Code：資源管理、編輯分頁、快捷鍵、問題定位與可靠的未儲存狀態。
- 核心用途為編輯與修正既有 EPUB 2／3；不主動擴充 TXT 轉 EPUB 流程。
- 以 EPUB 公開規格作為檢查、修復及引用改寫依據，規則對照見 `docs/epub-rules.md`。Text、Styles、Images 等資料夾名稱是工具慣例，不是規格強制要求。

## 文件語言

- 所有自行撰寫的說明、文件與對使用者的回覆一律使用正體中文（臺灣用語），包含進度訊息、完成回覆、README、AGENTS.md、技能文件、操作說明、release notes、開發筆記及介面文字。
- 程式識別字、API、檔名與外部產品名稱可保留英文；第三方原始碼與授權聲明保留原文。
- 介面語系不得自動改寫書籍正文、檔名或語言中繼資料。

## 文件分工

- 文件分工：`README.md` 介紹產品功能、安裝及使用方式，可附專案來源、第三方致謝與授權連結；版本新增、調整、修正及遷移紀錄統一寫入根目錄 `CHANGELOG.md`。開發環境、建置、測試與簽章操作放 `docs/development.md`，不堆入 README。
- 每次版本變更同步維護 `CHANGELOG.md`；`release/v<顯示版本>/release-notes.md` 從對應版本紀錄整理為發行說明，不能以本機且被忽略的 release notes 取代版本庫內的變更紀錄。
- CHANGELOG 與 release notes 固定使用「版本、日期、新增／修改／刪除內容」格式，只記錄已完成的具體變更。已完成且提交的修改直接列入對應版本，不使用「尚未發行」「本機版本」「不代表已發布」等狀態標籤或免責敘述；測試執行紀錄、內部操作歷程及待辦事項另存適合文件，不混入版本紀錄。

## 版本

- 以 `src-tauri/tauri.conf.json` 的版本為核對基準；`package.json`、`src-tauri/Cargo.toml` 與相關 lockfile 的本套件版本必須一致。
- 目前內部版本為合法 SemVer `0.6.3+3`，介面及發行檔名顯示 `v0.6.3.3`。調整版本時同步核對顯示格式、文件及產物名稱。
- 同一版本在建立 GitHub Release 前，所有修改與重新編譯固定使用同一版號，不逐次遞增。該版 Release 發布後開始下一版時，最後一碼加 1，例如 `v0.6.3.2` → `v0.6.3.3`，內部對應 `0.6.3+2` → `0.6.3+3`。
- 是否提升版本依「EXE 產出前版本檢查」判斷；不可把內部版本直接改成四段 SemVer。

## 實作原則

- 開檔、拖曳開檔、命令列開檔、建立書籍與關閉程式共用未儲存確認流程：儲存（Y）、不儲存（N）、取消；取消回到原介面，失敗保留修改狀態。
- 檢查針對包含未儲存編輯的工作副本執行；檢查本身不儲存或修復原書。官方 EPUBCheck 與內建快速檢查應清楚區分。
- 自動修復逐項處理可確認的問題，無法修復的留下供手動定位；不以其他尚未修復的問題阻擋全部修復。
- 自動歸檔獨立於檢查，整理可判定的資源並更新 OPF 與引用；無法安全判定的資源保留原位並說明原因。
- EPUB 2 轉 EPUB 3、修復、歸檔、字型子集化等批次修改，先顯示操作說明與適用的預覽，按套用才改工作副本；保留備份與可再次開啟的還原入口，原書另按儲存才更新。
- 搬移、轉換及修復須保持正文、ID、錨點與閱讀順序；有意義的變更列入差異，不能用刪除問題內容來假裝修復成功。
- 字型子集化僅套用有效且縮小成功的結果；失敗字型保留並說明，不要求使用者提供授權文件。既有旗標忽略選項需由使用者明確選擇。
- 儲存先寫完整暫存 EPUB，成功後才替換原檔；`mimetype` 為 ZIP 第一項且不壓縮。失敗可重試且不得遺失未儲存內容。
- WebView2 提供系統版與內嵌版：系統版使用預先安裝的 Microsoft Edge WebView2 Runtime；內嵌版以 `embedded-webview2` feature 將固定版 Runtime 編入 EXE，建立介面前自動解壓到 EXE 旁 `EbookCodeData/WebView2/<Runtime版本>-x64/` 並指定載入該目錄，不要求使用者另外安裝或下載。
- 內嵌 Runtime 首次解壓須使用程序間鎖與暫存目錄，完成元件及 Windows 讀取權限檢查後才啟用；再次啟動重用完整快取，缺少或不完整時重新準備。失敗顯示正體中文提示，不刪除書籍、設定或備份，不以系統 Runtime 掩蓋內嵌版失敗。

## 測試與驗證

- 使用者原書 `testFile/杀破狼.epub` 僅作測試來源；以副本操作，可自行在 `testFile/` 建立測試素材，不覆寫或提交原書。
- 依變更執行最小且有意義的驗證；純文件不重建 EXE，純排版不增加鏡像測試。功能與資料處理變更補相應回歸驗證。
- 前端測試：`node node_modules/vitest/vitest.mjs run`；Rust 測試：`cargo test --locked --lib --manifest-path src-tauri/Cargo.toml`。
- 型別檢查：`node node_modules/typescript/bin/tsc --noEmit --skipLibCheck`；針對變更檔案執行 `node node_modules/eslint/bin/eslint.js <檔案>`，留意 `npm run lint` 會自動修改檔案。
- UI 變更須檢查實際桌面畫面、可操作範圍與主題樣式；未執行的桌面、拖曳或鍵盤驗證不能寫成已通過。
- 涉及開檔、儲存或批次修改時，驗證取消、失敗、未儲存狀態與還原；涉及書籍輸出時，以 EPUBCheck 與內容／引用比對核實結果。
- 功能與文件一併維護，發現既有說明與實作不符時依本次範圍修正，不能沿用過期敘述。
- WebView2 相關變更須分別驗證兩種版本。內嵌版驗證全新目錄首次啟動、再次啟動快取重用、缺檔修復、失敗後重試與並行解壓；以實際子程序執行路徑確認載入內嵌 Runtime。系統版驗證能使用預先安裝的 Runtime，且不帶入或解壓固定版元件。未測試未安裝 Runtime 的乾淨系統時，應明確記錄，不能把本機驗證說成乾淨系統已通過。

## Git Ignore 規則

- `node_modules/`、`.quasar/`、`dist/`、`src-tauri/target/`、`.build-tools/`、`testFile/`、`work/`、`EbookCodeData/`、建置快取與測試暫存不納入提交。
- `src-tauri/resources/epubcheck-win64.zip`、`converter-win64.zip`、`webview2-win64.zip` 為可重建產物，不提交；保留準備腳本與第三方授權。
- 專案內 `~/.tauri/` 的私鑰、密碼檔與本機簽章設定須由 `.gitignore` 排除；新增敏感檔案前先確認排除規則。
- 測試書籍、素材、報告與本機驗證紀錄集中於 `testFile/`，整個目錄排除 Git；有意加入的可公開測試 fixture 需另行確認來源與範圍。`tests/` 保留需隨原始碼維護的自動化測試程式。

## Git 操作授權

- 只有使用者在當前最新訊息明確要求 commit、push 或 release，才執行對應操作；先前回合的授權不自動延用。
- 未授權時可修改檔案、讀取 Git 狀態、建置、測試及產出本機 artifact，但不得變更 index、history、分支、tag、遠端或 GitHub release。
- `git add`、commit、push、revert、建立／切換分支、tag 及發布資產皆依各自授權範圍執行；請求撰寫慣例檔不等於授權提交。

## Commit 前檢查

1. 核對本檔及當次需求，確認差異只包含授權範圍。
2. 完成與變更相關的最小驗證，記錄未執行項目及原因；不把既有警告說成新錯誤，也不為通過檢查而降低標準。
3. 使用者可見功能、設定、版本、建置與發行流程的變更同步更新相關文件。
4. 檢查差異與空白錯誤，排除產生檔的純換行變更；確保未混入使用者其他修改。
5. 僅 stage 本次檔案，不提交私鑰、密碼、使用者 EPUB、EXE、ZIP、快取或本機 QA 紀錄。

## Push 前檢查

1. 完成 Commit 前檢查，且已獲得當次 push 授權。
2. 確認目標遠端、分支與待推送 commits，執行改動需要的前端／Rust 驗證。
3. 若含使用者可見變更，核對是否需要調整版本；已有發行產物時核對其來源、版本與 release notes。
4. 確認待推送內容不含私鑰、使用者書籍、EXE／ZIP、內嵌工具 ZIP 或其他本機產物。
5. Push 不隱含建立 tag、發布 GitHub release 或上傳資產的授權。

## EXE 產出前版本檢查

1. 核對目前來源 commit、工作目錄差異、既有 release tag 與目標版本；未提交的本機測試版須明確記錄來源與差異。
2. 若目前版本已正式發布，且其後有新程式或使用者可見變更，先同步提升版本與產物名稱，再編譯；使用者明確指定版本時依其要求處理並說明發布差異。
3. 同一已發布 commit 的重建可維持版本，但來源、版本設定、release notes 與輸出必須一致。
4. 不以不同程式內容覆蓋已正式發布的 EXE；本機未發布的測試版可依使用者指定版本更新，不能宣稱為已發布版本。
5. 編譯前核對 EPUBCheck、JRE、轉換核心與 WebView2 資源；缺少時依 `scripts/prepare-epubcheck.ps1`、`scripts/prepare-converter.ps1`、`scripts/prepare-webview2.ps1` 準備。
6. WebView2 固定版只從微軟官方來源取得，核對準備腳本中的版本、下載網址、SHA-256 及 Microsoft 簽章；保留完整元件、原始授權與第三方聲明。升級時同步更新準備腳本及 Rust 版本常數；固定版由本程式隨版更新，不宣稱自動更新。

## Release 前檢查

1. 完成 EXE 產出前版本檢查，取得當次 release 授權。
2. 確認 release notes、EXE、ZIP、版本及來源一致，正式發布前建立版本化輸出，保留既有正式產物。
3. 以同一份最新版來源與版號分別完成系統版及內嵌版 release build，逐一確認 ZIP 內 EXE 與對應已驗證 EXE 的 SHA-256 一致；不能交叉放錯產物。
4. 完成此次變更需要的雙版本桌面驗證；確認系統版的預先安裝需求、內嵌版首次解壓與再次啟動、實際 Runtime 路徑、可寫目錄、內嵌檢查／轉換工具及第三方授權說明。
5. 檢查包內不含書籍、work、個人設定、備份、簽章私鑰或 QA 暫存。README、各 ZIP 的 README.txt 與 GitHub Release 說明均須清楚對照兩種版本的檔名、下載選擇及需求：系統版需預先安裝 Microsoft Edge WebView2 Runtime；內嵌版不需另外安裝或下載，首次啟動會解壓到 EbookCodeData，需本機可寫入目錄及足夠空間。
6. GitHub release 的說明取自對應 release notes，附件為核對過的 EXE／ZIP；不得順手發布其他版本或更新遠端設定。

## Release 輸出慣例

- 僅產出 Windows x64 免安裝 EXE，不製作安裝包；每個正式版本同時提供「系統 WebView2 版」與「內嵌 WebView2 版」，使用相同程式版號。
- 系統版指令：`node node_modules/@tauri-apps/cli/tauri.js build --no-bundle`；內嵌版指令：`node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --features embedded-webview2`。
- 兩種發行版都透過 Tauri CLI 建置，不能以單獨的 `cargo build --release` 代替，以免漏掉正式版的內建頁面／自訂協定設定。桌面驗證須確認載入實際編輯器，不能僅確認 EXE 程序存在。
- 原始建置結果皆為 `src-tauri/target/release/eb-code.exe`；每次建置後立即複製為對應的 `EbookCode-v<顯示版本>-system-webview2.exe` 或 `EbookCode-v<顯示版本>-embedded-webview2.exe`，避免後一次建置覆蓋前一個產物。
- 發版產物固定保存於專案根目錄的 `release/v<顯示版本>/`，同層放 EXE、ZIP 與 `release-notes.md`。例如 `release/v0.6.3.1/release-notes.md`；不放在根目錄的版本資料夾或 `portable/`。
- `release/` 整個目錄是本機發版輸出，加入 `.gitignore`，不提交至版本庫；發布 GitHub Release 時使用對應版本的說明與附件。
- 發版目錄只保存發行檔及說明，不混入 `work/`、`EbookCodeData/` 或測試資料；桌面驗證在 `testFile/qa/` 的副本執行。
- 每版保留兩種版本各一份 EXE 與同名 ZIP，共四個下載附件；不另製作內容相同的 `-portable.zip`、`-win64.zip`。Release 說明必須以對照表列出兩種版本的用途、完整檔名與 WebView2 需求。
- 建置工具下載與解壓快取集中於 `.build-tools/`，由準備腳本重建，不混入版本資料夾。
- 每個 ZIP 根目錄包含對應 EXE、該版本的 `README.txt` 與 `EPUB規格依據.md`；內嵌版另附供啟動前閱讀的 `Microsoft-WebView2-LICENSE.html`。需要其他額外檔案時明確記錄用途。
- 內嵌版的原始微軟授權及第三方聲明保留原文；README 與發行包需註明適用條款、隱私權聲明及固定 Runtime 由本程式隨版更新。此規則適用後續所有版本。
- 開發 QA 與測試產物放 `testFile/qa/`；工作暫存放 EXE 旁 `work/`，備份、工具、WebView2 與偏好設定放 EXE 旁 `EbookCodeData/`，不依啟動工作目錄決定位置。

## 簽章設定慣例

- 使用既有專案內 `~/.tauri/myapp.key` 與 `~/.tauri/password.key`；這是專案根目錄下名稱為 `~` 的資料夾，不是使用者家目錄。
- 私鑰及密碼檔保持本機且排除 Git；不輸出其內容、不加入 ZIP、不重新產生或覆蓋既有金鑰。
- `myapp.key.pub` 是可公開公鑰；簽署更新前核對其與 `src-tauri/tauri.conf.json` 的 updater 公鑰及發佈端點是否匹配。
- `scripts/tauri-build.ts` 供需要簽署的建置讀取金鑰，使用 `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。另核對同名環境變數是否覆蓋腳本讀值，但不顯示秘密內容。
- 免安裝 `--no-bundle` 建置不要求 updater 簽章金鑰。Tauri 更新簽章不代表 Windows Authenticode 程式碼簽章；未設定憑證時不可宣稱 EXE 已通過 Windows 發行者簽署。
- 變更金鑰、公鑰或 updater 端點需使用者明確要求，不能沿用其他專案的 keystore 或上游作者私鑰。

<!-- graft:start -->
## Graft — repo context graph

This repo is indexed in `graft/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `graft map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `graft ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `graft grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `graft skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `graft callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `graft/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `graft ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `graft build` (deterministic,
no API key, $0).
<!-- graft:end -->
