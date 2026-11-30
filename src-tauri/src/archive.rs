use crate::book_check::{book_directory, snapshot};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
};

#[derive(Deserialize)]
pub struct ResourceMove {
    from: String,
    to: String,
}

pub(crate) fn safe_path(path: &str) -> Result<(), String> {
    if path.is_empty()
        || path
            .split('/')
            .any(|s| s.is_empty() || s == "." || s == ".." || s.ends_with(['.', ' ']))
        || path
            .chars()
            .any(|c| c.is_control() || "\\:<>\"|?*".contains(c))
    {
        return Err(format!("不安全的 EPUB 路徑：{path}"));
    }
    Ok(())
}

pub(crate) fn stage(
    root: &Path,
    destination: &Path,
    moves: &[ResourceMove],
    texts: &BTreeMap<String, String>,
) -> Result<(), String> {
    let files = snapshot(root)?;
    let mut mapping = BTreeMap::new();
    for item in moves {
        safe_path(&item.from)?;
        safe_path(&item.to)?;
        if item.from == "mimetype"
            || item.from.starts_with("META-INF/")
            || item.from.ends_with(".opf")
            || !files.contains_key(&item.from)
            || mapping.insert(item.from.clone(), item.to.clone()).is_some()
        {
            return Err(format!("無效的搬移來源：{}", item.from));
        }
    }
    let mut targets = BTreeSet::new();
    for path in files.keys() {
        let target = mapping.get(path).unwrap_or(path);
        safe_path(target)?;
        if !targets.insert(target.to_lowercase()) {
            return Err(format!("檔名衝突：{target}"));
        }
    }
    for path in texts.keys() {
        safe_path(path)?;
        if !targets.contains(&path.to_lowercase()) {
            return Err(format!("重寫目標不存在：{path}"));
        }
        let source = files
            .keys()
            .find(|p| mapping.get(*p).unwrap_or(*p) == path)
            .ok_or_else(|| format!("重寫目標的大小寫不符：{path}"))?;
        if files[source].is_none() {
            return Err(format!("不能將二進位資源當成文字重寫：{path}"));
        }
    }
    for path in files.keys() {
        let target = mapping.get(path).unwrap_or(path);
        let output = destination.join(target);
        fs::create_dir_all(output.parent().unwrap()).map_err(|e| e.to_string())?;
        fs::copy(root.join(path), &output).map_err(|e| e.to_string())?;
        if let Some(text) = texts.get(target) {
            fs::write(output, text).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[derive(Serialize)]
pub struct ArchiveResult {
    content: serde_json::Value,
    backup: String,
}

#[tauri::command]
pub async fn archive_resources(
    dir: String,
    moves: Vec<ResourceMove>,
    texts: BTreeMap<String, String>,
    expected: BTreeMap<String, Option<String>>,
    chapters: Vec<String>,
    operation: Option<String>,
) -> Result<ArchiveResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let original = book_directory(&dir)?;
        if snapshot(&original)? != expected { return Err("書籍已變更，請重新產生變更預覽。".into()); }
        let staged = tempfile::Builder::new().prefix("archive-").tempdir_in(crate::open::directory::cache_root()).map_err(|e| e.to_string())?;
        stage(&original, staged.path(), &moves, &texts)?;
        let files = snapshot(staged.path())?;
        if chapters.iter().any(|p| !files.contains_key(p)) { return Err("歸檔後的章節清單無效".into()); }
        let container = fs::read_to_string(staged.path().join("META-INF/container.xml")).map_err(|e| e.to_string())?;
        let backup_root = crate::open::directory::data_root().join("backups");
        fs::create_dir_all(&backup_root).map_err(|e| e.to_string())?;
        let prefix = if operation.as_deref() == Some("repair") { "before-repair" } else { "before-archive" };
        let backup = backup_root.join(format!("{prefix}-{}.epub", uuid::Uuid::new_v4()));
        crate::save::save_to(&dir, &backup.to_string_lossy()).map_err(|e| e.to_string())?;
        let next_dir = staged.path().file_name().unwrap().to_string_lossy().to_string();
        let content = serde_json::json!({ "dir": next_dir, "base_path": crate::open::directory::format_dir(&next_dir, ""), "paths": files.keys().collect::<Vec<_>>(), "chapters": chapters, "container": container, "save_path": "" });
        let _ = staged.into_path();
        Ok(ArchiveResult { content, backup: backup.to_string_lossy().to_string() })
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn staging_preserves_original_and_binary_bytes() {
        let source = tempfile::tempdir().unwrap();
        let output = tempfile::tempdir().unwrap();
        fs::write(source.path().join("a.xhtml"), "old").unwrap();
        fs::write(source.path().join("cover.png"), [0xff, 0x00]).unwrap();
        stage(
            source.path(),
            output.path(),
            &[ResourceMove {
                from: "a.xhtml".into(),
                to: "Text/a.xhtml".into(),
            }],
            &BTreeMap::from([("Text/a.xhtml".into(), "new".into())]),
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(source.path().join("a.xhtml")).unwrap(),
            "old"
        );
        assert_eq!(
            fs::read_to_string(output.path().join("Text/a.xhtml")).unwrap(),
            "new"
        );
        assert_eq!(
            fs::read(output.path().join("cover.png")).unwrap(),
            [0xff, 0x00]
        );
    }
    #[test]
    fn rejects_traversal_and_case_collisions_before_writing() {
        let source = tempfile::tempdir().unwrap();
        let output = tempfile::tempdir().unwrap();
        fs::write(source.path().join("a.xhtml"), "a").unwrap();
        fs::write(source.path().join("b.xhtml"), "b").unwrap();
        for target in ["../outside.xhtml", "B.xhtml"] {
            assert!(stage(
                source.path(),
                output.path(),
                &[ResourceMove {
                    from: "a.xhtml".into(),
                    to: target.into()
                }],
                &BTreeMap::new()
            )
            .is_err());
            assert_eq!(fs::read_dir(output.path()).unwrap().count(), 0);
        }
    }
}
