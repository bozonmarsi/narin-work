"""Christmas version of the NARIN box sticker (Canva original 'Narin_blue_nova_', 160 x 222 mm page incl. bleed and
crop marks; trim 148 x 210 mm). base-bordo.svg = the original converted with pdftocairo, background recoloured to
Christmas burgundy and a stray hidden element removed. On top: a few of the shop's own Christmas doodle stickers
(stickers/*.png, cut from the shop's sticker sheet) and 'Veselé Vánoce'.
Coordinates in pt (the SVG's own units). Run: python make_box.py -> NARIN-krabice-vanoce.svg"""
import base64
import pathlib
import re
import sys

from PIL import Image

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "cards"))
import make_cards as MC                                     # noqa: E402  (shaped, outlined text)

PT = 72 / 25.4
# name, centre x, centre y (pt), width (pt), rotation
PLACE = [
    ("wreath", 226, 330, 92, 0),
    ("bigtree", 92, 215, 56, -6), ("gift", 360, 222, 62, 7),
    ("stocking", 362, 412, 50, 10), ("candle", 98, 408, 34, -8),
    ("holly", 236, 188, 46, 4), ("ball2", 150, 296, 34, 12), ("ball", 318, 300, 30, -10),
    ("star", 290, 448, 22, 15), ("holly2", 168, 450, 26, -12), ("tree", 288, 120, 26, 6),
]


def sticker(name, cx, cy, w, rot):
    p = HERE / "stickers" / f"{name}.png"
    im = Image.open(p)
    h = w * im.height / im.width
    data = base64.b64encode(p.read_bytes()).decode()
    return (f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({rot})"><image x="{-w / 2:.2f}" y="{-h / 2:.2f}" width="{w:.2f}" '
            f'height="{h:.2f}" xlink:href="data:image/png;base64,{data}"/></g>')


def main():
    src = (HERE / "base-bordo.svg").read_text(encoding="utf-8")
    layer = [sticker(*p) for p in PLACE]
    # two words set separately: the script font's own word space is too tight
    w1, a1 = MC.text("Veselé", "GreatVibes-Regular.ttf", 24 * PT, 0, 0, "#F6E9D4", "start")
    w2, a2 = MC.text("Vánoce", "GreatVibes-Regular.ttf", 24 * PT, 0, 0, "#F6E9D4", "start")
    gap = 14 * PT
    x0 = -(a1 + gap + a2) / 2
    layer.append(f'<g transform="translate(226 404) scale({1 / PT:.5f})"><g transform="translate({x0:.2f} 0)">{w1}</g>'
                 f'<g transform="translate({x0 + a1 + gap:.2f} 0)">{w2}</g></g>')
    out = re.sub(r"</svg>\s*$", "<g id=\"vanoce\">" + "".join(layer) + "</g></svg>\n", src)
    (HERE / "NARIN-krabice-vanoce.svg").write_text(out, encoding="utf-8")
    print("ok")


if __name__ == "__main__":
    main()
