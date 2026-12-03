from pathlib import Path
import shutil,subprocess
repo=Path(__file__).resolve().parents[2]
exp=Path(__file__).resolve().parent
out=repo/'testFile/ultralight-integrated'
runtime=out/'runtime'
shutil.copytree(out/'ui/dist/spa',runtime/'assets',dirs_exist_ok=True)
for name in ['bridge.js','compatibility.html']:
    shutil.copy2(exp/name,runtime/'assets'/name)
# subprocess 的 JS 引數不經 shell 解譯；Windows 路徑須以 JSON 字串表示。
import json
code="require('esbuild').buildSync("+json.dumps({'entryPoints':[str(exp/'highlight.js')],'outfile':str(runtime/'assets/highlight.js'),'bundle':True,'format':'esm','target':'safari16','minify':True})+")"
subprocess.run(['node','-e',code],cwd=repo,check=True)
index=runtime/'assets/index.html'
text=index.read_text(encoding='utf-8')
policy="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src http://127.0.0.1:*; img-src 'self' data: blob: http://127.0.0.1:*; media-src http://127.0.0.1:*; object-src 'none'\">"
index.write_text(text.replace('<head>','<head>'+policy+'<script src="/bridge.js"></script>'),encoding='utf-8')
for name in ['EbookCode-Ultralight.exe']:
    shutil.copy2(out/'v1-host-build/Release'/name,runtime/name)
shutil.copy2(repo/'src-tauri/target/release/ebookcode-ultralight-backend.exe',runtime)
shutil.copy2(out/'v1-host-build/Release/EbookCode-EPUBCheck.exe',runtime/'tools/epubcheck/EbookCode-EPUBCheck.exe')
print(runtime)
