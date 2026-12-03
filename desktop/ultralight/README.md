# Ultralight 桌面宿主

Ebook Code v1.0.0 的 Windows x64 桌面入口。使用 Ultralight 2.0.0-beta.3 Free 執行 Vue／Quasar／Monaco 介面，透過程序管線連接現有 Rust 書籍處理模組；完整 EXE 不依賴 WebView2。

## 結構

- host.cpp、native.h：視窗、剪貼簿、檔案對話框、非同步要求管線及原生事件。
- server.h：只綁定 loopback 的唯讀介面服務，限制路徑位於 assets 實體目錄。
- bridge.js：前端既有 IPC／事件契約、固定位置的偏好設定及剪貼簿。
- backend.rs：23 個書籍命令；prepare.py 從 src-tauri/src 建立可編譯副本，保留書籍處理來源。
- epubcheck-launcher.cpp：以 UTF-16 JNI 呼叫官方 EPUBCheck，避免 Java 啟動器在特殊路徑下的字碼頁轉換。
- media.h、media-controls.ts：書內影音入口及 Windows Media Foundation 原生播放器，預覽 iframe 保留指令碼隔離。
- bootstrap.cpp：內嵌元件解壓、SHA-256 驗證、程序間鎖與快取修復。
- package.py、release.py：完整封裝、容量核對與版本化發行附件。
- app-icon.rc.in、app.manifest：程式圖示、版本資訊、一般權限及長路徑設定。

## 建置

建置端需要 Node.js、pnpm、Python、Rust、Visual Studio 2022 Build Tools（MSVC、Windows SDK、CMake）與 7-Zip。使用者執行 EXE 不需安裝這些工具。

從 [Ultralight 官方下載](https://ultralig.ht/download) 取得 ul-sdk-2.0.0-beta.3-win-x64-free.7z，使用準備腳本核對固定 SHA-256；原始 SDK、JDK 及解壓器快取統一放 .build-tools/ultralight/，不加入 Git。

```powershell
.\scripts\prepare-epubcheck.ps1
.\scripts\prepare-converter.ps1
.\scripts\prepare-ultralight.ps1 -SdkArchive "D:\Downloads\ul-sdk-2.0.0-beta.3-win-x64-free.7z"
.\desktop\ultralight\build.ps1 -Package
python desktop/ultralight/release.py
```

ULTRALIGHT_SDK_ROOT 與 ULTRALIGHT_JAVA_ROOT 可覆寫本機元件目錄。Java 21 使用 jlink，保留 EPUBCheck 所需的 java.desktop；不以缺少圖片檢查的極小模組集合縮小容量。

中間產物位於被 Git 忽略的 testFile/ultralight-integrated/。對外附件放 release/v<版本>/，為單一 EXE、同名 ZIP 及由 CHANGELOG 整理的 release-notes.md；正式發行另依根目錄 AGENTS.md 檢查來源、測試與授權。

## 測試

```powershell
node node_modules/vitest/vitest.mjs run
node desktop/ultralight/tests.mjs
node desktop/ultralight/bridge-test.mjs
python desktop/ultralight/backend-test.py
python desktop/ultralight/unicode-check-test.py
python desktop/ultralight/package-test.py
python desktop/ultralight/icon-test.py
```

CMake 的 CTest 包含真實 HTTP 路徑隔離與 Windows 管線測試；後者驗證非阻塞傳送、129 MiB 回應及後續要求。Rust 單元測試與實際書籍副本測試同時保留，不能僅靠橋接測試替代。

本機報告與桌面截圖保存於 testFile；未完成的乾淨 Windows、實際斷網及格式驗收須如實註明。影音使用系統 Media Foundation；原生播放器不等於完整實作 HTMLMediaElement 或 SMIL 同步。

## 第三方元件

Ultralight 動態 DLL 與原始授權、終端使用者條款及第三方聲明一併封裝，來源副本見 [third_party/ultralight](../../third_party/ultralight/)。Free SDK 的適用條件與功能限制以[官方條款](https://ultralig.ht/pricing)及隨附原始授權為準。
