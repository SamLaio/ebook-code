use crate::book_check::{book_directory, snapshot};
use std::{
    collections::{BTreeMap, HashMap},
    fs, io,
    path::PathBuf,
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};
const BUNDLE: &[u8] = include_bytes!("../resources/converter-win64.zip");
const VERSION: &str = "epub223-1.12-python-3.13.17-v1";
type Files = BTreeMap<String, Option<String>>;
struct Preview {
    staged: tempfile::TempDir,
    original: String,
    expected: Files,
    chapters: Vec<String>,
}
lazy_static::lazy_static! {
    static ref PREVIEWS: Mutex<HashMap<String, Preview>> = Mutex::new(HashMap::new());
    static ref INSTALL: Mutex<()> = Mutex::new(());
}
fn tools() -> Result<PathBuf, String> {
    let _guard = INSTALL.lock().map_err(|e| e.to_string())?;
    let parent = crate::open::directory::data_root().join("tools");
    let destination = parent.join(VERSION);
    if destination.join("ready").is_file() {
        return Ok(destination);
    }
    fs::create_dir_all(&parent).map_err(|e| e.to_string())?;
    let staged = tempfile::tempdir_in(&parent).map_err(|e| e.to_string())?;
    zip::ZipArchive::new(io::Cursor::new(BUNDLE))
        .map_err(|e| e.to_string())?
        .extract(staged.path())
        .map_err(|e| e.to_string())?;
    fs::write(staged.path().join("ready"), VERSION).map_err(|e| e.to_string())?;
    fs::rename(staged.path(), &destination).map_err(|e| e.to_string())?;
    Ok(destination)
}
fn run(root: &std::path::Path) -> Result<Vec<String>, String> {
    let tools = tools()?;
    let job =
        tempfile::tempdir_in(crate::open::directory::cache_root()).map_err(|e| e.to_string())?;
    let report = job.path().join("report.json");
    let log = job.path().join("conversion.log");
    let stdout = fs::File::create(&log).map_err(|e| e.to_string())?;
    let stderr = stdout.try_clone().map_err(|e| e.to_string())?;
    let mut command = Command::new(tools.join("python/python.exe"));
    command
        .args(["-I", "-B", "-X", "utf8"])
        .arg(tools.join("bridge.py"))
        .arg(root)
        .arg(&report)
        .current_dir(&tools)
        .stdin(Stdio::null())
        .stdout(stdout)
        .stderr(stderr);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            if !status.success() {
                let text = fs::read_to_string(&log).unwrap_or_default();
                return Err(format!(
                    "epub223 轉換失敗：{}",
                    text.chars()
                        .rev()
                        .take(4000)
                        .collect::<String>()
                        .chars()
                        .rev()
                        .collect::<String>()
                ));
            }
            break;
        }
        if start.elapsed() > Duration::from_secs(180) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("epub223 轉換逾時，原工作內容保留。".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let report: serde_json::Value =
        serde_json::from_slice(&fs::read(report).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
    serde_json::from_value(report["chapters"].clone()).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn preview_conversion(dir: String, expected: Files) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root=book_directory(&dir)?;
        if snapshot(&root)?!=expected { return Err("書籍已變更，請重新預覽。".into()); }
        if expected.keys().any(|p|p.eq_ignore_ascii_case("META-INF/signatures.xml")) { return Err("含數位簽章的書籍無法直接轉換。".into()); }
        let staged=tempfile::Builder::new().prefix("convert-").tempdir_in(crate::open::directory::cache_root()).map_err(|e|e.to_string())?;
        crate::archive::stage(&root,staged.path(),&[],&BTreeMap::new())?;
        let chapters=run(staged.path())?;
        let files=snapshot(staged.path())?;
        let token=uuid::Uuid::new_v4().to_string();
        let mut changes=Vec::new();
        let paths:std::collections::BTreeSet<_>=expected.keys().chain(files.keys()).collect();
        for path in paths {
            let before=fs::read(root.join(path)).ok();
            let after=fs::read(staged.path().join(path)).ok();
            if before!=after { changes.push(serde_json::json!({"path":path,"before":before.as_ref().map_or(0,Vec::len),"after":after.as_ref().map_or(0,Vec::len)})); }
        }
        let result=serde_json::json!({"token":token,"files":files,"chapters":chapters,"changes":changes,"engine":"epub223 1.12"});
        let mut previews=PREVIEWS.lock().map_err(|e|e.to_string())?;
        previews.retain(|_,preview|preview.original!=dir);
        previews.insert(token,Preview{staged,original:dir,expected,chapters});
        Ok(result)
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn discard_conversion(token: String) -> Result<(), String> {
    PREVIEWS.lock().map_err(|e| e.to_string())?.remove(&token);
    Ok(())
}
#[tauri::command]
pub async fn apply_conversion(token: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let preview=PREVIEWS.lock().map_err(|e|e.to_string())?.remove(&token).ok_or("轉換預覽已失效，請重新預覽。")?;
        if snapshot(&book_directory(&preview.original)?)?!=preview.expected { return Err("書籍已變更，原內容保留，請重新預覽。".into()); }
        let files=snapshot(preview.staged.path())?;
        let backup_root=crate::open::directory::data_root().join("backups");
        fs::create_dir_all(&backup_root).map_err(|e|e.to_string())?;
        let backup=backup_root.join(format!("before-convert-{}.epub",uuid::Uuid::new_v4()));
        crate::save::save_to(&preview.original,&backup.to_string_lossy()).map_err(|e|e.to_string())?;
        let dir=preview.staged.path().file_name().unwrap().to_string_lossy().to_string();
        let content=serde_json::json!({"dir":dir,"base_path":crate::open::directory::format_dir(&dir,""),"paths":files.keys().collect::<Vec<_>>(),"chapters":preview.chapters,"container":files["META-INF/container.xml"],"save_path":""});
        let _=preview.staged.into_path();
        Ok(serde_json::json!({"content":content,"backup":backup.to_string_lossy()}))
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn bundled_core_converts_without_system_python_and_rejects_stale_apply() {
        let original = tempfile::Builder::new()
            .prefix("conversion-test-")
            .tempdir_in(crate::open::directory::cache_root())
            .unwrap();
        let dir = original
            .path()
            .file_name()
            .unwrap()
            .to_string_lossy()
            .to_string();
        crate::open::create_epub2(&dir).unwrap();
        let expected = snapshot(original.path()).unwrap();
        let result = preview_conversion(dir, expected.clone()).await.unwrap();
        assert!(result["files"]["OEBPS/ebook.opf"]
            .as_str()
            .unwrap()
            .contains("version=\"3.0\""));
        assert_eq!(snapshot(original.path()).unwrap(), expected);
        fs::write(
            original.path().join("OEBPS/Text/Section0001.xhtml"),
            "new user edit",
        )
        .unwrap();
        assert!(apply_conversion(result["token"].as_str().unwrap().into())
            .await
            .is_err());
        assert_eq!(
            fs::read_to_string(original.path().join("OEBPS/Text/Section0001.xhtml")).unwrap(),
            "new user edit"
        );
    }
}
