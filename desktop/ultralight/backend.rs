use serde_json::{Value,json};
use std::io::{self,BufRead,Write};
use serde::de::DeserializeOwned;
use warp::Filter;
static PREVIEW_PORT:std::sync::atomic::AtomicU16=std::sync::atomic::AtomicU16::new(0);

fn arg<T:DeserializeOwned>(args:&Value,key:&str)->Result<T,String>{
    let mut camel=String::new();let mut upper=false;
    for c in key.chars(){if c=='_'{upper=true;}else if upper{camel.push(c.to_ascii_uppercase());upper=false;}else{camel.push(c);}}
    serde_json::from_value(args.get(key).or_else(||args.get(&camel)).cloned().unwrap_or(Value::Null)).map_err(|e|format!("參數 {key}：{e}"))
}
fn event<T:serde::Serialize>(name:&str,error:&str,result:Result<T,String>)->Result<Value,String>{
    Ok(match result{Ok(payload)=>json!({"event":name,"payload":payload,"data":null}),Err(payload)=>json!({"event":error,"payload":payload,"data":null})})
}
async fn dispatch(command:&str,a:&Value)->Result<Value,String>{
    let data=match command{
        "get_port"=>json!(PREVIEW_PORT.load(std::sync::atomic::Ordering::Relaxed)),
        "open_epub_on_setup"=>return event("setup","setup-error",std::env::args().nth(1).ok_or_else(||"0".into()).and_then(|p|open::unzip(&p).map_err(|e|e.to_string()))),
        "open_epub"=>return event("epub-opened","epub-open-error",open::unzip(&arg::<String>(a,"path")?).map_err(|e|e.to_string())),
        "create"=>return event("epub-created","epub-create-error",open::create_epub(arg(a,"version")?).map_err(|e|e.to_string())),
        "get_text"=>return event("get-text","get-text-error",read::read_file(arg(a,"text_directory")?)),
        "clean_cache"=>return event("cleaned","clean-error",clean::clean_dir(&arg::<String>(a,"dir")?).map_err(|e|e.to_string())),
        "copy_file"=>return event("file-copied","file-copy-error",copy::copy_to(arg(a,"copy_option")?).map_err(|e|e.to_string())),
        "remove_file"=>return event("file-removed","file-remove-error",remove::remove(arg(a,"remove_option")?).map_err(|e|e.to_string())),
        "rename_file"=>return event("file-renamed","file-rename-error",rename::rename_to(arg(a,"rename_option")?).map_err(|e|e.to_string())),
        "save_epub"=>{let option:save::SaveOption=arg(a,"save_option")?;return event("epub-saved","epub-save-error",save::save_to(&option.input_dir,&option.output_dir).map(|_|option.output_dir).map_err(|e|e.to_string()));},
        "find"=>return event("searched","search-error",searcher::search(arg(a,"search_option")?).map_err(|e|e.to_string())),
        "replace"=>return event("replaced","replace-error",searcher::replace_file(arg(a,"replace_option")?).map_err(|e|e.to_string())),
        "write_text"=>return event("text-written","text-write-error",write::write_to_cache(arg(a,"text_contents")?).map_err(|e|e.to_string())),
        "gen_contents"=>return event("gen-contents","gen-contents-error",contents::replace_ids(arg(a,"gen_contents_option")?).map_err(|e|e.to_string())),
        "book_snapshot"=>serde_json::to_value(book_check::book_snapshot(arg(a,"dir")?).await?).map_err(|e|e.to_string())?,
        "book_paths"=>serde_json::to_value(book_check::book_paths(arg(a,"dir")?).await?).map_err(|e|e.to_string())?,
        "epubcheck_book"=>serde_json::to_value(epubcheck::epubcheck_book(arg(a,"dir")?).await?).map_err(|e|e.to_string())?,
        "archive_resources"=>serde_json::to_value(archive::archive_resources(arg(a,"dir")?,arg(a,"moves")?,arg(a,"texts")?,arg(a,"expected")?,arg(a,"chapters")?,arg(a,"operation")?).await?).map_err(|e|e.to_string())?,
        "subset_fonts"=>font_subset::subset_fonts(arg(a,"dir")?,arg(a,"expected")?,arg(a,"text")?,arg(a,"chapters")?,arg(a,"apply")?,arg(a,"ignore_flags")?).await?,
        "preview_conversion"=>converter::preview_conversion(arg(a,"dir")?,arg(a,"expected")?).await?,
        "apply_conversion"=>converter::apply_conversion(arg(a,"token")?).await?,
        "discard_conversion"=>{converter::discard_conversion(arg(a,"token")?).await?;Value::Null},
        "import_resources"=>resource_import::import_resources(arg(a,"dir")?,arg(a,"expected")?,arg(a,"opf_path")?,arg(a,"opf_text")?,arg(a,"items")?,arg(a,"chapters")?).await?,
        _=>return Err(format!("未支援的命令：{command}")),
    };
    Ok(json!({"data":data}))
}
#[tokio::main]
async fn main(){
    let root=std::env::current_exe().unwrap().parent().unwrap().to_path_buf();
    std::env::set_current_dir(&root).unwrap();
    std::fs::create_dir_all(open::directory::cache_root()).unwrap();
    let files=warp::path("static").and(warp::fs::dir(open::directory::cache_root())).with(warp::reply::with::header("X-Content-Type-Options","nosniff"));
    let (address,server)=warp::serve(files).bind_ephemeral(([127,0,0,1],0));
    PREVIEW_PORT.store(address.port(),std::sync::atomic::Ordering::Relaxed);
    tokio::spawn(server);
    let stdin=io::stdin();let mut stdout=io::stdout();
    for line in stdin.lock().lines(){
        let line=match line{Ok(s)=>s,Err(_)=>break};
        let response=match serde_json::from_str::<Value>(&line){
            Ok(v)=>match dispatch(v["command"].as_str().unwrap_or(""),&v["args"]).await{
                Ok(result)=>json!({"id":v["id"],"ok":true,"result":result}),
                Err(error)=>json!({"id":v["id"],"ok":false,"error":error}),
            },Err(e)=>json!({"id":null,"ok":false,"error":e.to_string()}),
        };
        if writeln!(stdout,"{}",response).and_then(|_|stdout.flush()).is_err(){break;}
    }
}
