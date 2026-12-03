"""核對兩個 EXE 內的圖示資源與專案 ICO 完全一致。"""
from pathlib import Path
import ctypes, ctypes.wintypes as wt, struct, json, hashlib, sys

repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
version=json.loads((repo/'package.json').read_text(encoding='utf-8'))['version']
ico=(repo/'src-tauri/icons/icon.ico').read_bytes()
reserved,kind,count=struct.unpack_from('<HHH',ico)
assert (reserved,kind)==(0,1)
images=[struct.unpack_from('<BBBBHHII',ico,6+16*i) for i in range(count)]
kernel=ctypes.WinDLL('kernel32',use_last_error=True)
kernel.LoadLibraryExW.argtypes=[wt.LPCWSTR,wt.HANDLE,wt.DWORD];kernel.LoadLibraryExW.restype=wt.HMODULE
kernel.FindResourceW.argtypes=[wt.HMODULE,ctypes.c_void_p,ctypes.c_void_p];kernel.FindResourceW.restype=wt.HRSRC
kernel.LoadResource.argtypes=[wt.HMODULE,wt.HRSRC];kernel.LoadResource.restype=wt.HGLOBAL
kernel.LockResource.argtypes=[wt.HGLOBAL];kernel.LockResource.restype=ctypes.c_void_p
kernel.SizeofResource.argtypes=[wt.HMODULE,wt.HRSRC];kernel.SizeofResource.restype=wt.DWORD
kernel.FreeLibrary.argtypes=[wt.HMODULE];kernel.FreeLibrary.restype=wt.BOOL

def check(path):
    module=kernel.LoadLibraryExW(str(path),None,0x22)
    if not module:raise ctypes.WinError(ctypes.get_last_error())
    def resource(name,kind):
        found=kernel.FindResourceW(module,name,kind)
        assert found,f'{path.name} 缺少圖示資源 {kind}:{name}'
        data=kernel.LoadResource(module,found)
        assert data
        return ctypes.string_at(kernel.LockResource(data),kernel.SizeofResource(module,found))
    try:
        group=resource(1,14)
        assert (version+'\0').encode('utf-16le') in resource(1,16),f'{path.name} 版本資源不符'
        manifest=resource(1,24)
        assert b'longPathAware' in manifest and b'activeCodePage' in manifest and b'UTF-8' in manifest,f'{path.name} 缺少長路徑／UTF-8 宣告'
        assert struct.unpack_from('<HHH',group)==(0,1,count)
        for i,entry in enumerate(images):
            packed=struct.unpack_from('<BBBBHHIH',group,6+14*i)
            # Windows RC 會將 ICO 中未指定的色彩平面數 0 正規化為 1。
            assert packed[:4]==entry[:4] and packed[4]==(entry[4] or 1) and packed[5:7]==entry[5:7],f'{path.name} 圖示尺寸或格式不符'
            assert resource(packed[7],3)==ico[entry[7]:entry[7]+entry[6]],f'{path.name} 圖示內容不符'
        return {'file':str(path),'images':count,'version':version,'sha256':hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),'sizes':[entry[0] or 256 for entry in images],'pass':True}
    finally:kernel.FreeLibrary(module)

paths=[Path(arg).resolve() for arg in sys.argv[1:]] or [root/'runtime/EbookCode-Ultralight.exe',root/'EbookCode-Ultralight-Portable.exe']
result={'iconSHA256':hashlib.sha256(ico).hexdigest(),'results':[check(path) for path in paths]}
(root/'icon-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print('啟動器與主程式的全部圖示尺寸及像素資料均與專案 ICO 一致。')
