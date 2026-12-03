"""只執行封裝器的無介面驗證模式；桌面驗證另以實際視窗進行。"""
from pathlib import Path
import subprocess,json,shutil,os,time,hashlib
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
info=json.loads((root/'complete-capacity.json').read_text(encoding='utf-8'))
qa=root/'qa'/f"{info['sha256'][:12]}-{int(time.time())}"
qa.mkdir(parents=True)
exe=qa/'EbookCode-Ultralight-Portable.exe'
shutil.copy2(root/exe.name,exe)
env=os.environ.copy();env['PATH']=os.path.join(os.environ['SystemRoot'],'System32')
for name in ['PYTHONHOME','PYTHONPATH','JAVA_HOME','WEBVIEW2_BROWSER_EXECUTABLE_FOLDER','EBOOKCODE_PORTABLE_ROOT']:env.pop(name,None)
results=[]
def verify():
    p=subprocess.run([str(exe),'--verify-only'],cwd=qa,env=env,timeout=180)
    assert p.returncode==0,p.returncode
try:
    jobs=[subprocess.Popen([str(exe),'--verify-only'],cwd=qa,env=env) for _ in range(2)]
    for p in jobs:assert p.wait(timeout=180)==0
    base=qa/'EbookCodeData/Ultralight'
    log=(base/'bootstrap.log').read_text(encoding='utf-8')
    assert log.count('cache-prepared ')==1 and log.count('cache-hit ')==1,log
    results.append({'test':'並行首次解壓與快取重用','pass':True})
    cache=next(p for p in base.glob('runtime-*') if p.is_dir())
    times={p.relative_to(cache).as_posix():p.stat().st_mtime_ns for p in cache.rglob('*') if p.is_file()}
    verify()
    assert all((cache/n).stat().st_mtime_ns==t for n,t in times.items())
    results.append({'test':'再次啟動完整驗證且不重寫快取','pass':True})
    missing=cache/'Ultralight.dll';assert missing.parent.resolve()==cache.resolve()
    missing.rename(cache/'Ultralight.dll.test-missing')
    verify()
    assert (cache/'Ultralight.dll').is_file()
    results.append({'test':'缺少 DLL 自動重建快取且保留損壞副本','pass':True})
    bad=qa/'corrupt';bad.mkdir()
    with exe.open('rb') as original,(bad/exe.name).open('wb') as target:
        shutil.copyfileobj(original,target);target.truncate(exe.stat().st_size-8)
    assert subprocess.run([str(bad/exe.name),'--verify-only'],cwd=bad,env=env,timeout=180).returncode!=0
    results.append({'test':'拒絕不完整 EXE 封裝','pass':True})
    source=repo/'testFile/ultralight-integrated/桌面儲存測試.epub'
    proc=subprocess.Popen([str(cache/'ebookcode-ultralight-backend.exe'),str(source)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env={**env,'EBOOKCODE_PORTABLE_ROOT':str(qa)})
    proc.stdin.write(json.dumps({'id':1,'command':'open_epub_on_setup','args':{}})+'\n');proc.stdin.flush()
    payload=json.loads(proc.stdout.readline());assert payload['ok'] and payload['result']['event']=='setup',payload
    content=payload['result']['payload'];assert Path(content['base_path']).resolve().is_relative_to((qa/'work').resolve())
    proc.stdin.close();proc.wait(timeout=15)
    results.append({'test':'封裝內 Rust 命令列開書與 EXE 旁 work','pass':True})
    long_parent=qa/('x'*max(1,205-len(str(qa))-1));long_parent.mkdir()
    long_exe=long_parent/exe.name;shutil.copy2(exe,long_exe)
    for attempt in range(2):
        assert subprocess.run([str(long_exe),'--verify-only'],cwd=long_parent,env=env,timeout=180).returncode==0
        long_cache=next(p for p in (long_parent/'EbookCodeData/Ultralight').glob('runtime-*') if p.is_dir() and '-incomplete-' not in p.name)
        assert len(str(long_cache/'files.tsv'))>260
        if attempt==0:(long_cache/'Ultralight.dll').rename(long_cache/'Ultralight.dll.test-missing')
        else:assert (long_cache/'Ultralight.dll').is_file()
    results.append({'test':'超過 260 字元的清單仍逐項驗證並修復缺少元件','pass':True})
finally:
    result={'qaDirectory':str(qa),'completeExeBytes':exe.stat().st_size,'sha256':hashlib.file_digest(exe.open('rb'),'sha256').hexdigest(),'completed':len(results)==6 and all(item['pass'] for item in results),'results':results}
    (root/'package-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(result,ensure_ascii=True,indent=2))
