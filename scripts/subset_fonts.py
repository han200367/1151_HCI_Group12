"""把書法字型與楷體裁成只含頁面用到的字，輸出成 woff2。

原始字型（fonts-src/*.ttf）各有十幾到三十幾 MB，放到 GitHub Pages 上要下載很久，
會拖慢相機與手勢模型載入。頁面實際只用到幾百個字，所以只保留這些字。

改了詩句、詞彙或展牌文字之後要重跑：

    pip install fonttools brotli
    python scripts/subset_fonts.py
"""
import pathlib
import re

from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = {
    'calligraphy.ttf': 'calligraphy.subset.woff2',
    'kai.ttf': 'kai.subset.woff2',
}
TEXT_SOURCES = ['index.html', *[str(p.relative_to(ROOT)) for p in (ROOT / 'src').rglob('*') if p.suffix in {'.js', '.css'}]]
EXTRA_CHARS = ''.join(chr(c) for c in range(0x20, 0x7F)) + '，。、；：？！「」『』（）《》〈〉…—－～·．｜／　０１２３４５６７８９'


def collect_text():
    chars = set(EXTRA_CHARS)
    for source in TEXT_SOURCES:
        text = (ROOT / source).read_text(encoding='utf-8')
        chars.update(ch for ch in text if ord(ch) > 0x7F)
    return ''.join(sorted(chars))


def main():
    text = collect_text()
    print(f'{len(text)} characters')
    out_dir = ROOT / 'public' / 'assets' / 'fonts'
    out_dir.mkdir(parents=True, exist_ok=True)
    for source, target in FONTS.items():
        options = subset.Options()
        options.flavor = 'woff2'
        options.layout_features = ['*']
        options.name_IDs = ['*']
        options.notdef_outline = True
        font = subset.load_font(str(ROOT / 'fonts-src' / source), options)
        subsetter = subset.Subsetter(options)
        subsetter.populate(text=text)
        subsetter.subset(font)
        subset.save_font(font, str(out_dir / target), options)
        size = (out_dir / target).stat().st_size
        print(f'{source} -> public/assets/fonts/{target} ({size / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
