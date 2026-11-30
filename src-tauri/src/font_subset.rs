use crate::book_check::{book_directory, snapshot};
use serde::Serialize;
use std::{collections::BTreeMap, fs};

#[derive(Serialize)]
struct FontResult {
    path: String,
    before: usize,
    after: usize,
    reason: String,
    flags: u16,
}

fn subset(data: &[u8], text: &str, ignore_flags: bool) -> Result<(Vec<u8>, u16), String> {
    let face = ttf_parser::Face::parse(data, 0).map_err(|_| "字型格式無法解析".to_string())?;
    let flags = face
        .raw_face()
        .table(ttf_parser::Tag::from_bytes(b"OS/2"))
        .and_then(|t| t.get(8..10))
        .map(|t| u16::from_be_bytes([t[0], t[1]]))
        .unwrap_or(0);
    if !ignore_flags && flags & 0x0302 != 0 {
        return Err(format!(
            "字型含嵌入／禁止子集化旗標（0x{flags:04X}）；可勾選忽略旗標後重試"
        ));
    }
    for tag in [b"morx", b"mort", b"Silf", b"SVG "] {
        if face
            .raw_face()
            .table(ttf_parser::Tag::from_bytes(tag))
            .is_some()
        {
            return Err("含尚未支援的 AAT／Graphite／SVG 字形表，保留原字型".into());
        }
    }
    let output = hb_subset::subset(data, text.chars()).map_err(|e| format!("子集化失敗：{e}"))?;
    let next = ttf_parser::Face::parse(&output, 0).map_err(|_| "輸出字型驗證失敗".to_string())?;
    for c in text.chars() {
        if face.glyph_index(c).is_some() && next.glyph_index(c).is_none() {
            return Err(format!("輸出遺失字形 U+{:04X}，保留原字型", c as u32));
        }
    }
    Ok((output, flags))
}

#[tauri::command]
pub async fn subset_fonts(
    dir: String,
    expected: BTreeMap<String, Option<String>>,
    text: String,
    chapters: Vec<String>,
    apply: bool,
    ignore_flags: bool,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = book_directory(&dir)?;
        let files = snapshot(&root)?;
        if files != expected { return Err("書籍已變更，請重新預覽。".into()); }
        if chapters.iter().any(|p| !files.contains_key(p)) { return Err("章節清單已變更，請重新預覽。".into()); }
        if files.keys().any(|p| p.eq_ignore_ascii_case("META-INF/signatures.xml")) { return Err("含數位簽章的書籍不能直接子集化。".into()); }
        let encrypted = root.join("META-INF/encryption.xml").exists();
        let mut report = Vec::new();
        let mut replacements = BTreeMap::new();
        for path in files.keys().filter(|p| ["ttf","otf","woff","woff2"].iter().any(|ext| p.to_lowercase().ends_with(&format!(".{ext}")))) {
            let data = fs::read(root.join(path)).map_err(|e| e.to_string())?;
            let mut row = FontResult {path:path.clone(), before:data.len(), after:data.len(), reason:String::new(), flags:0};
            if encrypted { row.reason="書籍含加密／混淆宣告，保留原字型".into(); }
            else if !path.to_lowercase().ends_with(".ttf") && !path.to_lowercase().ends_with(".otf") { row.reason="目前支援 TTF／OTF，保留此格式".into(); }
            else {
                match subset(&data, &text, ignore_flags) {
                    Ok((next,flags)) => { row.flags=flags; if next.len()<data.len() {row.after=next.len(); replacements.insert(path.clone(),next);} else {row.reason="子集不比原檔小，保留原字型".into();} }
                    Err(reason) => row.reason=reason,
                }
            }
            report.push(row);
        }
        if !apply { return Ok(serde_json::json!({"fonts":report})); }
        if replacements.is_empty() { return Err("沒有可縮小的字型。".into()); }
        let staged = tempfile::Builder::new().prefix("subset-").tempdir_in(crate::open::directory::cache_root()).map_err(|e| e.to_string())?;
        crate::archive::stage(&root,staged.path(),&[],&BTreeMap::new())?;
        for (path,data) in replacements { fs::write(staged.path().join(path),data).map_err(|e|e.to_string())?; }
        let backup_root=crate::open::directory::data_root().join("backups");
        fs::create_dir_all(&backup_root).map_err(|e|e.to_string())?;
        let backup=backup_root.join(format!("before-subset-{}.epub",uuid::Uuid::new_v4()));
        crate::save::save_to(&dir,&backup.to_string_lossy()).map_err(|e|e.to_string())?;
        let next_dir=staged.path().file_name().unwrap().to_string_lossy().to_string();
        let container=fs::read_to_string(staged.path().join("META-INF/container.xml")).map_err(|e|e.to_string())?;
        let content=serde_json::json!({"dir":next_dir,"base_path":crate::open::directory::format_dir(&next_dir,""),"paths":files.keys().collect::<Vec<_>>(),"chapters":chapters,"container":container,"save_path":""});
        let _=staged.into_path();
        Ok(serde_json::json!({"fonts":report,"content":content,"backup":backup.to_string_lossy()}))
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests {
    const FONT: &[u8] = include_bytes!("../tests/fixtures/subset-test.ttf");
    #[test]
    fn subset_preserves_cmap_and_ligatures_and_reduces_bytes() {
        let (data, _) = super::subset(FONT, "AB", false).unwrap();
        let face = ttf_parser::Face::parse(&data, 0).unwrap();
        assert!(data.len() < FONT.len());
        assert!(face.glyph_index('A').is_some());
        assert!(face.glyph_index('B').is_some());
        assert!(face.glyph_index('\u{400}').is_none());
        assert!(face
            .raw_face()
            .table(ttf_parser::Tag::from_bytes(b"GSUB"))
            .is_some());
    }
    #[test]
    fn embedding_flags_can_be_explicitly_overridden() {
        let face = ttf_parser::Face::parse(FONT, 0).unwrap();
        let offset = face
            .raw_face()
            .table_records
            .into_iter()
            .find(|r| r.tag == ttf_parser::Tag::from_bytes(b"OS/2"))
            .unwrap()
            .offset as usize;
        let mut data = FONT.to_vec();
        data[offset + 8] = 1;
        data[offset + 9] = 0;
        assert!(super::subset(&data, "AB", false).is_err());
        assert!(super::subset(&data, "AB", true).is_ok());
    }
    #[test]
    fn invalid_font_is_rejected() {
        assert!(super::subset(b"invalid", "甲", false).is_err());
    }
}
