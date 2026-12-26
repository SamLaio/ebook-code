"""準備隔離來源；不修改 src、src-tauri、版號或正式輸出。"""
from pathlib import Path
import shutil, re, json, tomllib, subprocess, hashlib, sys, os, zipfile

repo=Path(__file__).resolve().parents[2]
experiment=Path(__file__).resolve().parent
out=repo/'testFile/ultralight-integrated'
sdk=Path(os.environ.get('ULTRALIGHT_SDK_ROOT',repo/'.build-tools/ultralight/sdk'))
java=Path(os.environ.get('ULTRALIGHT_JAVA_ROOT',repo/'.build-tools/ultralight/java'))
out.mkdir(parents=True,exist_ok=True)
ui=out/'ui'
ui.mkdir(exist_ok=True)
for name in ['src','public','plugins','patches']:
    if (repo/name).exists():shutil.copytree(repo/name,ui/name,dirs_exist_ok=True)
for name in ['package.json','quasar.config.ts','unocss.config.ts','postcss.config.cjs','tsconfig.json','index.html']:
    if (repo/name).exists():shutil.copy2(repo/name,ui/name)
if not (ui/'node_modules').exists():
    subprocess.run(['powershell','-NoProfile','-Command',f"New-Item -ItemType Junction -Path '{ui/'node_modules'}' -Target '{repo/'node_modules'}' | Out-Null"],check=True)
shiki=ui/'src/editor/shiki.ts'
text=shiki.read_text(encoding='utf-8').replace("import getWasmInlined from 'shiki/wasm'","import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'")
assert 'loadWasm: getWasmInlined' in text
shiki.write_text(text.replace('loadWasm: getWasmInlined','engine: createJavaScriptRegexEngine()'),encoding='utf-8')
layout=ui/'src/layouts/MainLayout.vue'
text=layout.read_text(encoding='utf-8')
assert "window.location.hostname !== 'tauri.localhost'" in text
text=text.replace("window.location.hostname !== 'tauri.localhost'","window.location.hostname !== 'tauri.localhost' && !Reflect.has(window, 'nativeHost')")
text=text.replace('    check_update(false)',"    if (!Reflect.has(window, 'nativeHost')) check_update(false)")
layout.write_text(text,encoding='utf-8')
titlebar=ui/'src/components/TitleBar.vue'
text=titlebar.read_text(encoding='utf-8')
# 沿用原介面控制項，將標題列空白區轉為 AppCore 原生拖曳區。
assert all(f'id="titlebar-{name}"' in text for name in ['minimize','maximize','unmaximize','close'])
text=text.replace('<style scoped>', '<style scoped>\n.titlebar { app-region: drag; }\n.titlebar > * { app-region: no-drag; }')
titlebar.write_text(text,encoding='utf-8')
preview=ui/'src/components/HtmlPreview.vue'
shutil.copy2(experiment/'vertical-preview.ts',preview.parent)
(ui/'public/vertical-preview.html').write_text("""<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'"><body></body>""",encoding='utf-8')
text=preview.read_text(encoding='utf-8')
text=text.replace('<script setup lang="ts">',"""<script setup lang="ts">
import { renderVerticalPreview } from './vertical-preview'
import { invoke_get_text } from '@/invoke'
import { notif_negative } from '@/notif'""")
text=text.replace('watch(() => preview.need_reload,', (experiment/'media-controls.ts').read_text(encoding='utf-8')+'\nwatch(() => preview.need_reload,')
text=text.replace('$iframe.value && preview.need_reload','preview.need_reload').replace('$iframe.value.src = url.value','loadNativeMedia()')
text=text.replace(':src="url"',':src="previewFrame.src"\n    @load="loadVerticalPreview"')
text=text.replace('  <iframe','''  <div v-if="nativeMedia.length" style="height: 36px; display: flex; align-items: center; overflow-x: auto; gap: 4px; padding: 0 4px;">
    <q-btn v-for="media in nativeMedia" :key="media.source" flat dense icon="play_arrow" :label="media.label" :title="media.title" @click="playNativeMedia(media.source)" />
  </div>
  <iframe
    v-if="previewFrame"
    :key="previewFrame.revision"''')
text=text.replace('style="height: calc(100% - 32px); width: 100%; background-color: #fff;"',':style="{ height: `calc(100% - ${nativeMedia.length ? 68 : 32}px)`, width: \'100%\', backgroundColor: \'#fff\', visibility: preparing ? \'hidden\' : \'visible\' }"')
assert 'sandbox="allow-same-origin"' in text and 'allow-scripts' not in text
preview.write_text(text,encoding='utf-8')

rust=out/'backend'
rust.mkdir(exist_ok=True)
src=rust/'src'
shutil.copytree(repo/'src-tauri/src',src,dirs_exist_ok=True)
shutil.copytree(repo/'src-tauri/tests',rust/'tests',dirs_exist_ok=True)
modules=['archive','book_check','clean','contents','converter','resource_import','copy','epubcheck','font_subset','open','read','remove','rename','save','searcher','write']
for file in src.rglob('*.rs'):
    text=file.read_text(encoding='utf-8').replace('#[tauri::command]','').replace('tauri::async_runtime::spawn_blocking','tokio::task::spawn_blocking')
    if file.name in ['converter.rs','epubcheck.rs']:
        text=re.sub(r'const BUNDLE: &\[u8\] = include_bytes!\([^;]+;','',text)
        # 工具以同一包內的完整目錄提供，避免再把 ZIP 重複編入後端。
        start=text.index('fn tools()')
        end=text.index('\nfn ',start+1)
        folder='converter' if file.name=='converter.rs' else 'epubcheck'
        text=text[:start]+f'''fn tools() -> Result<PathBuf,String> {{
    #[cfg(test)]
    if let Some(root)=std::env::var_os("ULTRALIGHT_TEST_ROOT") {{return Ok(PathBuf::from(root).join("tools/{folder}"));}}
    let root=std::env::current_exe().map_err(|e|e.to_string())?.parent().ok_or("缺少程式目錄")?.join("tools/{folder}");
    if !root.is_dir() {{ return Err("內附工具目錄不存在".into()); }}
    Ok(root)
}}
'''+text[end:]
        if file.name=='epubcheck.rs':
            text=text.replace('Command::new(tools.join("java/bin/java.exe"))','Command::new(tools.join("EbookCode-EPUBCheck.exe"))')
            text=text.replace('.args(["-Xmx512m", "-Dfile.encoding=UTF-8", "-jar"])\n        .arg(tools.join("epubcheck/epubcheck.jar"))','')
    file.write_text(text,encoding='utf-8')
directory=src/'open/directory.rs'
text=directory.read_text(encoding='utf-8')
text=text.replace('pub fn data_root() -> PathBuf {','pub fn data_root() -> PathBuf {\n    if let Some(root)=std::env::var_os("EBOOKCODE_PORTABLE_ROOT") { return PathBuf::from(root).join("EbookCodeData"); }')
directory.write_text(text,encoding='utf-8')
(src/'lib.rs').unlink()
manifest=tomllib.loads((repo/'src-tauri/Cargo.toml').read_text(encoding='utf-8'))
lines=['[package]','name = "ebookcode-ultralight-backend"',f'version = "{manifest["package"]["version"]}"','edition = "2021"','[dependencies]']
for name,value in manifest['dependencies'].items():
    if name.startswith('tauri'):continue
    if name=='uuid':value={'version':value,'features':['v4']}
    if isinstance(value,str):lines.append(f'{name} = {json.dumps(value)}')
    else:lines.append(f'{name} = {{ '+', '.join(f'{k} = {json.dumps(v)}' for k,v in value.items())+' }')
lines+=['[profile.release]','opt-level = "s"','lto = true','codegen-units = 1','strip = true','panic = "abort"']
(rust/'Cargo.toml').write_text('\n'.join(lines)+'\n',encoding='utf-8')
lock=(repo/'src-tauri/Cargo.lock').read_text(encoding='utf-8')
match=re.search(r'\[\[package\]\]\nname = "eb-code"\n.*?(?=\n\[\[package\]\])',lock,re.S)
assert match
entry=match.group().replace('name = "eb-code"','name = "ebookcode-ultralight-backend"')
entry=re.sub(r'^ "tauri[^\n]+\n','',entry,flags=re.M)
(rust/'Cargo.lock').write_text(lock[:match.start()]+entry+lock[match.end():],encoding='utf-8')
main=(experiment/'backend.rs').read_text(encoding='utf-8')
main='\n'.join('mod '+m+';' for m in modules)+'\n'+main
(src/'main.rs').write_text(main,encoding='utf-8')

# 可攜版元件維持上次核實的版本；SDK 與 JRE 不納入 Git。
if '--sources-only' in sys.argv:
    print(out)
    sys.exit(0)
runtime=out/'runtime'
runtime.mkdir(exist_ok=True)
crt_base=Path('C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools/VC/Redist/MSVC')
crt=next(p/'x64/Microsoft.VC143.CRT' for p in sorted(crt_base.iterdir(),reverse=True) if (p/'x64/Microsoft.VC143.CRT').is_dir())
for file in list((sdk/'bin').glob('*.dll'))+list(crt.glob('*.dll')):
    target=runtime/file.name
    if not target.exists() or hashlib.file_digest(file.open('rb'),'sha256').digest()!=hashlib.file_digest(target.open('rb'),'sha256').digest():shutil.copy2(file,target)
shutil.copytree(sdk/'resources',runtime/'assets/resources',dirs_exist_ok=True)
shutil.copytree(java,runtime/'tools/java',dirs_exist_ok=True)
shutil.copytree(repo/'.build-tools/epubcheck/epubcheck-5.4.0',runtime/'tools/epubcheck',dirs_exist_ok=True)
with zipfile.ZipFile(repo/'src-tauri/resources/converter-win64.zip') as archive:archive.extractall(runtime/'tools/converter')
for folder in [runtime/'tools/java/bin',runtime/'tools/converter/python']:
    for file in crt.glob('*.dll'):
        if not (folder/file.name).exists():shutil.copy2(file,folder/file.name)
shutil.copytree(sdk/'license',runtime/'licenses/ultralight',dirs_exist_ok=True)
print(out)
