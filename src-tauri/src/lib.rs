// Learn more about Tauri commands at https://tauri.app/v1/guides/features/command
use lazy_static::lazy_static;
use open::EpubContent;
use std::env::args;
use std::path::{Path, PathBuf};
use tauri::Manager;
use tokio::sync::mpsc::{channel, Receiver, Sender};
use warp::Filter;

mod archive;
mod async_proc;
mod book_check;
mod clean;
mod command;
mod contents;
mod converter;
mod resource_import;
mod copy;
mod epubcheck;
mod font_subset;
mod open;
mod read;
mod remove;
mod rename;
mod save;
mod searcher;
mod send;
mod write;
mod webview_runtime;

use read::TextDirectory;

use async_proc::AsyncProcInputTx;

pub enum Input {
    Setup(()),
    Read(TextDirectory),
    Open(String),
    Create(usize),
    Clean(String),
    Copy(copy::CopyOption),
    Remove(remove::RemoveOption),
    Rename(rename::RenameOption),
    Save(save::SaveOption),
    Search(searcher::SearchOption),
    Replace(searcher::ReplaceOption),
    Write(write::TextContents),
    GenContents(contents::GenContentsOption),
}

pub type OutputResult<T> = Result<T, String>;

pub enum Output {
    Setup(OutputResult<EpubContent>),
    Read(OutputResult<[String; 3]>),
    Open(OutputResult<EpubContent>),
    Create(OutputResult<EpubContent>),
    Clean(OutputResult<()>),
    Copy(OutputResult<()>),
    Remove(OutputResult<()>),
    Rename(OutputResult<()>),
    Save(OutputResult<String>),
    Search(OutputResult<Vec<(String, Vec<searcher::SearchResult>)>>),
    Replace(OutputResult<()>),
    Write(OutputResult<()>),
    GenContents(OutputResult<()>),
}

fn open_from_args() -> Result<EpubContent, String> {
    if let Some(path) = args().nth(1) {
        open::unzip(path.as_str()).map_err(move |_| path)
    } else {
        Err("0".to_string())
    }
}

struct PreviewPort(u16);

lazy_static! {
    static ref FOLDER: PathBuf = open::directory::cache_root();
}

#[tauri::command]
fn get_port(app_handle: tauri::AppHandle, port: tauri::State<'_, PreviewPort>) -> u16 {
    app_handle.emit("port", port.0).unwrap();
    port.0
}

async fn async_process_model(
    mut input_rx: Receiver<Input>,
    output_tx: Sender<Output>,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    while let Some(input) = input_rx.recv().await {
        let output = match input {
            Input::Setup(_) => Output::Setup(open_from_args()),
            Input::Read(text_directory) => Output::Read(read::read_file(text_directory)),
            Input::Open(path) => match open::unzip(&path) {
                Ok(epub_content) => Output::Open(Ok(epub_content)),
                Err(e) => Output::Open(Err(e.to_string())),
            },
            Input::Create(version) => open::create_epub(version)
                .map(|epub_content| Output::Create(Ok(epub_content)))
                .unwrap_or_else(|e| Output::Create(Err(e.to_string()))),
            Input::Clean(dir) => clean::clean_dir(&dir)
                .map(|_| Output::Clean(Ok(())))
                .unwrap_or_else(|e| Output::Clean(Err(e.to_string()))),
            Input::Copy(copy_option) => copy::copy_to(copy_option)
                .map(|_| Output::Copy(Ok(())))
                .unwrap_or_else(|e| Output::Copy(Err(e.to_string()))),
            Input::Remove(remove_option) => remove::remove(remove_option)
                .map(|_| Output::Remove(Ok(())))
                .unwrap_or_else(|e| Output::Remove(Err(e.to_string()))),
            Input::Rename(rename_option) => rename::rename_to(rename_option)
                .map(|_| Output::Rename(Ok(())))
                .unwrap_or_else(|e| Output::Rename(Err(e.to_string()))),
            Input::Save(save_options) => {
                save::save_to(&save_options.input_dir, &save_options.output_dir)
                    .map(|_| Output::Save(Ok(save_options.output_dir.clone())))
                    .unwrap_or_else(|e| Output::Save(Err(e.to_string())))
            }
            Input::Search(search_options) => searcher::search(search_options)
                .map(|result| Output::Search(Ok(result)))
                .unwrap_or_else(|e| Output::Search(Err(e.to_string()))),
            Input::Replace(replace_options) => searcher::replace_file(replace_options)
                .map(|result| Output::Replace(Ok(result)))
                .unwrap_or_else(|e| Output::Replace(Err(e.to_string()))),
            Input::Write(text_contents) => write::write_to_cache(text_contents)
                .map(|_| Output::Write(Ok(())))
                .unwrap_or_else(|e| Output::Write(Err(e.to_string()))),
            Input::GenContents(gen_contents_option) => contents::replace_ids(gen_contents_option)
                .map(|_| Output::GenContents(Ok(())))
                .unwrap_or_else(|e| Output::GenContents(Err(e.to_string()))),
        };
        output_tx.send(output).await?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if let Err(error) = webview_runtime::configure() {
        webview_runtime::show_error(&error);
        return;
    }
    let (async_proc_input_tx, async_proc_input_rx) = channel::<Input>(1);
    let (async_proc_output_tx, mut async_proc_output_rx) = channel(1);

    let data_root = open::directory::data_root();
    std::fs::create_dir_all(&*FOLDER)
        .expect("無法建立 EXE 旁的 work 資料夾，請將程式移至可寫入的資料夾");
    let mut context = tauri::generate_context!();
    let window_config = context.config_mut().app.windows.remove(0);

    tauri::Builder::default()
        .manage(AsyncProcInputTx::new(async_proc_input_tx))
        .setup(move |app| {
            let api = warp::path("static")
                .and(warp::fs::dir(FOLDER.as_ref() as &Path))
                .or(warp::any().map(|| "暫無預覽".to_string()));
            let (address, server) = warp::serve(api).try_bind_ephemeral(([127, 0, 0, 1], 0))?;
            app.manage(PreviewPort(address.port()));
            tauri::async_runtime::spawn(server);
            app.asset_protocol_scope().allow_directory(&*FOLDER, true)?;
            tauri::WebviewWindowBuilder::from_config(app, &window_config)?
                .data_directory(data_root.join("webview"))
                .build()?;
            let app_handle = app.handle().clone();

            // 异步线程
            tauri::async_runtime::spawn(async move {
                async_process_model(async_proc_input_rx, async_proc_output_tx).await
            });

            tauri::async_runtime::spawn(async move {
                while let Some(output) = async_proc_output_rx.recv().await {
                    send::rs2js(output, &app_handle);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_port,
            book_check::book_snapshot,
            book_check::book_paths,
            epubcheck::epubcheck_book,
            archive::archive_resources,
            font_subset::subset_fonts,
            converter::preview_conversion,
            converter::apply_conversion,
            converter::discard_conversion,
            resource_import::import_resources,
            command::open_epub_on_setup,
            command::open_epub,
            command::create,
            command::get_text,
            command::write_text,
            command::clean_cache,
            command::save_epub,
            command::remove_file,
            command::copy_file,
            command::rename_file,
            command::find,
            command::replace,
            command::gen_contents,
        ])
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_filename(
                    open::directory::data_root()
                        .join("window-state.json")
                        .to_string_lossy()
                        .into_owned(),
                )
                .build(),
        )
        .run(context)
        .expect("error while running tauri application");
}
