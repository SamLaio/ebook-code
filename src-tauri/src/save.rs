use crate::open::directory::format_dir;
use anyhow::Context;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::Path;
use walkdir::WalkDir;
use zip::write::FileOptions;

#[derive(Serialize, Deserialize, Clone)]
pub struct SaveOption {
    pub input_dir: String,
    pub output_dir: String,
}

pub fn save_to(input_dir: &str, output_dir: &str) -> anyhow::Result<()> {
    let full_path = format_dir(input_dir, "");
    let prefix = Path::new(&full_path);
    anyhow::ensure!(prefix.is_dir(), "書籍快取不存在：{}", prefix.display());
    let output_path = Path::new(&output_dir);
    let folder = output_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    if !folder.exists() {
        fs::create_dir_all(&folder)?;
    }

    anyhow::ensure!(
        fs::read(prefix.join("mimetype"))? == b"application/epub+zip",
        "無效的 EPUB mimetype"
    );
    anyhow::ensure!(
        !fs::canonicalize(folder)?.starts_with(fs::canonicalize(prefix)?),
        "不能儲存到書籍快取目錄內"
    );

    let option_zip = FileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .compression_level(Some(1));
    let option_store = FileOptions::default().compression_method(zip::CompressionMethod::Stored);

    let mut temporary = tempfile::NamedTempFile::new_in(folder)?;
    {
        let mut zip = zip::ZipWriter::new(temporary.as_file_mut());
        zip.start_file("mimetype", option_store)?;
        io::copy(&mut fs::File::open(prefix.join("mimetype"))?, &mut zip)?;
        for entry in WalkDir::new(prefix).sort_by_file_name() {
            let dir_entry = entry?;
            let entry_path = dir_entry.path();
            let name = entry_path.strip_prefix(prefix)?;
            let dir = name
                .to_str()
                .map(str::to_owned)
                .with_context(|| format!("{name:?} Is a Non UTF-8 Path"))?
                .replace("\\", "/");
            if name == Path::new("mimetype") {
                continue;
            }
            anyhow::ensure!(
                !dir_entry.file_type().is_symlink(),
                "快取中不能包含符號連結"
            );
            if entry_path.is_file() {
                zip.start_file(dir, option_zip)?;
                let mut f = fs::File::open(entry_path)?;
                io::copy(&mut f, &mut zip)?;
            }
        }
        zip.finish()?;
    }
    temporary.as_file().sync_all()?;
    temporary.persist(output_path)?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_cache_does_not_overwrite_existing_book() {
        let root = std::env::temp_dir().join(format!("ebcode-save-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let output = root.join("original.epub");
        fs::write(&output, b"original book").unwrap();
        let result = save_to(
            &format!("missing-{}", uuid::Uuid::new_v4()),
            output.to_str().unwrap(),
        );
        let contents = fs::read(&output).unwrap();
        fs::remove_dir_all(root).unwrap();
        assert!(result.is_err());
        assert_eq!(contents, b"original book");
    }

    #[cfg(windows)]
    #[test]
    fn read_failure_midway_preserves_original_and_removes_partial_archive() {
        use std::os::windows::fs::OpenOptionsExt;
        let book = serde_json::to_value(crate::open::create_epub(2).unwrap()).unwrap();
        let dir = book["dir"].as_str().unwrap();
        let root = tempfile::tempdir().unwrap();
        let output = root.path().join("original.epub");
        fs::write(&output, b"original book").unwrap();
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(format_dir(dir, "OEBPS/Text/Section0001.xhtml"))
            .unwrap();
        let result = save_to(dir, output.to_str().unwrap());
        drop(lock);
        crate::clean::clean_dir(dir).unwrap();
        assert!(result.is_err());
        assert_eq!(fs::read(&output).unwrap(), b"original book");
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    }

    #[test]
    fn epub_round_trip_writes_mimetype_first_and_uncompressed() {
        for version in [2, 3] {
            let book = crate::open::create_epub(version).unwrap();
            let book_data = serde_json::to_value(&book).unwrap();
            let book_dir = book_data["dir"].as_str().unwrap();
            let root =
                std::env::temp_dir().join(format!("ebcode-roundtrip-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&root).unwrap();
            let output = root.join("book.epub");
            fs::write(&output, b"old book to replace").unwrap();
            save_to(book_dir, output.to_str().unwrap()).unwrap();
            let mut archive = zip::ZipArchive::new(fs::File::open(&output).unwrap()).unwrap();
            {
                let first = archive.by_index(0).unwrap();
                assert_eq!(first.name(), "mimetype");
                assert_eq!(first.compression(), zip::CompressionMethod::Stored);
            }
            drop(archive);
            let reopened = crate::open::unzip(output.to_str().unwrap()).unwrap();
            let reopened_data = serde_json::to_value(&reopened).unwrap();
            assert!(!reopened_data["chapters"].as_array().unwrap().is_empty());
            crate::clean::clean_dir(book_dir).unwrap();
            crate::clean::clean_dir(reopened_data["dir"].as_str().unwrap()).unwrap();
            fs::remove_dir_all(root).unwrap();
        }
    }
}
