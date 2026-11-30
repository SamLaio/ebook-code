use std::path::PathBuf;

pub fn data_root() -> PathBuf {
    std::env::current_exe()
        .expect("無法獲取程式路徑")
        .parent()
        .expect("無法獲取程式目錄")
        .join("EbookCodeData")
}

pub fn cache_root() -> PathBuf {
    data_root().join(".EBCode").join("cache")
}

pub fn format_dir(dir: &str, path: &str) -> String {
    format!(
        "{}{separator}{dir}{separator}{path}",
        cache_root().display(),
        separator = std::path::MAIN_SEPARATOR,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_is_beside_executable_regardless_of_working_directory() {
        let executable = std::env::current_exe().unwrap();
        let expected = executable
            .parent()
            .unwrap()
            .join("EbookCodeData/.EBCode/cache/book/Text/a.xhtml");
        assert_eq!(PathBuf::from(format_dir("book", "Text/a.xhtml")), expected);
    }

    #[test]
    fn reads_and_writes_empty_content_in_portable_cache() {
        let dir = format!("test-{}", uuid::Uuid::new_v4());
        let text = serde_json::from_value(serde_json::json!({
            "dir": dir, "path": "Text/empty.xhtml", "content": ""
        }))
        .unwrap();
        crate::write::write_to_cache(text).unwrap();
        let location = serde_json::from_value(serde_json::json!({
            "dir": dir, "path": "Text/empty.xhtml"
        }))
        .unwrap();
        let result = crate::read::read_file(location).unwrap();
        crate::clean::clean_dir(&dir).unwrap();
        assert_eq!(result[0], "");
        assert_eq!(result[2], format_dir(&dir, "Text/empty.xhtml"));
    }
}
