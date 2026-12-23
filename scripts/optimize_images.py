"""把 assets-src/ 的原始 PNG 轉成網頁用的 WebP，輸出到 public/assets/。

原始圖檔太大（畫作圖層各約 2 MB、印章與手勢示意圖是 1200×1200），
放在 GitHub Pages 上會跟手勢模型搶頻寬，拖慢相機與手勢辨識啟動。
畫作圖層保持原解析度（要與畫作對齊），印章與示意圖縮到實際顯示大小的幾倍。

替換素材後要重跑：

    pip install pillow
    python scripts/optimize_images.py
"""
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets-src'
OUT = ROOT / 'public' / 'assets'

# (原始檔, 輸出檔, 最大邊長 or None, 品質)
IMAGES = [
    ('painting.png', 'painting.webp', None, 85),
    ('pine.png', 'pine.webp', None, 85),
    ('pine_color.png', 'pine_color.webp', None, 85),
    ('seal.png', 'seal.webp', 320, 90),
    *[(f'gestures/gesture{i}.png', f'gestures/gesture{i}.webp', 192, 90) for i in range(1, 5)],
]


def main():
    for source, target, max_side, quality in IMAGES:
        image = Image.open(SRC / source)
        if max_side and max(image.size) > max_side:
            image.thumbnail((max_side, max_side), Image.LANCZOS)
        out = OUT / target
        out.parent.mkdir(parents=True, exist_ok=True)
        image.save(out, 'WEBP', quality=quality, method=6)
        before = (SRC / source).stat().st_size / 1024
        after = out.stat().st_size / 1024
        print(f'{source:24} {before:7.0f} KB -> {target:24} {after:6.0f} KB  {image.size}')


if __name__ == '__main__':
    main()
