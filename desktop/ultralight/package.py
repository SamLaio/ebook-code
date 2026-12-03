"""封裝完整實驗程式；不讀寫正式 release 產物。"""
from pathlib import Path
import hashlib,json,shutil,subprocess,zipfile,os
from assemble import assemble
from provenance import verify
provenance=verify()
repo=Path(__file__).resolve().parents[2]
out=repo/'testFile/ultralight-integrated'
source=out/'runtime'
package=out/'package'
assert package.resolve()==out.resolve()/'package' and package.parent.resolve()==out.resolve()
if package.exists():shutil.rmtree(package)
package.mkdir()
for file in list(source.glob('*.dll'))+[source/'EbookCode-Ultralight.exe',source/'ebookcode-ultralight-backend.exe']:
    shutil.copy2(file,package/file.name)
def ignored(_dir,names):
    return [n for n in names if n in ['media-tests','compatibility.html','highlight.js','__pycache__'] or n.endswith('.pyc')]
for name in ['tools','licenses']:
    shutil.copytree(source/name,package/name,ignore=ignored)
shutil.copytree(out/'ui/dist/spa',package/'assets')
shutil.copytree(source/'assets/resources',package/'assets/resources')
shutil.copy2(repo/'desktop/ultralight/bridge.js',package/'assets/bridge.js')
# 使用已注入 CSP 與橋接的入口；JS／CSS 只帶本次編譯結果，避免殘留舊雜湊檔。
shutil.copy2(source/'assets/index.html',package/'assets/index.html')
if (repo/'LICENSE').exists():shutil.copy2(repo/'LICENSE',package/'licenses/EbookCode-LICENSE')
shutil.copy2(repo/'.build-tools/ultralight/lzma/DOC/7zC.txt',package/'licenses/LZMA-SDK.txt')
version=json.loads((repo/'package.json').read_text(encoding='utf-8'))['version']
(package/'README.txt').write_text(f'Ebook Code v{version}\nWindows x64 免安裝 EPUB 編輯器。\n內附 Ultralight、Rust 後端、Java、EPUBCheck、Python 與轉換核心，不需安裝 WebView2。\n影音使用 Windows 10／11 內建 Media Foundation。\n首次啟動解壓至 EXE 旁 EbookCodeData/Ultralight，書籍暫存位於 EXE 旁 work；請在可寫入的本機資料夾執行。\nUltralight 及其他元件保留原始授權，詳見 licenses 目錄。\n',encoding='utf-8')
def sha(path):return hashlib.file_digest(path.open('rb'),'sha256').hexdigest()
files=sorted(p for p in package.rglob('*') if p.is_file())
for file in files:
    rel=file.relative_to(package).as_posix()
    assert not file.is_symlink() and not any(c in rel for c in '\t\r\n:')
(package/'files.tsv').write_text(''.join(sha(p)+'\t'+p.relative_to(package).as_posix()+'\n' for p in files),encoding='utf-8',newline='\n')
manifest_hash=sha(package/'files.tsv')
archive=out/'complete-runtime.7z'
if archive.exists():archive.unlink()
sevenzip='C:/Program Files/7-Zip/7z.exe'
subprocess.run([sevenzip,'a','-t7z',str(archive),'./*','-mx=9','-mmt=2','-bso0','-bsp0'],cwd=package,check=True)
subprocess.run([sevenzip,'t',str(archive),'-bso0','-bsp0'],check=True)
payload_hash=sha(archive)
meta=out/'package-meta';meta.mkdir(exist_ok=True)
(meta/'package_meta.h').write_text(f'#pragma once\ninline const std::string PAYLOAD_HASH="{payload_hash}";\ninline const std::string MANIFEST_HASH="{manifest_hash}";\n',encoding='utf-8')
decoder=meta/'7zdec.exe'
shutil.copy2(repo/'.build-tools/ultralight/lzma/bin/x64/7zdec.exe',decoder)
# SDK 的公有領域解壓器補上長路徑宣告，原始 SDK 快取保持不變。
manifest_tool=next(p for p in sorted(Path('C:/Program Files (x86)/Windows Kits/10/bin').glob('*/x64/mt.exe'),reverse=True))
subprocess.run([str(manifest_tool),'-nologo','-manifest',str(repo/'desktop/ultralight/app.manifest'),f'-outputresource:{decoder};#1'],check=True)
(meta/'payload.rc').write_text('101 RCDATA "'+decoder.as_posix()+'"\n',encoding='utf-8')
cmake='C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe'
build=out/'v1-bootstrap-build'
sdk=Path(os.environ.get('ULTRALIGHT_SDK_ROOT',repo/'.build-tools/ultralight/sdk'))
subprocess.run([cmake,'-S',str(repo/'desktop/ultralight'),'-B',str(build),'-A','x64',f'-DULTRALIGHT_SDK={sdk.as_posix()}',f'-DPACKAGE_META_DIR={meta.as_posix()}'],check=True)
subprocess.run([cmake,'--build',str(build),'--config','Release','--target','EbookCode-Ultralight-Portable'],check=True)
stub=build/'Release/EbookCode-Ultralight-Portable.exe'
exe=out/'EbookCode-Ultralight-Portable.exe'
assemble(stub,archive,exe)
zip_path=out/'complete-runtime.zip'
with zipfile.ZipFile(zip_path,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for file in package.rglob('*'):
        if file.is_file():z.write(file,file.relative_to(package).as_posix())
result={'limitBytes':100_000_000,'uncompressedBytes':sum(p.stat().st_size for p in package.rglob('*') if p.is_file()),'zipBytes':zip_path.stat().st_size,'sevenZipBytes':archive.stat().st_size,'bootstrapBytesIncludingDecoder':stub.stat().st_size,'completeExeBytes':exe.stat().st_size,'below100MB':exe.stat().st_size<100_000_000,'sha256':sha(exe),'payloadSHA256':payload_hash,'manifestSHA256':manifest_hash,'decoderBytes':decoder.stat().st_size,'backendBytes':(package/'ebookcode-ultralight-backend.exe').stat().st_size}
result['sourceContentDigest']=provenance['sourceContentDigest']
(out/'complete-capacity.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(result,ensure_ascii=True,indent=2))
