use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

pub(crate) fn book_directory(dir: &str) -> Result<PathBuf, String> {
    if dir.is_empty() || dir == "." || dir == ".." || dir.contains(['/', '\\', ':']) {
        return Err("無效的書籍快取目錄".into());
    }
    let root = crate::open::directory::cache_root();
    let book = root.join(dir);
    let resolved = book.canonicalize().map_err(|e| e.to_string())?;
    let cache = root.canonicalize().map_err(|e| e.to_string())?;
    if resolved.parent() != Some(cache.as_path()) {
        return Err("書籍目錄超出快取範圍".into());
    }
    Ok(resolved)
}

pub(crate) fn snapshot(root: &Path) -> Result<BTreeMap<String, Option<String>>, String> {
    let mut files = BTreeMap::new();
    for entry in walkdir::WalkDir::new(root).follow_links(false) {
        let entry = entry.map_err(|e| e.to_string())?;
        if entry.file_type().is_symlink() {
            return Err("書籍內含符號連結，無法檢查".into());
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let relative = path
            .strip_prefix(root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        let text = if relative == "mimetype"
            || [
                "opf", "ncx", "xml", "xhtml", "html", "htm", "svg", "css", "smil",
            ]
            .contains(&ext.as_str())
        {
            Some(std::fs::read_to_string(path).map_err(|e| format!("無法讀取 {relative}：{e}"))?)
        } else {
            None
        };
        files.insert(relative, text);
    }
    Ok(files)
}

#[tauri::command]
pub async fn book_snapshot(dir: String) -> Result<BTreeMap<String, Option<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || snapshot(&book_directory(&dir)?))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_includes_unlisted_files_and_binary_names_without_writing() {
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir(root.path().join("Text")).unwrap();
        std::fs::write(root.path().join("Text/orphan.xhtml"), "<html/>").unwrap();
        std::fs::write(root.path().join("cover.png"), [0xff, 0x00]).unwrap();
        let files = snapshot(root.path()).unwrap();
        assert_eq!(files["Text/orphan.xhtml"].as_deref(), Some("<html/>"));
        assert_eq!(files["cover.png"], None);
        assert_eq!(
            std::fs::read(root.path().join("cover.png")).unwrap(),
            [0xff, 0x00]
        );
    }

    #[test]
    fn rejects_paths_outside_a_single_book_directory() {
        for dir in ["", "..", "../book", "D:/book", "book/child", "book\\child"] {
            assert!(book_directory(dir).is_err(), "accepted {dir}");
        }
    }
}
