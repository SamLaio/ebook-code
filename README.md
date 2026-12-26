# Ebook Code

EPUB 2／3 桌面編輯器，提供程式碼編輯、即時預覽、資源管理與書籍檢查，使用正體中文（臺灣用語）介面。

## 功能

- 建立、開啟與編輯 EPUB 2／3，支援拖曳及命令列開檔。
- 程式碼高亮、提示、補全、多分頁及即時預覽。
- 全書搜尋與取代，支援正規表示式；Ctrl+P 快速檢索書內檔案。
- 編輯中繼資料、封面及目錄；目錄可複選並調整順序與階層。
- 匯入圖片、XHTML、CSS、字型、音訊、視訊與指令碼等資源。
- 在游標位置或依分割標記拆分章節。
- 內建 EPUBCheck 與快速檢查，問題可直接跳到來源檔案及位置。
- 自動修復可確認的問題，其餘保留手動處理。
- 自動歸檔資源並同步更新引用。
- EPUB 2 轉 EPUB 3，以及 TTF／OTF 字型子集化。
- 批次修改前備份，提供還原入口；主題可在設定中切換。

## 安裝

提供 Windows x64 單一免安裝 EXE，使用 Ultralight 顯示介面，**不需預先安裝 Microsoft Edge WebView2 Runtime、Java、Python 或 Visual C++ Runtime**。

1. 從 [最新版本下載頁面](https://github.com/SamLaio/ebook-code/releases/latest) 下載 `EbookCode-v<版本>.exe`，或下載同名 ZIP 後解壓縮。
2. 將程式放在本機有寫入權限的資料夾，直接執行 EXE。
3. 首次啟動會自動解壓內附元件到 EXE 旁的 `EbookCodeData/Ultralight/`；後續啟動重用並驗證這些元件。

適用 Windows 10（1903 以後）／11 x64，預留約 600 MB 可用空間供首次解壓；書籍工作副本與備份需要額外空間。不要直接在 ZIP 或網路共用資料夾內執行。

影音預覽使用 Windows 內建 Media Foundation，支援情況依系統媒體功能與編碼而定；Windows N 等缺少媒體功能的版本需先具備該功能。Ultralight 與其他元件保留各自的[授權聲明](third_party/ultralight/NOTICES.md)。

## 使用

### 開啟、新建與儲存

點工具列資料夾圖示或拖入一個 EPUB 即可開啟。空白文件圖示預設建立 EPUB 3，旁邊箭頭可選 EPUB 2／3。

也可以由命令列開檔，含空白的路徑請加引號：

```powershell
.\EbookCode-v1.0.2.exe "D:\Books\我的書籍.epub"
```

編輯後按 Ctrl+S 儲存。切換書籍或關閉時，如有未儲存內容，可按 **Y** 儲存、**N** 不儲存、**取消／Esc** 返回編輯。儲存失敗時會保留目前內容。

### 編輯與管理檔案

在資源側欄開啟檔案，於編輯器修改並查看預覽。工具列彎箭頭可復原／重做目前文字編輯。展開預覽後，可並排檢視程式碼與排版：

![資源側欄、章節程式碼與即時預覽並排顯示](docs/screenshots/editor-preview-v1.png)

長段落超出編輯區時，在「檢視」或左側齒輪設定勾選「自動斷行」。編輯器會依目前寬度折行，重新開啟程式也會沿用設定。這只影響畫面，不會在原始碼插入換行符號。

預覽會依書中 CSS 的 `writing-mode` 和 `text-orientation` 顯示直排、橫排及混排文字。直排中文預設正立，指定 `sideways` 的文字保留側轉。預覽不會改寫書內的 XHTML 或 CSS。

按 Ctrl+P 輸入檔名或路徑，直接檢索目前 EPUB 內的檔案；使用方向鍵選擇、Enter 或滑鼠開啟、Esc 關閉：

![Ctrl+P 輸入 chapter，列出書內符合的章節檔案](docs/screenshots/quick-open-v1.png)

「新增檔案」可瀏覽並複選外部資源。同名檔案會加編號；XHTML 引用的 CSS、圖片與字型須另外加入。部分非核心格式需指定替代資源，音訊與視訊的播放支援依閱讀器而定。

章節預覽上方會列出書內的影音入口，點選後使用獨立的原生播放器預覽，可播放、暫停及前後跳轉。

目錄編輯可使用核取方塊或 Ctrl／Shift 複選，再執行上移、下移、進一層或退一層。主題、縮排與字型大小可由「檢視」選單或左側齒輪設定調整，兩處數值同步。

### 書內智慧補全

編輯 XHTML／CSS 時，自動提示適用的標籤、屬性、CSS 屬性與值；`href`、`src`、CSS `url()` 與 `@import` 可選書內資源並填入相對路徑。輸入 `#` 可選目前文件或指定章節的實際 ID；`class` 會列出目前文件及連結 CSS（含匯入樣式）的類別。未儲存的修改也會納入提示，全程在本機運作。

- **Ctrl+Space** 手動提示，方向鍵選擇，**Tab／Enter** 套用，**Esc** 關閉。
- 設定中可關閉自動提示，手動提示仍可使用；快捷鍵可改為 **Alt+/** 或 **Ctrl+Shift+Space**，避開輸入法衝突。
- EPUB 3 的 `epub:type` 提供結構語意詞彙；提示依 EPUB 2／3 過濾，一般正文及中文組字期間不自動彈出。
- 輸入 `<epub-image` 或 `<epub-link` 可插入圖片或連結片段；在段落之間輸入 `<epub-footnote` 可插入註腳與返回連結，避開目前文件已使用的 ID。按 Tab 依序填寫片段欄位。

### 拆分章節

- 直接拆分：將游標放在拆分位置，按「在游標處拆成前後兩個章節檔案」。
- 多處拆分：先用「插入分割標記」標出位置，再按「依分割標記拆成多個章節檔案」。

### 檢查、修復與歸檔

按 F7 執行官方 EPUBCheck，或選擇「快速檢查」執行內建規則。問題面板可篩選錯誤與警告，點選問題會跳至對應檔案、行與列。檢查包含目前未儲存的編輯；修改後需重新檢查。

下圖使用示範書籍刻意保留的失效錨點；點選問題後，編輯器直接定位到來源檔案的第 16 行：

![EPUBCheck 列出失效錨點，點選後定位到章節來源行](docs/screenshots/book-check-v1.png)

「安全自動修復」會顯示可套用的差異，修復可確認項目，剩餘問題留在面板供手動處理。「自動歸檔資源」則獨立整理可判定的資源，不會因其他內容錯誤而阻擋全部歸檔。

### 轉換與字型子集化

工具列「2→3」可將 EPUB 2 轉為 EPUB 3，開啟說明視窗後，按套用才開始轉換；完成後可檢視差異並還原。

字型子集化依目前書內文字縮小 TTF／OTF，只套用有效且縮小成功的結果。不支援的字型會保留並說明原因；之後新增文字可能需要重新匯入完整字型。

這些批次操作會先備份，再修改工作副本，完成後執行 EPUBCheck；需另按儲存才更新原 EPUB。

### 快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| Ctrl+S | 儲存書籍 |
| Ctrl+P | 快速檢索書內檔案 |
| Ctrl+W | 關閉目前分頁 |
| Ctrl+Page Up／Ctrl+Page Down | 向左／向右切換分頁（可循環） |
| Ctrl+Z／Ctrl+Y | 目前文字編輯器的復原／重做 |
| F7 | 執行 EPUBCheck |
| Ctrl+Shift+M | 開啟／關閉問題面板 |
| Y／N／Esc | 未儲存提示中的儲存／不儲存／取消 |

### 設定與備份

程式會在 EXE 旁建立 `work/` 暫存目錄及 `EbookCodeData/` 資料目錄，後者保存設定、工具與操作前備份。移動程式時一併帶走 `EbookCodeData/` 即可保留設定與備份。`work/` 可能包含未儲存內容，請勿在程式執行時清除。

版本變更見 [CHANGELOG](CHANGELOG.md)；開發與建置見 [開發說明](docs/development.md)，檢查規範見 [EPUB 公開規格依據](docs/epub-rules.md)。

## 專案來源與致謝

- 原始編輯器：[taiyuuki/eb-code](https://github.com/taiyuuki/eb-code)。
- EPUB 轉換核心：[SamLaio/epub223](https://github.com/SamLaio/epub223)，其上游來源包含 [ePub3-itizer](https://github.com/kevinhendricks/ePub3-itizer) 與 [Sigil](https://github.com/Sigil-Ebook/Sigil)。
- 檢查與執行環境：[EPUBCheck](https://github.com/w3c/epubcheck)、[Eclipse Temurin JRE](https://github.com/adoptium/temurin21-binaries)、[Python／CPython](https://github.com/python/cpython)。
- 介面執行環境：[Ultralight](https://ultralig.ht/)，使用 Free SDK 2.0.0-beta.3，保留[授權](third_party/ultralight/LICENSE.txt)、[終端使用者條款](third_party/ultralight/EULA.txt)與[第三方聲明](third_party/ultralight/NOTICES.md)。
- 單檔解壓：[7-Zip／LZMA SDK](https://github.com/ip7z/7zip)，相關聲明保留於隨附元件中。
- 字型處理：[mkwebfont_hb-subset](https://crates.io/crates/mkwebfont_hb-subset/0.5.0)（[原始碼](https://github.com/henkkuli/hb-subset-rs)）、[HarfBuzz](https://github.com/harfbuzz/harfbuzz)、[ttf-parser](https://github.com/harfbuzz/ttf-parser)。
- 轉換相依套件：[lxml](https://github.com/lxml/lxml)、[Pillow](https://github.com/python-pillow/Pillow)、[tinycss2](https://github.com/Kozea/tinycss2)、[webencodings](https://github.com/gsnedders/python-webencodings)。

本專案採用 [GNU GPL v3](LICENSE)；第三方元件保留各自的署名與授權聲明，保存位置見 [第三方元件說明](docs/development.md#授權與第三方元件)。
