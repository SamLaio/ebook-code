"""Generate the white/gray book-and-code app icon without external art assets."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
GRAY = '#6b7078'
SVG = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="80" fill="white"/><path d="M92 112h132l32 24 32-24h132v264H288l-32 24-32-24H92z" fill="none" stroke="#6b7078" stroke-width="24" stroke-linejoin="round"/><path d="M256 140v246M185 205l-48 48 48 48m142-96 48 48-48 48" fill="none" stroke="#6b7078" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/></svg>'''
(ROOT / 'public/icons/epub.svg').write_text(SVG, encoding='utf-8')
image = Image.new('RGBA', (2048, 2048))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((0, 0, 2047, 2047), radius=320, fill='white')
points = [(92,112),(224,112),(256,136),(288,112),(420,112),(420,376),(288,376),(256,400),(224,376),(92,376),(92,112)]
draw.line([(x*4,y*4) for x,y in points], fill=GRAY, width=96, joint='curve')
for line in [[(256,140),(256,386)],[(185,205),(137,253),(185,301)],[(327,205),(375,253),(327,301)]]:
    draw.line([(x*4,y*4) for x,y in line], fill=GRAY, width=96, joint='curve')
def png(path, size):
    image.resize((size,size),Image.Resampling.LANCZOS).save(ROOT/path)
for size in [32,128,256,512]: png(f'src-tauri/icons/{size}x{size}.png',size)
png('src-tauri/icons/icon.png',512)
image.resize((256,256),Image.Resampling.LANCZOS).save(ROOT/'src-tauri/icons/icon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
image.resize((512,512),Image.Resampling.LANCZOS).save(ROOT/'src-tauri/icons/icon.icns')
for path in (ROOT/'public/icons').glob('*.png'):
    with Image.open(path) as old: size=old.width
    png(path.relative_to(ROOT),size)
