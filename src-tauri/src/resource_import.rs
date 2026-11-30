use crate::{archive::{safe_path, stage}, book_check::{book_directory, snapshot}};
use serde::Deserialize;
use std::{collections::{BTreeMap,BTreeSet}, fs, path::Path};

#[derive(Deserialize)]
pub struct ImportItem { from: String, to: String, kind: String, #[serde(default)] id: Option<String> }

fn content_properties(text: &str) -> Result<BTreeSet<String>,String> {
    use quick_xml::{events::Event,Reader};
    let mut reader=Reader::from_str(text);let mut flags=BTreeSet::new();
    loop {match reader.read_event().map_err(|e|e.to_string())? {
        Event::Start(e)|Event::Empty(e)=>{
            let name=e.local_name();let name=name.as_ref();
            if name==b"script" {flags.insert("scripted".into());}
            if name==b"svg" {flags.insert("svg".into());}
            if name==b"math" {flags.insert("mathml".into());}
            for attr in e.attributes().flatten() {
                if attr.key.as_ref().starts_with(b"on") {flags.insert("scripted".into());}
                if [b"img".as_slice(),b"audio",b"video",b"source",b"script",b"link",b"object"].contains(&name)
                    && [b"src".as_slice(),b"href",b"data",b"poster"].contains(&attr.key.as_ref())
                    && (attr.value.starts_with(b"http:")||attr.value.starts_with(b"https:")||attr.value.starts_with(b"//")) {flags.insert("remote-resources".into());}
            }
        },Event::Eof=>break,_=>()
    }}
    Ok(flags)
}

fn opf_with_properties(text: &str, flags: &BTreeMap<String,BTreeSet<String>>) -> Result<String,String> {
    use quick_xml::{events::Event,Reader,Writer};
    let mut reader=Reader::from_str(text);let mut writer=Writer::new(Vec::new());
    loop {
        let event=reader.read_event().map_err(|e|e.to_string())?;
        let empty=matches!(&event,Event::Empty(_));
        match event {
            Event::Start(e)|Event::Empty(e) if e.local_name().as_ref()==b"item" => {
                let attributes=e.attributes().flatten().map(|a|(String::from_utf8_lossy(a.key.as_ref()).into_owned(),String::from_utf8_lossy(&a.value).into_owned())).collect::<Vec<_>>();
                let id=attributes.iter().find(|(k,_)|k=="id").map(|(_,v)|v);
                let mut next=e.to_owned();
                if let Some(extra)=id.and_then(|id|flags.get(id)).filter(|f|!f.is_empty()) {
                    let mut props=extra.clone();
                    for (_,value) in attributes.iter().filter(|(k,_)|k=="properties") {props.extend(value.split_whitespace().map(str::to_owned));}
                    next.clear_attributes();
                    for (key,value) in attributes.iter().filter(|(k,_)|k!="properties") {next.push_attribute((key.as_str(),value.as_str()));}
                    let props=props.into_iter().collect::<Vec<_>>().join(" ");next.push_attribute(("properties",props.as_str()));
                }
                writer.write_event(if empty {Event::Empty(next)} else {Event::Start(next)}).map_err(|e|e.to_string())?;
            },Event::Eof=>break,other=>writer.write_event(other).map_err(|e|e.to_string())?,
        }
    }
    String::from_utf8(writer.into_inner()).map_err(|e|e.to_string())
}

fn validate_xml(text: &str, root_name: &[u8], namespace: Option<&str>) -> Result<(),String> {
    use quick_xml::{events::Event, Reader};
    let mut reader=Reader::from_str(text);
    let mut roots=0; let mut depth=0;
    loop {
        let event=reader.read_event().map_err(|e|format!("XML 格式錯誤：{e}"))?;
        let start=matches!(&event,Event::Start(_));
        match event {
            Event::Start(e) | Event::Empty(e) => {
                let attributes=e.attributes().collect::<Result<Vec<_>,_>>().map_err(|e|format!("XML 屬性錯誤：{e}"))?;
                if depth==0 {
                    roots+=1;
                    if e.name().as_ref()!=root_name {return Err("文件根元素不符合資源類型".into());}
                    if let Some(ns)=namespace {
                        let found=attributes.iter().any(|a|a.key.as_ref()==b"xmlns" && a.value.as_ref()==ns.as_bytes());
                        if !found {return Err("請匯入具有正確 XML 命名空間的 XHTML／SVG 文件；一般 HTML 請先轉成 XHTML。".into());}
                    }
                }
                if start { depth+=1; }
            }
            Event::End(_) => { if depth==0 {return Err("XML 標籤不成對".into());} depth-=1; },
            Event::Eof => break,
            _ => (),
        }
    }
    if roots!=1 || depth!=0 {return Err("XML 文件根元素或標籤不完整".into());}
    Ok(())
}

fn stage_import(root: &Path, out: &Path, opf_path: &str, opf_text: &str, items: &[ImportItem]) -> Result<(),String> {
    let files=snapshot(root)?;
    safe_path(opf_path)?;
    if !opf_path.ends_with(".opf") || files.get(opf_path).and_then(Option::as_ref).is_none() {return Err("OPF 目標無效".into());}
    validate_xml(opf_text,b"package",None)?;
    let mut names:BTreeSet<String>=files.keys().map(|p|p.to_lowercase()).collect();
    let mut flags=BTreeMap::new();
    for item in items {
        safe_path(&item.to)?;
        if item.to.starts_with("META-INF/") || item.to=="mimetype" || !names.insert(item.to.to_lowercase()) {return Err(format!("匯入目標已存在或受保護：{}",item.to));}
        if !Path::new(&item.from).is_absolute() || !Path::new(&item.from).is_file() {return Err(format!("找不到外部檔案：{}",item.from));}
        if item.kind=="html" || item.to.to_lowercase().ends_with(".svg") {
            let text=fs::read_to_string(&item.from).map_err(|_|"XHTML／SVG 請使用 UTF-8 XML 編碼".to_string())?;
            validate_xml(&text,if item.kind=="html" {b"html"} else {b"svg"},Some(if item.kind=="html" {"http://www.w3.org/1999/xhtml"} else {"http://www.w3.org/2000/svg"}))?;
            if item.kind=="html" && opf_text.contains("version=\"3.0\"") {if let Some(id)=&item.id {flags.insert(id.clone(),content_properties(&text)?);}}
        }
    }
    let opf_text=opf_with_properties(opf_text,&flags)?;
    stage(root,out,&[],&BTreeMap::from([(opf_path.into(),opf_text)]))?;
    for item in items {
        let target=out.join(&item.to);
        fs::create_dir_all(target.parent().unwrap()).map_err(|e|e.to_string())?;
        fs::copy(&item.from,target).map_err(|e|e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn import_resources(dir: String, expected: BTreeMap<String,Option<String>>, opf_path: String, opf_text: String, items: Vec<ImportItem>, chapters: Vec<String>) -> Result<serde_json::Value,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root=book_directory(&dir)?;
        if snapshot(&root)?!=expected {return Err("書籍已變更，請重新加入。".into());}
        if expected.keys().any(|p|p.eq_ignore_ascii_case("META-INF/signatures.xml")) {return Err("含數位簽章的書籍無法直接加入資源。".into());}
        if items.is_empty() {return Err("尚未選擇外部檔案".into());}
        let staged=tempfile::Builder::new().prefix("import-").tempdir_in(crate::open::directory::cache_root()).map_err(|e|e.to_string())?;
        stage_import(&root,staged.path(),&opf_path,&opf_text,&items)?;
        let files=snapshot(staged.path())?;
        if chapters.iter().any(|p|!files.contains_key(p)) {return Err("匯入後章節清單無效".into());}
        let backup_root=crate::open::directory::data_root().join("backups");fs::create_dir_all(&backup_root).map_err(|e|e.to_string())?;
        let backup=backup_root.join(format!("before-import-{}.epub",uuid::Uuid::new_v4()));
        crate::save::save_to(&dir,&backup.to_string_lossy()).map_err(|e|e.to_string())?;
        let next=staged.path().file_name().unwrap().to_string_lossy().to_string();
        let content=serde_json::json!({"dir":next,"base_path":crate::open::directory::format_dir(&next,""),"paths":files.keys().collect::<Vec<_>>(),"chapters":chapters,"container":files["META-INF/container.xml"],"save_path":""});
        let _=staged.into_path();
        Ok(serde_json::json!({"content":content,"backup":backup.to_string_lossy()}))
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn import_preserves_original_and_checks_all_sources_before_copying() {
        let root=tempfile::tempdir().unwrap();let out=tempfile::tempdir().unwrap();let external=tempfile::tempdir().unwrap();
        fs::write(root.path().join("book.opf"),"<package/>").unwrap();fs::write(external.path().join("a.png"),[1,2,3]).unwrap();
        let item=ImportItem{from:external.path().join("a.png").to_string_lossy().into(),to:"Images/a.png".into(),kind:"image".into(),id:None};
        stage_import(root.path(),out.path(),"book.opf","<package><manifest/></package>",&[item]).unwrap();
        assert_eq!(fs::read(out.path().join("Images/a.png")).unwrap(),[1,2,3]);assert!(!root.path().join("Images/a.png").exists());
        let bad=ImportItem{from:external.path().join("missing.png").to_string_lossy().into(),to:"Images/missing.png".into(),kind:"image".into(),id:None};
        assert!(stage_import(root.path(),out.path(),"book.opf","<package/>",&[bad]).is_err());
        assert_eq!(fs::read_to_string(root.path().join("book.opf")).unwrap(),"<package/>");
    }
    #[test]
    fn epub3_import_registers_script_svg_and_remote_content_properties() {
        let flags=content_properties("<html><body onclick=\"go()\"><svg/><script/><a href=\"https://example.com\">外連</a><img src=\"https://example.com/image.png\"/></body></html>").unwrap();
        assert_eq!(flags,BTreeSet::from(["scripted".into(),"svg".into(),"remote-resources".into()]));
        let opf=opf_with_properties("<package><manifest><item id=\"new\" href=\"a.xhtml\"/></manifest></package>",&BTreeMap::from([("new".into(),flags)])).unwrap();
        assert!(opf.contains("properties=\"remote-resources scripted svg\""));
    }
}
