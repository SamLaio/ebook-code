"""實際 Rust IPC 與書籍副本測試，不使用測試替身。"""
from pathlib import Path
import subprocess,json,shutil,hashlib,zipfile,re,urllib.request

repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
runtime=root/'runtime'
shutil.copy2(repo/'src-tauri/target/release/ebookcode-ultralight-backend.exe',runtime)
book=repo/'testFile/杀破狼.epub'
before=hashlib.file_digest(book.open('rb'),'sha256').hexdigest()
proc=subprocess.Popen([str(runtime/'ebookcode-ultralight-backend.exe')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(root/'backend-test.log').open('wb'),text=True,encoding='utf-8')
serial=0;results=[]
def call(command,**args):
    global serial
    serial+=1;proc.stdin.write(json.dumps({'id':serial,'command':command,'args':args},ensure_ascii=False)+'\n');proc.stdin.flush()
    line=proc.stdout.readline();assert line,command
    r=json.loads(line);assert r['id']==serial,r
    assert r['ok'],r
    out=r['result'];assert not out.get('event','').endswith('error'),out
    return out.get('payload') if 'event' in out else out.get('data')
try:
    registered=re.search(r'generate_handler!\[(.*?)\]',(repo/'src-tauri/src/lib.rs').read_text(encoding='utf-8'),re.S).group(1)
    commands=re.findall(r'(?:\w+::)?(\w+)\s*,',registered)
    dispatch=(Path(__file__).parent/'backend.rs').read_text(encoding='utf-8')
    assert all('"'+c+'"=>' in dispatch for c in commands),commands
    results.append({'test':'完整命令覆蓋','pass':True,'count':len(commands)})
    p=call('create',version=3);d=p['dir'];snap=call('book_snapshot',dir=d)
    chapter=p['chapters'][0];read=call('get_text',textDirectory={'dir':d,'path':chapter})
    changed=read[0].replace('</body>','<p>正體中文後端測試。</p></body>')
    assert changed!=read[0]
    call('write_text',textContents={'dir':d,'path':chapter,'content':changed})
    assert call('get_text',textDirectory={'dir':d,'path':chapter})[0]==changed
    port=call('get_port')
    preview=urllib.request.urlopen(f'http://127.0.0.1:{port}/static/{d}/{chapter}')
    assert preview.read().decode('utf-8')==changed
    assert preview.headers.get('X-Content-Type-Options')=='nosniff'
    results.append({'test':'本機預覽保持工作副本內容與回應類型保護','pass':True})
    saved=root/'儲存測試.epub'
    call('save_epub',saveOption={'input_dir':d,'output_dir':str(saved)})
    with zipfile.ZipFile(saved) as z:
        assert z.namelist()[0]=='mimetype' and z.getinfo('mimetype').compress_type==0
        assert '正體中文後端測試。' in z.read(chapter).decode()
    reopened=call('open_epub',path=str(saved));assert reopened['chapters']
    results.append({'test':'建立、讀寫、原子儲存、重新開啟','pass':True})
    snap=call('book_snapshot',dir=d)
    check=call('epubcheck_book',dir=d)
    assert check['version']=='5.4.0' and all('path' in p and 'code' in p for p in check['problems']),check
    results.append({'test':'Rust 呼叫裁剪 Java EPUBCheck','pass':True,'problemCount':len(check['problems'])})
    archived=call('archive_resources',dir=d,moves=[],texts={},expected=snap,chapters=p['chapters'],operation='compat-test')
    assert Path(archived['backup']).is_file() and archived['content']['dir']!=d
    results.append({'test':'歸檔備份及新工作副本','pass':True})
    try:
        # 不正確的預覽快照必須拒絕，且不能修改原工作內容。
        call('archive_resources',dir=d,moves=[],texts={},expected={},chapters=p['chapters'])
        raise AssertionError('應拒絕過期快照')
    except AssertionError as e:
        assert '書籍已變更' in str(e),e
    assert call('book_snapshot',dir=d)==snap
    results.append({'test':'拒絕過期快照並保留內容','pass':True})
    actual=call('open_epub',path=str(book));source=call('book_snapshot',dir=actual['dir'])
    preview=call('preview_conversion',dir=actual['dir'],expected=source)
    assert call('book_snapshot',dir=actual['dir'])==source
    converted=call('apply_conversion',token=preview['token'])
    assert converted['content']['dir']!=actual['dir'] and Path(converted['backup']).is_file()
    results.append({'test':'真實 EPUB 2 轉換預覽、套用與備份','pass':True,'chapters':len(converted['content']['chapters'])})
    assert hashlib.file_digest(book.open('rb'),'sha256').hexdigest()==before
finally:
    proc.stdin.close();proc.wait(timeout=15)
    (root/'backend-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(results,ensure_ascii=True,indent=2))
