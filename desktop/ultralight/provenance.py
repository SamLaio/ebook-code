"""記錄建置開始時的來源內容，拒絕把舊 EXE 標記為新來源。"""
from pathlib import Path
import hashlib,json,subprocess,sys,datetime
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
record=root/'build-provenance.json'
scopes=['src','src-tauri/src','src-tauri/tests','src-tauri/icons','desktop/ultralight','scripts','plugins','patches','public','third_party','LICENSE','package.json','pnpm-lock.yaml','src-tauri/Cargo.toml','src-tauri/Cargo.lock','src-tauri/tauri.conf.json','quasar.config.ts','unocss.config.ts','postcss.config.cjs','tsconfig.json','index.html']
def snapshot():
    names=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z','--',*scopes],cwd=repo).decode('utf-8').split('\0')
    return {name:hashlib.sha256((repo/name).read_bytes()).hexdigest() for name in sorted(set(names)) if name and (repo/name).is_file()}
def digest(files):return hashlib.sha256(json.dumps(files,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def verify():
    data=json.loads(record.read_text(encoding='utf-8'))
    if data['files']!=snapshot():raise RuntimeError('來源已在建置後變更，請重新建置與驗證，不沿用舊 EXE。')
    return data
if __name__=='__main__':
    if len(sys.argv)==2 and sys.argv[1]=='record':
        files=snapshot();root.mkdir(parents=True,exist_ok=True)
        data={'sourceCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo,text=True).strip(),'workingDiffSHA256':hashlib.sha256(subprocess.check_output(['git','diff','--binary','HEAD'],cwd=repo)).hexdigest(),'sourceContentDigest':digest(files),'files':files,'startedUTC':datetime.datetime.now(datetime.timezone.utc).isoformat()}
        record.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
    else:verify()
