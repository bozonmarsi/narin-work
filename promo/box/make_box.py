"""Christmas version of the NARIN box sticker (Canva original 'Narin_blue_nova_', 160 x 222 mm page incl. bleed and
crop marks; trim 148 x 210 mm). base-bordo.svg = the original converted with pdftocairo, background recoloured to
Christmas burgundy and a stray hidden element removed.
The one Christmas touch: a small golden ribbon bow tied round the tulip stems of the A in both logos, as if the
bouquet were wrapped as a gift. Coordinates in pt (the SVG's own units).
Run: python make_box.py -> NARIN-krabice-vanoce.svg"""
import pathlib
import re

HERE = pathlib.Path(__file__).parent
GOLD, GOLD_D = "#E9C46A", "#B8893A"

# where the stems cross, per logo (measured on the render), and the stem angle
BOWS = [(122.6, 94.0), (127.35, 537.5)]
ANGLE = 29          # bow axis perpendicular to the stems (stems lean at -61 deg)


def bow(cx, cy, s=0.85, rot=ANGLE):
    """A tied ribbon bow: two rounded loops, two notched tails, a knot; gold with a darker inner shade."""
    loop = "M0 0 C-2.5 -4.5 -8.5 -6.2 -9.6 -2.6 C-10.4 0.2 -6.5 2.2 0 0Z"
    inner = "M-1.2 -0.4 C-3 -3 -7 -4.2 -7.8 -2.2 C-8.2 -0.8 -5.5 0.6 -1.2 -0.4Z"
    tail = "M-0.6 0.6 L-4.6 8.2 L-3.2 7.4 L-2.4 9.2 L0.9 1.0Z"
    g = [f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({rot}) scale({s})">']
    for sx in (1, -1):
        g.append(f'<g transform="scale({sx} 1)"><path d="{tail}" fill="{GOLD_D}"/><path d="{loop}" fill="{GOLD}"/>'
                 f'<path d="{inner}" fill="{GOLD_D}" fill-opacity="0.55"/></g>')
    g.append(f'<ellipse cx="0" cy="0" rx="1.7" ry="1.9" fill="{GOLD}"/>')
    g.append(f'<path d="M-1.1 -0.9 Q0 -1.6 1.1 -0.9" fill="none" stroke="{GOLD_D}" stroke-width="0.35" stroke-linecap="round"/>')
    g.append("</g>")
    return "".join(g)


def main():
    src = (HERE / "base-bordo.svg").read_text(encoding="utf-8")
    layer = "".join(bow(x, y) for x, y in BOWS)
    out = re.sub(r"</svg>\s*$", '<g id="vanoce">' + layer + "</g></svg>\n", src)
    (HERE / "NARIN-krabice-vanoce.svg").write_text(out, encoding="utf-8")
    print("ok")


if __name__ == "__main__":
    main()
