from pathlib import Path
import subprocess,json
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
runtimes={'full':next((repo/'.build-tools/java').rglob('java.exe')),'slim':root/'runtime/tools/java/bin/java.exe'}
results={}
for name,java in runtimes.items():
    report=root/f'locale-{name}.json'
    subprocess.run([str(java),'-Dfile.encoding=UTF-8','-jar',str(root/'runtime/tools/epubcheck/epubcheck.jar'),str(root/'桌面儲存測試.epub'),'--json',str(report),'--locale','zh-TW'],stdout=subprocess.DEVNULL)
    messages=json.loads(report.read_text(encoding='utf-8'))['messages']
    results[name]=[m['message'] for m in messages]
assert results['full']==results['slim'],results
(root/'locale-results.json').write_text(json.dumps({'equal':True,'replacementCharacters':sum(s.count('\ufffd') for s in results['slim']),'messages':results['slim']},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'equal':True,'replacementCharacters':sum(s.count('\ufffd') for s in results['slim'])}))
