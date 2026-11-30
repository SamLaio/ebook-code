# EPUB 檢查與歸檔的公開規格依據

判定依據是 [W3C EPUB 3.3 Recommendation](https://www.w3.org/TR/epub-33/) 與 [IDPF OPF 2.0.1 Recommended Specification](https://idpf.org/epub/20/spec/OPF_2.0.1_draft.htm)。Calibre 只作為問題清單與點選定位的操作參考。

## 內建檢查的範圍

| 規則 | 公開規格章節 | 本工具的處理 |
| --- | --- | --- |
| XML 格式與 ID | EPUB 3.3 §3.9、XML 1.0 | 原生 XML parser 檢查格式；檢查文件內重複 ID |
| 容器與 mimetype | EPUB 3.3 §4.2、§4.3.3 | container 的 OPF 路徑與 mimetype 內容；儲存時固定第一個 ZIP 項目且不壓縮 |
| 必要中繼資料 | EPUB 3.3 §5.4、§5.5.3、§5.5.5；OPF 2.0.1 §2.1、§2.2 | 識別碼、書名、語言及 unique-identifier；EPUB 3 必須有一個有效 UTC dcterms:modified |
| manifest | EPUB 3.3 §5.6；OPF 2.0.1 §2.3 | ID、資源存在性、media-type 與重複的已解析資源路徑 |
| 閱讀順序 | EPUB 3.3 §5.7、§3.5.1；OPF 2.0.1 §2.4 | 資源 ID 必須存在、不得重複、至少一個 linear 項目；外來格式須有內容後備資源 |
| 導覽 | EPUB 3.3 §7；OPF 2.0.1 §2.4.1 | EPUB 3 的 nav 與 toc；EPUB 2 的 spine toc 與 NCX |
| 連結與錨點 | EPUB 3.3 §4.2.5、§5.2、§7 | 解析相對路徑與百分比編碼後檢查本機資源及 ID，保留外部網址 |

未列入 manifest 的檔案暫列建議警告：僅靠檔名不足以判定是否為規格要求列入的 publication resource，不會自動刪除。

以上是「快速檢查」的部分規則，尚未涵蓋完整 XML schema、所有命名空間與詞彙限制、CSS／HTML 內容模型、無障礙、所有後備鏈及跨資源屬性限制、特殊 base／srcset 的完整 URL 語意及既有 ZIP 封裝的逐欄位驗證。

## 內嵌官方 EPUBCheck

F7／「檢查書籍」執行 [W3C EPUBCheck 5.4.0](https://github.com/w3c/epubcheck/releases/tag/v5.4.0)，使用官方 schema 與規則，並以 `--locale zh-TW` 產生正體中文 JSON 報告。部分底層 schema 訊息仍可能是英文。問題面板保留官方代碼、檔案、行與列；沒有檔案位置的全書問題不跳轉。完整規格檢查不等同於人工無障礙或閱讀器相容性驗證。

檢查目前工作副本：先提交已編輯內容，臨時封裝到獨立目錄，檢查後清除臨時檔，不覆寫原 EPUB。封裝會正規化 ZIP，故不代表驗證原始檔案的既有 ZIP 欄位。檢查超過兩分鐘或引擎異常會顯示未完成，不視為通過。自動歸檔獨立於檢查，不會先檢查或在套用後自動檢查；安全修復仍做快速規則預演，需要完整覆驗時按 F7。

EXE 內嵌官方 EPUBCheck 分發包與 [Eclipse Temurin](https://adoptium.net/docs/faq/) 21.0.13.1+2 Windows x64 JRE，首次使用時解壓至 `EbookCodeData/tools/epubcheck-5.4.0-temurin-21.0.13.1-2`。保留分發包的 LICENSE、NOTICE 與 Java legal 資料；EPUBCheck 為 BSD-3-Clause，Temurin 為 GPLv2 with Classpath Exception。固定版本、下載來源與 SHA-256 記錄於 `scripts/prepare-epubcheck.ps1`；Java 對應來源為 [jdk-21.0.13.1+2](https://github.com/adoptium/temurin21-binaries/releases/tag/jdk-21.0.13.1%2B2)。

## 自動歸檔的規則

EPUB 3.3 §4.2.2 允許一般書籍資源位於容器根目錄下的任意適當位置，沒有要求使用 Text、Styles、Images 等資料夾名稱。這些名稱是本工具的整理慣例，不是規格錯誤的判定條件。

- 優先依 manifest 的 media-type 分類，未列入資源清單者以已知副檔名分類；未知資源維持原位。
- 保留 OPF、nav、NCX、mimetype 與 META-INF 的位置，維持 container 指向有效；不變更 manifest ID、spine IDREF、正文與錨點。
- 依新舊來源檔案位置重寫 URL，保留 query、fragment、外部 URL 與 data URL。
- 重寫 OPF／NCX／XHTML／SVG／CSS／SMIL 的已支援引用，以及 META-INF/encryption.xml 中以容器根目錄為基準的 CipherReference URI。字型位元組與出版品識別碼不變。
- 檔名衝突時使用流水號，不覆蓋同名或僅大小寫不同的資源。這是 Windows 的保護措施；OCF 路徑本身區分大小寫。
- 不以書籍檢查結果作為歸檔門檻。遺失資源、失效錨點、重複 ID、缺少中繼資料等既有問題保留；來源移動時依新位置改寫相對 URL，維持它原本指向的位置，不猜修失效目標。
- 既有失效連結的目標路徑也保留為已佔用名稱，避免搬入不相關的同名資源而意外改變其指向。
- 數位簽章、動態腳本、無法解析的 XML、base、srcset、跳脫 CSS URL 等引用含義無法判定時，列出保留原因。因未知引用可能指向其他資源，此次資源連同依賴維持原位，不先要求修書、也不嘗試猜測搬移。無法找到 OPF 或工作檔讀寫失敗仍會回報操作錯誤。
- 先預演，再寫入全新工作副本；成功建立整理前 EPUB 備份後才切換編輯狀態。原 EPUB 檔案只有在使用者儲存時才更新。

備份位於 EXE 旁的 `EbookCodeData/backups`，可在同一本書的「書籍 → 變更前備份與還原」還原，或日後直接開啟備份 EPUB。還原會取代目前工作副本的內容。

## 安全自動修復

檢查後可按問題面板的「安全自動修復…」，先檢視逐檔文字差異，再決定是否套用。規格依據仍是上表的公開規格；[Calibre Editor](https://manual.calibre-ebook.com/en/edit.html#checking-the-book) 與本機 epub223 的 `docs/repair.md`、`epub3itizer/repair.py` 僅供修復流程與保守處理方式參考。

- 本機連結目標不存在，但大小寫不敏感比對恰有一個既有資源時，修正路徑大小寫，保留 query 與 fragment。不以相似檔名猜測遺失目標。
- EPUB 3 缺少或只有一個無效的 `dcterms:modified` 時，補上／修正為 UTC 時間；有其他修復時同步更新時間。
- EPUB 3 缺少 manifest 的 `nav` 標記，而且只有一個含 toc 結構的 XHTML 候選時，補上 `nav`，保留其他 properties。
- XHTML 的 head 內有重複空白或相同 title 時，只保留一個；不同標題及帶有 ID／其他屬性的項目保留手動處理，不刪除錨點。依據 [HTML 標題規則](https://www.w3.org/TR/html401/struct/global.html#h-7.4.2)。
- EPUB 2 的 itemref 不支援 properties，移除該屬性，保留 idref、linear 與原閱讀順序。原本的閱讀器專用 properties 提示也會移除，變更先列於差異預覽。依據 [OPF 2.0.1 itemref schema](https://idpf.org/epub/20/spec/OPF_2.0_latest.htm)。
- 字型 src 有 local() 或可用包內字型備援時，清理同一來源清單中失效的包內 URL 與 file:／res: 裝置專用路徑。保留家族名稱、字重、正文選用規則、有效候選順序及所有字型檔位元組；可能影響原先依賴裝置路徑的專用閱讀器字型表現。無有效備援的缺字型保留，不猜補、不整段刪除 @font-face。依據 [CSS Fonts 3 src 候選清單與 fallback 規則](https://www.w3.org/TR/css-fonts-3/#src-desc)。
- 不猜修重複 ID、未知錨點、無備援的遺失資源、XML 語法錯誤或有歧義的導覽。這些問題不阻擋其他可判定的修復；含 base 的文件略過，數位簽章書籍拒絕自動修復。不刪除正文、ID、包內字型或必需的引用來掩蓋缺檔。

預覽列出可修復的差異與快速規則仍能檢出的待手動問題；剩餘問題不會停用套用按鈕。套用前建立 `before-repair` EPUB 備份，修改全新工作副本，套用後自動執行官方 EPUBCheck，完整剩餘問題保留在問題面板並可點選定位。仍須儲存才會更新原 EPUB。不是所有 EPUBCheck 規則都有自動修復配方。

本機《杀破狼》副本回歸：官方 EPUBCheck 5.4.0 從 129 處錯誤降為 6 處；修復 OPF、fonts.css 與重複空白 title，保留缺少的 zdy2.ttf、zdy4.ttf 及四張圖片供手動處理。原書、所有字型檔與正文保持不變。

## EPUB 2 轉 EPUB 3

直接使用內嵌 epub223 1.12 完整核心，來源位於 `third_party/epub223`，包含其上游 ePub3-itizer 的 OPF 轉換層、XHTML／CSS／導覽與修復流程。GUI 不另寫精簡版轉換配方，也不強制先通過 EPUBCheck。規範依據為 [W3C EPUB 3.3](https://www.w3.org/TR/epub-33/)，實際規則與授權見所附核心 README。

轉換只在隔離的工作副本進行，預覽以核心實際輸出比較原始檔，包含新增／移除檔案、文字差異及二進位資源大小。核心可能整理舊式標記、修復引用與清理內容，需檢視差異再套用；不保證所有不明缺檔均能修復。套用前備份原工作內容，拒絕過期預覽，取消時清除轉換暫存；套用後自動跑官方 EPUBCheck，仍需另按儲存才會覆寫原書。此整合沒有啟用簡轉正或 Kindle 模式。

## 字型子集化

使用 HarfBuzz 的 OpenType 子集與字形閉包；保留 cmap、GSUB/GPOS 等必要排版資料。依全部文本資源（含實體、CSS Unicode escape、屬性及大小寫變體）收集 Unicode，對每個輸出驗證原字型可呈現的必要字元仍有字形，且只替換變小的 TTF／OTF。加密／混淆書籍、WOFF 及目前不支援的 AAT／Graphite／SVG 字形表保留。嵌入旗標會列出原因，使用者可明確勾選忽略，不阻擋其他可處理字型。

子集只針對目前文字，之後輸入新字或動態指令碼產生未知文字時，需重新匯入完整字型。套用前備份，其他資源不變，套用後重新檢查。


## 外部資源加入與未儲存提示

「新增檔案」可瀏覽外部檔案並複選加入，支援圖片、UTF-8 XHTML、CSS、字型、音訊、視訊、指令碼及其他支援格式。加入時建立備份與新工作副本，更新 OPF manifest；XHTML 加到閱讀順序末尾。同名資源自動加編號，不覆寫。原 EPUB 另按儲存才更新。媒體加入書籍與插入編輯游標為獨立操作。

依 EPUB 2／3 區分 MIME 與核心格式；非核心格式需選既有 XHTML 替代資源。EPUB 3 視訊依 exempt resources 處理，播放相容性仍依閱讀器。XHTML 引用的 CSS、圖片與字型須另外加入，工具不會自動搬入整個外部網站或改寫其相依路徑。

切換、新建、關閉書籍或程式時，未儲存內容先詢問「是否儲存目前的變更？」：Y 儲存後繼續、N 不儲存後繼續、取消／Esc 返回編輯。取消另存新檔或儲存失敗時，也保留目前書籍。
