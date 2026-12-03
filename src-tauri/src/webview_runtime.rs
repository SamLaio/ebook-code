#[cfg(any(feature = "embedded-webview2", test))]
use std::{
    fs,
    io::Cursor,
    path::{Path, PathBuf},
};

#[cfg(feature = "embedded-webview2")]
const VERSION: &str = "158.0.4370.45-x64";
#[cfg(feature = "embedded-webview2")]
const BUNDLE: &[u8] = include_bytes!("../resources/webview2-win64.zip");

#[cfg(any(feature = "embedded-webview2", test))]
fn install(
    root: &Path,
    version: &str,
    bundle: &[u8],
    prepare: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<PathBuf, String> {
    fs::create_dir_all(root).map_err(|e| format!("無法建立 WebView2 目錄：{e}"))?;
    // 程序間鎖隨檔案關閉釋放；異常結束後不會留下永久鎖定。
    let lock = fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(root.join("prepare.lock"))
        .map_err(|e| e.to_string())?;
    lock.lock()
        .map_err(|e| format!("無法鎖定 WebView2 準備流程：{e}"))?;
    let destination = root.join(version);
    let mut archive = zip::ZipArchive::new(Cursor::new(bundle)).map_err(|e| e.to_string())?;
    let mut entries = Vec::new();
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let path = entry
            .enclosed_name()
            .ok_or("WebView2 壓縮檔包含不安全的路徑")?
            .to_owned();
        if entry
            .unix_mode()
            .map(|m| m & 0o170000 == 0o120000)
            .unwrap_or(false)
        {
            return Err("WebView2 壓縮檔不可包含符號連結".into());
        }
        if !entry.is_dir() {
            entries.push((path, entry.size()));
        }
    }
    for required in ["msedgewebview2.exe", "msedge.dll"] {
        if !entries
            .iter()
            .any(|(path, size)| path == Path::new(required) && *size > 0)
        {
            return Err(format!("內嵌 WebView2 缺少必要元件：{required}"));
        }
    }
    let complete = |dir: &Path| {
        entries.iter().all(|(path, size)| {
            fs::metadata(dir.join(path))
                .map(|m| m.is_file() && m.len() == *size)
                .unwrap_or(false)
        })
    };
    if fs::read_to_string(destination.join("ready"))
        .ok()
        .as_deref()
        == Some(version)
        && complete(&destination)
    {
        return Ok(destination);
    }
    let stage = tempfile::tempdir_in(root).map_err(|e| e.to_string())?;
    archive
        .extract(stage.path())
        .map_err(|e| format!("WebView2 解壓失敗：{e}"))?;
    if !complete(stage.path()) {
        return Err("WebView2 解壓後的元件不完整".into());
    }
    prepare(stage.path())?;
    fs::write(stage.path().join("ready"), version).map_err(|e| e.to_string())?;
    // 先完成新副本，替換失敗時保留原本的 Runtime。
    let retired = tempfile::tempdir_in(root).map_err(|e| e.to_string())?;
    let previous = retired.path().join("previous");
    if destination.exists() {
        fs::rename(&destination, &previous)
            .map_err(|e| format!("無法替換不完整的 WebView2，請關閉其他 Ebook Code 後重試：{e}"))?;
    }
    if let Err(error) = fs::rename(stage.path(), &destination) {
        if previous.exists() {
            if fs::rename(&previous, &destination).is_err() {
                let backup = retired.into_path();
                return Err(format!(
                    "無法啟用 WebView2：{error}；原元件保留於 {}",
                    backup.display()
                ));
            }
        }
        return Err(format!("無法啟用 WebView2：{error}"));
    }
    Ok(destination)
}

pub fn configure() -> Result<(), String> {
    #[cfg(all(windows, feature = "embedded-webview2"))]
    {
        use std::os::windows::process::CommandExt;
        let root = crate::open::directory::data_root().join("WebView2");
        if matches!(root.components().next(), Some(std::path::Component::Prefix(prefix))
            if matches!(prefix.kind(), std::path::Prefix::UNC(..) | std::path::Prefix::VerbatimUNC(..)))
        {
            return Err(
                "內嵌 WebView2 不支援網路共用路徑，請將程式移至本機可寫入的資料夾。".into(),
            );
        }
        let runtime = install(&root, VERSION, BUNDLE, |stage| {
            let system_root = std::env::var_os("SystemRoot").ok_or("找不到 Windows 系統目錄")?;
            let status =
                std::process::Command::new(Path::new(&system_root).join("System32/icacls.exe"))
                    .arg(stage)
                    .args([
                        "/grant",
                        "*S-1-15-2-2:(OI)(CI)(RX)",
                        "*S-1-15-2-1:(OI)(CI)(RX)",
                    ])
                    .creation_flags(0x08000000)
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .status()
                    .map_err(|e| format!("無法設定 WebView2 的讀取權限：{e}"))?;
            if !status.success() {
                return Err(
                    "無法設定 WebView2 的 AppContainer 讀取權限，請移至本機可寫入的資料夾後重試。"
                        .into(),
                );
            }
            Ok(())
        })?;
        // 只設定本程序；Windows 支援在多執行緒程序安全地設定環境變數。
        std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", runtime);
    }
    Ok(())
}

pub fn show_error(message: &str) {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn MessageBoxW(window: isize, text: *const u16, title: *const u16, flags: u32) -> i32;
        }
        let text: Vec<u16> = format!("無法準備內嵌 WebView2。\n\n{message}\n\n請確認程式目錄可寫入且有足夠空間，再重新啟動。書籍、設定與備份不會被清除。")
            .encode_utf16().chain(Some(0)).collect();
        let title: Vec<u16> = "Ebook Code 啟動失敗"
            .encode_utf16()
            .chain(Some(0))
            .collect();
        unsafe {
            MessageBoxW(0, text.as_ptr(), title.as_ptr(), 0x10);
        }
    }
    #[cfg(not(windows))]
    eprintln!("{message}");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    fn bundle() -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, data) in [
            ("msedgewebview2.exe", "runtime"),
            ("msedge.dll", "engine"),
            ("locales/zh-TW.pak", "locale"),
        ] {
            zip.start_file(name, zip::write::FileOptions::default())
                .unwrap();
            zip.write_all(data.as_bytes()).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    #[test]
    fn extracts_once_reuses_and_repairs_missing_files() {
        let root = tempfile::tempdir().unwrap();
        let data = bundle();
        let path = install(root.path(), "test-x64", &data, |_| Ok(())).unwrap();
        assert_eq!(
            std::fs::read(path.join("locales/zh-TW.pak")).unwrap(),
            b"locale"
        );
        let modified = std::fs::metadata(path.join("msedgewebview2.exe"))
            .unwrap()
            .modified()
            .unwrap();
        install(root.path(), "test-x64", &data, |_| {
            panic!("完整快取不應重新解壓")
        })
        .unwrap();
        assert_eq!(
            std::fs::metadata(path.join("msedgewebview2.exe"))
                .unwrap()
                .modified()
                .unwrap(),
            modified
        );
        std::fs::remove_file(path.join("locales/zh-TW.pak")).unwrap();
        install(root.path(), "test-x64", &data, |_| Ok(())).unwrap();
        assert!(path.join("locales/zh-TW.pak").is_file());
    }

    #[test]
    fn failed_preparation_leaves_no_ready_runtime_and_can_retry() {
        let root = tempfile::tempdir().unwrap();
        let data = bundle();
        assert!(install(root.path(), "test-x64", &data, |_| Err(
            "權限設定失敗".into()
        ))
        .is_err());
        assert!(!root.path().join("test-x64").exists());
        assert!(install(root.path(), "test-x64", &data, |_| Ok(())).is_ok());
        assert!(install(root.path(), "bad-x64", b"broken zip", |_| Ok(())).is_err());
        assert!(!root.path().join("bad-x64").exists());
    }

    #[test]
    fn rejects_paths_outside_runtime_directory() {
        let root = tempfile::tempdir().unwrap();
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file("../escape", zip::write::FileOptions::default())
            .unwrap();
        zip.write_all(b"bad").unwrap();
        let data = zip.finish().unwrap().into_inner();
        assert!(install(root.path(), "bad-x64", &data, |_| Ok(())).is_err());
        assert!(!root.path().join("escape").exists());
    }

    #[test]
    fn parallel_launches_share_one_complete_runtime() {
        let root = tempfile::tempdir().unwrap();
        let data = bundle();
        std::thread::scope(|scope| {
            let handles: Vec<_> = (0..3)
                .map(|_| scope.spawn(|| install(root.path(), "test-x64", &data, |_| Ok(()))))
                .collect();
            for handle in handles {
                assert!(handle.join().unwrap().is_ok());
            }
        });
    }
}
