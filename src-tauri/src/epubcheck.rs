use serde::Serialize;
use serde_json::Value;
use std::{
    fs, io,
    path::PathBuf,
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};

const BUNDLE: &[u8] = include_bytes!("../resources/epubcheck-win64.zip");
const TOOL_VERSION: &str = "epubcheck-5.4.0-temurin-21.0.13.1-2";
static INSTALL: Mutex<()> = Mutex::new(());

#[derive(Serialize)]
pub struct Problem {
    severity: String,
    code: String,
    message: String,
    path: String,
    line: u64,
    column: u64,
}

#[derive(Serialize)]
pub struct Report {
    version: String,
    problems: Vec<Problem>,
}

fn parse_report(report: Value) -> Result<Report, String> {
    let messages = report["messages"]
        .as_array()
        .ok_or("EPUBCheck 未產生有效的檢查報告")?;
    let version = report["checker"]["checkerVersion"]
        .as_str()
        .ok_or("EPUBCheck 報告缺少版本")?
        .to_owned();
    let mut problems = Vec::new();
    for message in messages {
        let severity = match message["severity"].as_str() {
            Some("FATAL" | "ERROR") => "error",
            Some("WARNING") => "warning",
            _ => continue,
        };
        let location = &message["locations"][0];
        let path = location["path"].as_str().unwrap_or("").replace('\\', "/");
        // Publication-level findings have no navigable file location.
        let path = if path.starts_with('/')
            || path.contains(':')
            || path.split('/').any(|p| p == "..")
            || path.ends_with(".epub")
        {
            String::new()
        } else {
            path
        };
        problems.push(Problem {
            severity: severity.into(),
            code: message["ID"].as_str().unwrap_or("EPUBCheck").into(),
            message: message["message"]
                .as_str()
                .unwrap_or("EPUBCheck 問題")
                .into(),
            path,
            line: location["line"].as_u64().unwrap_or(1).max(1),
            column: location["column"].as_u64().unwrap_or(1).max(1),
        });
    }
    Ok(Report { version, problems })
}

fn tools() -> Result<PathBuf, String> {
    let _lock = INSTALL.lock().map_err(|e| e.to_string())?;
    let parent = crate::open::directory::data_root().join("tools");
    let destination = parent.join(TOOL_VERSION);
    if destination.join("ready").is_file()
        && destination.join("java/bin/java.exe").is_file()
        && destination.join("epubcheck/epubcheck.jar").is_file()
    {
        return Ok(destination);
    }
    fs::create_dir_all(&parent).map_err(|e| e.to_string())?;
    let stage = tempfile::tempdir_in(&parent).map_err(|e| e.to_string())?;
    zip::ZipArchive::new(io::Cursor::new(BUNDLE))
        .map_err(|e| e.to_string())?
        .extract(stage.path())
        .map_err(|e| e.to_string())?;
    fs::write(stage.path().join("ready"), TOOL_VERSION).map_err(|e| e.to_string())?;
    // Never replace a partially installed tool directory while another instance may use it.
    if destination.exists() {
        return Err("EPUBCheck 工具目錄不完整，請將該目錄改名後重試。".into());
    }
    fs::rename(stage.path(), &destination).map_err(|e| e.to_string())?;
    Ok(destination)
}

fn check_directory(dir: &str) -> Result<Report, String> {
    let root = crate::book_check::book_directory(dir)?;
    let tools = tools()?;
    let temp =
        tempfile::tempdir_in(crate::open::directory::cache_root()).map_err(|e| e.to_string())?;
    let book = temp.path().join("check.epub");
    let report = temp.path().join("report.json");
    // Package the current work copy, including invalid/missing mimetype, without saving the user's EPUB.
    let file = fs::File::create(&book).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipWriter::new(file);
    let options =
        zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mime = root.join("mimetype");
    if mime.is_file() && !mime.is_symlink() {
        archive
            .start_file(
                "mimetype",
                options.compression_method(zip::CompressionMethod::Stored),
            )
            .map_err(|e| e.to_string())?;
        io::copy(
            &mut fs::File::open(mime).map_err(|e| e.to_string())?,
            &mut archive,
        )
        .map_err(|e| e.to_string())?;
    }
    for entry in walkdir::WalkDir::new(&root)
        .follow_links(false)
        .sort_by_file_name()
    {
        let entry = entry.map_err(|e| e.to_string())?;
        if entry.file_type().is_symlink() {
            return Err("書籍內含符號連結，無法檢查".into());
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let name = entry
            .path()
            .strip_prefix(&root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        if name == "mimetype" {
            continue;
        }
        archive
            .start_file(name, options)
            .map_err(|e| e.to_string())?;
        io::copy(
            &mut fs::File::open(entry.path()).map_err(|e| e.to_string())?,
            &mut archive,
        )
        .map_err(|e| e.to_string())?;
    }
    archive.finish().map_err(|e| e.to_string())?;
    let mut command = Command::new(tools.join("java/bin/java.exe"));
    command
        .args(["-Xmx512m", "-Dfile.encoding=UTF-8", "-jar"])
        .arg(tools.join("epubcheck/epubcheck.jar"))
        .arg(&book)
        .arg("--json")
        .arg(&report)
        .args(["--locale", "zh-TW"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for name in [
        "JAVA_TOOL_OPTIONS",
        "_JAVA_OPTIONS",
        "JDK_JAVA_OPTIONS",
        "CLASSPATH",
    ] {
        command.env_remove(name);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .spawn()
        .map_err(|e| format!("無法啟動內建 EPUBCheck：{e}"))?;
    let started = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => {
                if !matches!(status.code(), Some(0 | 1)) {
                    return Err(format!("EPUBCheck 異常結束：{status}"));
                }
                break;
            }
            None if started.elapsed() > Duration::from_secs(120) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("EPUBCheck 超過兩分鐘，已停止檢查；書籍未變更。".into());
            }
            None => std::thread::sleep(Duration::from_millis(100)),
        }
    }
    let json = fs::read_to_string(report).map_err(|e| format!("EPUBCheck 未產生報告：{e}"))?;
    parse_report(serde_json::from_str(&json).map_err(|e| e.to_string())?)
}

#[tauri::command]
pub async fn epubcheck_book(dir: String) -> Result<Report, String> {
    tauri::async_runtime::spawn_blocking(move || check_directory(&dir))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_official_report_locations_and_severity() {
        let report = serde_json::json!({"checker":{"checkerVersion":"5.4.0"},"messages":[
            {"ID":"RSC-005","severity":"ERROR","message":"格式錯誤","locations":[{"path":"OPS/a.xhtml","line":12,"column":7}]},
            {"ID":"OPF-003","severity":"WARNING","message":"建議","locations":[]},
            {"ID":"USG-001","severity":"USAGE","message":"資訊","locations":[]}
        ]});
        let result = parse_report(report).unwrap();
        assert_eq!(result.problems.len(), 2);
        assert_eq!(result.problems[0].path, "OPS/a.xhtml");
        assert_eq!(result.problems[0].line, 12);
        assert_eq!(result.problems[0].column, 7);
        assert_eq!(result.problems[1].severity, "warning");
        assert_eq!(result.problems[1].path, "");
        assert!(parse_report(serde_json::json!({})).is_err());
    }

    #[test]
    fn validates_real_book_using_embedded_engine_without_system_java() {
        let dir = format!("epubcheck-test-{}", uuid::Uuid::new_v4());
        let root = crate::open::directory::cache_root().join(&dir);
        std::fs::create_dir_all(root.join("META-INF")).unwrap();
        std::fs::write(root.join("mimetype"), "application/epub+zip").unwrap();
        std::fs::write(root.join("META-INF/container.xml"), "<container xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\" version=\"1.0\"><rootfiles><rootfile full-path=\"book.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles></container>").unwrap();
        std::fs::write(root.join("book.opf"), "<package xmlns=\"http://www.idpf.org/2007/opf\" version=\"3.0\" unique-identifier=\"uid\"><metadata/><manifest/><spine/></package>").unwrap();
        let before = std::fs::read(root.join("book.opf")).unwrap();
        let report = check_directory(&dir).unwrap();
        assert_eq!(report.version, "5.4.0");
        assert!(report
            .problems
            .iter()
            .any(|p| p.severity == "error" && p.path == "book.opf" && p.line > 0));
        assert_eq!(std::fs::read(root.join("book.opf")).unwrap(), before);
        std::fs::remove_dir_all(root).unwrap();
    }
}
