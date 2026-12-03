from pathlib import Path
import hashlib,json,shutil,struct

def assemble(stub,archive,exe):
    with exe.open('wb') as target:
        with stub.open('rb') as f:shutil.copyfileobj(f,target)
        offset=target.tell()
        with archive.open('rb') as f:shutil.copyfileobj(f,target)
        target.write(struct.pack('<QQ8s',offset,archive.stat().st_size,b'EBC7Z001'))

if __name__=='__main__':
    root=Path(__file__).resolve().parents[2]/'testFile/ultralight-integrated'
    stub=root/'v1-bootstrap-build/Release/EbookCode-Ultralight-Portable.exe'
    exe=root/'EbookCode-Ultralight-Portable.exe'
    assemble(stub,root/'complete-runtime.7z',exe)
    data=json.loads((root/'complete-capacity.json').read_text(encoding='utf-8'))
    data.update(bootstrapBytesIncludingDecoder=stub.stat().st_size,completeExeBytes=exe.stat().st_size,below100MB=exe.stat().st_size<100_000_000,sha256=hashlib.file_digest(exe.open('rb'),'sha256').hexdigest())
    (root/'complete-capacity.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
