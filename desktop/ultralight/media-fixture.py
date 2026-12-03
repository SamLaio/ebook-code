"""建立自有聲音／色條影片及 EPUB 素材；正式封裝不含素材。"""
from pathlib import Path
import subprocess,zipfile
repo=Path(__file__).resolve().parents[2]
root=repo/'testFile/ultralight-integrated'
media=root/'runtime/assets/media-tests'
media.mkdir(exist_ok=True)
if not (media/'sample.mp3').exists():subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=44100:duration=20','-c:a','libmp3lame','-q:a','6',str(media/'sample.mp3')],check=True)
if not (media/'sample.mp4').exists():subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc=size=320x180:rate=24:duration=20','-f','lavfi','-i','sine=frequency=330:sample_rate=44100:duration=20','-c:v','libx264','-pix_fmt','yuv420p','-preset','fast','-c:a','aac','-shortest','-movflags','+faststart',str(media/'sample.mp4')],check=True)
with zipfile.ZipFile(repo/'testFile/compat-ultralight-20261204/valid3.epub') as z:
    files={n:z.read(n) for n in z.namelist()}
chapter='EPUB/Text/chapter01.xhtml'
files[chapter]=files[chapter].decode().replace('</body>','<h2>影音相容性測試</h2><audio controls="controls" src="../Audio/sample.mp3"></audio><video controls="controls" width="320" height="180" src="../Video/sample.mp4"></video></body>').encode()
opf='EPUB/package.opf'
if opf not in files:opf=next(n for n in files if n.endswith('.opf'))
files[opf]=files[opf].decode().replace('</manifest>','<item id="audio-test" href="Audio/sample.mp3" media-type="audio/mpeg"/><item id="video-test" href="Video/sample.mp4" media-type="video/mp4"/></manifest>').encode()
files['EPUB/Audio/sample.mp3']=(media/'sample.mp3').read_bytes()
files['EPUB/Video/sample.mp4']=(media/'sample.mp4').read_bytes()
with zipfile.ZipFile(root/'影音測試.epub','w') as z:
    z.writestr('mimetype',files.pop('mimetype'),compress_type=zipfile.ZIP_STORED)
    for name,data in files.items():z.writestr(name,data,compress_type=zipfile.ZIP_DEFLATED)
