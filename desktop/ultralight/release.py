"""核對完整封裝並建立本機發行附件；不操作 Git 或 GitHub。"""
from pathlib import Path
import hashlib,json,shutil,zipfile,tomllib,re,subprocess
from provenance import verify
provenance=verify()
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
version=json.loads((repo/'package.json').read_text(encoding='utf-8'))['version']
assert re.fullmatch(r'\d+\.\d+\.\d+',version)
assert json.loads((repo/'src-tauri/tauri.conf.json').read_text(encoding='utf-8'))['version']==version
assert tomllib.loads((repo/'src-tauri/Cargo.toml').read_text(encoding='utf-8'))['package']['version']==version
sha=lambda path:hashlib.file_digest(path.open('rb'),'sha256').hexdigest()
info=json.loads((root/'complete-capacity.json').read_text(encoding='utf-8'))
assert info['sourceContentDigest']==provenance['sourceContentDigest']
source=root/'EbookCode-Ultralight-Portable.exe'
assert source.stat().st_size==info['completeExeBytes']<100_000_000 and sha(source)==info['sha256']
checks=json.loads((root/'package-results.json').read_text(encoding='utf-8'))
assert checks['sha256']==info['sha256'] and checks.get('completed') is True and all(item['pass'] for item in checks['results']) and len(checks['results'])==6
icons=json.loads((root/'icon-results.json').read_text(encoding='utf-8'))
assert len(icons['results'])==2 and all(item['pass'] for item in icons['results'])
assert any(item['sha256']==info['sha256'] and item['version']==version for item in icons['results'])
changelog=(repo/'CHANGELOG.md').read_text(encoding='utf-8')
notes=changelog.split(f'## v{version} — ',1)[1]
notes='## v'+version+' — '+notes.split('\n## ',1)[0].strip()+'\n'
target=repo/'release'/f'v{version}'
target.mkdir(parents=True,exist_ok=True)
name=f'EbookCode-v{version}'
exe=target/(name+'.exe');shutil.copy2(source,exe)
readme=f'Ebook Code v{version}\nWindows 10（1903 以後）／11 x64 EPUB 編輯器，直接執行 {name}.exe。\n不需安裝 WebView2、Java、Python 或 Visual C++ Runtime。\n首次解壓到 EXE 旁 EbookCodeData/Ultralight；請使用可寫入的本機資料夾，預留約 600 MB 空間。\n影音使用 Windows 內建 Media Foundation，格式支援依系統而定。\n工作副本位於 EXE 旁 work；備份與設定位於 EbookCodeData。\n第三方元件依各自原始授權散布；請閱讀隨附 Ultralight 條款與聲明。\n原始碼與使用說明：https://github.com/SamLaio/ebook-code\n'
with zipfile.ZipFile(target/(name+'.zip'),'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
    archive.write(exe,exe.name);archive.writestr('README.txt',readme)
    archive.write(repo/'docs/epub-rules.md','EPUB規格依據.md');archive.write(repo/'LICENSE','LICENSE.txt')
    for filename in ['LICENSE.txt','EULA.txt','NOTICES.md']:archive.write(repo/'third_party/ultralight'/filename,'Ultralight-'+filename)
with zipfile.ZipFile(target/(name+'.zip')) as archive:
    assert archive.testzip() is None and hashlib.sha256(archive.read(exe.name)).hexdigest()==info['sha256']
notes=notes.replace('### 新增','下載：`'+name+'.exe` 或同名 ZIP；不需預裝 WebView2，首次啟動自動解壓至 EbookCodeData/Ultralight。\n\n### 新增',1)
(target/'release-notes.md').write_text(notes,encoding='utf-8')
(root/'release-verification.json').write_text(json.dumps({'version':version,'exeSHA256':sha(exe),'zipSHA256':sha(target/(name+'.zip')),'buildProvenance':provenance,'verifiedCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip(),'output':str(target)},ensure_ascii=False,indent=2),encoding='utf-8')
print(str(target))
