"""Run the unmodified epub223 conversion core against an isolated work copy."""
import json
import sys
from pathlib import Path
from lxml import etree

sys.path.insert(0, str(Path(__file__).resolve().parent / 'epub223'))
from epub3itizer import convert_epub2_to_epub3
from epub3itizer.compat import EpubBookAdapter

def convert(root: Path, report: Path):
    with EpubBookAdapter.open(root) as book:
        version = etree.fromstring(book.readotherfile(book.get_opfbookpath()).encode('utf-8')).get('version')
        if version != '2.0':
            raise ValueError('此功能僅適用 EPUB 2.0')
    convert_epub2_to_epub3(root, report.parent / 'converted.epub')
    with EpubBookAdapter.open(root) as book:
        chapters = [book.id_to_bookpath(mid) for mid, _, href in book.spine_iter() if href]
        report.write_text(json.dumps({'chapters': chapters, 'engine': 'epub223 1.12'}, ensure_ascii=False), encoding='utf-8')

if __name__ == '__main__':
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
