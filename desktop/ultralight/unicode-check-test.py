"""實際驗證特殊路徑的 JNI 啟動器與官方 EPUBCheck，無系統 Java 相依。"""
from pathlib import Path
import subprocess,json,shutil,os,tempfile
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
qa=Path(tempfile.mkdtemp(prefix='EPUBCheck 中文🦊 空白-',dir=root/'qa'))
tools=qa/'tools'
shutil.copytree(root/'runtime/tools/java',tools/'java',dirs_exist_ok=True)
shutil.copytree(root/'runtime/tools/epubcheck',tools/'epubcheck',dirs_exist_ok=True)
book=qa/'書籍🦊.epub';shutil.copy2(root/'桌面儲存測試.epub',book)
report=qa/'報告🦊.json'
env=os.environ.copy();env['PATH']=os.path.join(os.environ['SystemRoot'],'System32')
for name in ['JAVA_HOME','JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','JDK_JAVA_OPTIONS','CLASSPATH']:env.pop(name,None)
result=subprocess.run([str(tools/'epubcheck/EbookCode-EPUBCheck.exe'),str(book),'--json',str(report),'--locale','zh-TW'],cwd=qa,env=env,capture_output=True,timeout=120)
assert result.returncode in [0,1],repr(result.stderr)
data=json.loads(report.read_text(encoding='utf-8'))
baseline=root/('unicode-baseline-'+qa.name.rsplit('-',1)[-1]+'.json')
assert not baseline.exists()
official=subprocess.run([str(root/'runtime/tools/java/bin/java.exe'),'-Dfile.encoding=UTF-8','-jar',str(root/'runtime/tools/epubcheck/epubcheck.jar'),str(root/'桌面儲存測試.epub'),'--json',str(baseline),'--locale','zh-TW'],cwd=repo,env=env,capture_output=True,timeout=120)
assert official.returncode==result.returncode,repr(official.stderr)
messages=lambda d:[(m['ID'],m['severity'],m['message'],m.get('locations')) for m in d['messages']]
assert messages(data)==messages(json.loads(baseline.read_text(encoding='utf-8')))
record={'pass':True,'problemCount':len(data['messages']),'identicalToOfficialLauncher':True,'exitCode':result.returncode}
(root/'unicode-check-results.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(record))
