"""NARIN greeting cards, A6 (105 x 148 mm) + 3 mm bleed = 111 x 154 mm. 1 unit = 1 mm.
All text is outlined (HarfBuzz shaping + fontTools outlines), so the printer needs no fonts.
Front: a scene + a short Czech line. Back (shared): logo, lines to write on, QR code.
Run: python make_cards.py  ->  out/*.svg (then PDFs via the topdf tool)."""
import math
import pathlib
import re

import segno
import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).parent
OUT = HERE / "out"
SHOP = HERE.parent / "shop"
TW, TH, B = 105, 148, 3
W, H = TW + 2 * B, TH + 2 * B

# NARIN palette (from the label)
COBALT, NAVY, BLUE = "#1C70E3", "#0B3C8C", "#0B4DB5"
RED, CORAL, YELLOW = "#FF3B2F", "#FF7C77", "#FFD84A"
GREEN, MINT = "#2A9A4B", "#19C98A"
PURPLE, LILAC, CREAM = "#8B55F6", "#F3CDF6", "#FFF7EC"

DAISY = (SHOP / "daisy_path.txt").read_text().strip()          # 100 x 100, centred on 0,0
HOLE = "M8.5 0A8.5 8.5 0 1 0 -8.5 0A8.5 8.5 0 1 0 8.5 0Z"
QR_URL = "https://vezminarin.cz/tap"

FONTS = {}


def font(name):
    if name not in FONTS:
        p = HERE / "fonts" / name
        data = p.read_bytes()
        FONTS[name] = (TTFont(p), hb.Font(hb.Face(data)))
    return FONTS[name]


def text(s, name, size, x, y, fill, anchor="start", tracking=0.0):
    """Shaped, outlined text: baseline y, size = em in mm, tracking in em."""
    tt, hf = font(name)
    upem = tt["head"].unitsPerEm
    buf = hb.Buffer()
    buf.add_str(s)
    buf.guess_segment_properties()
    hb.shape(hf, buf, {"kern": True, "liga": True})
    gs, order = tt.getGlyphSet(), tt.getGlyphOrder()
    k = size / upem
    adv = sum(p.x_advance for p in buf.glyph_positions) + tracking * upem * (len(buf.glyph_infos) - 1)
    x0 = x - {"start": 0, "middle": adv * k / 2, "end": adv * k}[anchor]
    pen = SVGPathPen(gs)
    cx = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        g = order[info.codepoint]
        gs[g].draw(TransformPen(pen, (k, 0, 0, -k, x0 + (cx + pos.x_offset) * k, y - pos.y_offset * k)))
        cx += pos.x_advance + tracking * upem
    return f'<path fill="{fill}" d="{pen.getCommands()}"/>', adv * k


def daisy(x, y, d, color, rot=0.0, hole=True):
    s = d / 100
    return (f'<path transform="translate({x:.2f} {y:.2f}) rotate({rot:.1f}) scale({s:.4f})" fill="{color}" '
            f'fill-rule="evenodd" d="{DAISY}{" " + HOLE if hole else ""}"/>')


def logo(x, y, w, color=COBALT):
    """The NARIN logo (white letters recoloured), tulips kept in colour. x,y = top-left, w = width in mm."""
    src = (SHOP / "narin_logo_white.svg").read_text()
    body = re.sub(r"^.*?<svg[^>]*>|</svg>\s*$", "", src, flags=re.S).replace('fill="#FEFEFE"', f'fill="{color}"')
    s = w / 1181
    return f'<g transform="translate({x:.2f} {y:.2f}) scale({s:.5f}) translate(-184 -626)">{body}</g>'


def svg(body, title):
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" '
            f'viewBox="0 0 {W} {H}"><title>{title}</title>{body}</svg>\n')


def trim_marks():
    """Thin trim guide for the preview only (not in the print files)."""
    return f'<rect x="{B}" y="{B}" width="{TW}" height="{TH}" fill="none" stroke="#FF00FF" stroke-width="0.15" stroke-dasharray="1 1"/>'


# ---------------------------------------------------------------- fronts
# soft pastel palette, closer to the references (NARIN colours only as accents)
P_LIME, P_PINK, P_ROSE, P_BLUSH = "#CFE39A", "#F2A7C3", "#E06C93", "#FBE3EA"
P_SKY, P_SAGE, P_BUTTER, P_IVORY = "#B9D8F4", "#A9C79E", "#F6E7A1", "#FBF6EF"


def blob_flower(x, y, R, n, color, rot=0.0, depth=0.36, stroke=None, sw=0.0):
    """A soft flower silhouette: n round petals (radius modulated by |cos|), smooth closed curve."""
    pts = []
    for i in range(n * 24):
        t = 2 * math.pi * i / (n * 24)
        r = R * (1 - depth + depth * abs(math.cos(n * t / 2)) ** 0.6)
        a = t + math.radians(rot)
        pts.append((x + r * math.cos(a), y + r * math.sin(a)))
    d = "M" + " L".join(f"{px:.2f} {py:.2f}" for px, py in pts) + "Z"
    if stroke:
        return f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
    return f'<path d="{d}" fill="{color}"/>'


A_MARK = (HERE / "a_mark.svgfrag").read_text(encoding="utf-8")   # the logo's tulip A, arch coordinates
A_BOX = (528.5, 172.5, 690.0, 356.5)                              # its bounding box there (x0, y0, x1, y1)


BRAND_BLUE = "#336AD9"   # the blue of the NARIN wordmark


def _is_light(c):
    c = c.lstrip("#")
    r, g, b = (int(c[i:i + 2], 16) for i in (0, 2, 4))
    return 0.299 * r + 0.587 * g + 0.114 * b > 200


def amark(cx, bottom, h, body):
    """The NARIN tulip A in the brand's two looks only: blue A on light cards, white A on dark cards
    (`body` = the card's text colour: light text means a dark card). Tulips stay as in the logo."""
    body = "#FFFFFF" if _is_light(body) else BRAND_BLUE
    x0, y0, x1, y1 = A_BOX
    k = h / (y1 - y0)
    tx, ty = cx - (x0 + x1) / 2 * k, bottom - y1 * k
    return f'<g transform="translate({tx:.3f} {ty:.3f}) scale({k:.5f})">{A_MARK.replace('fill="#FFFFFF"', f'fill="{body}"')}</g>'


def small_brand(y, color, x=None, h=None, font_name="Fraunces-SoftSemi.ttf", size=3.6, tracking=0.28, base=None):
    """Front signature: a small 'NARIN' wordmark in the card's own colour and type, always at the same height
    (y and h are kept for old calls and ignored; the tulip logo lives on the back)."""
    t, _ = text("NARIN", font_name, size, W / 2 if x is None else x, B + TH - 8 if base is None else base, color, "middle", tracking)
    return t


def front_krasa():
    """'Krása jsi ty.' (after 'красота — это ты'): lime card, a big soft ivory flower cropped at the edge, pink words in it."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_LIME}"/>',
           blob_flower(B + 74, B + 100, 58, 5, P_IVORY, rot=-8, depth=0.34)]
    t1, _ = text("Krása", "Fraunces-SoftSemi.ttf", 13, B + 76, B + 96, P_ROSE, "middle", -0.01)
    t2, _ = text("jsi ty.", "Fraunces-SoftItalic.ttf", 13, B + 76, B + 110, P_ROSE, "middle", -0.01)
    return "".join(out + [t1, t2, small_brand(0, P_ROSE, x=B + 17, base=B + 14, size=4)])


def front_svet():
    """'Svět je s tebou barevnější.' (after 'ты делаешь мир ярче'): blush card, little outlined flowers, centred serif."""
    import random
    rnd = random.Random(4)
    out = [f'<rect width="{W}" height="{H}" fill="{P_BLUSH}"/>']
    spots = [(14, 18, 9), (90, 16, 6), (106, 44, 11), (8, 62, 5), (34, 40, 3.5), (78, 52, 3), (22, 98, 7), (96, 104, 4.5),
             (76, 122, 9), (12, 138, 5.5), (100, 140, 8), (44, 112, 3), (72, 24, 3.5), (30, 150, 4)]
    cols = [P_ROSE, "#E9C44E", P_SAGE, P_PINK]
    for i, (x, y, r) in enumerate(spots):
        c = cols[i % len(cols)]
        out.append(blob_flower(x + B, y + B, r, 8, None, rot=rnd.uniform(0, 45), depth=0.32, stroke=c, sw=max(0.35, r * 0.07)))
        out.append(blob_flower(x + B, y + B, r * 0.28, 8, None, stroke=c, sw=max(0.3, r * 0.05), depth=0.25))
    y = B + 64
    for txt in ("Svět", "je s tebou", "barevnější"):
        t, _ = text(txt.upper(), "Fraunces-SoftRegular.ttf", 10.3, W / 2, y, P_ROSE, "middle", 0.02)
        out.append(t)
        y += 11.5
    out.append(small_brand(B + TH - 8, P_ROSE))
    return "".join(out)


# ---------------------------------------------------------------- more fronts (after the references)
P_CORAL, P_SALMON, P_CREAM2, P_PEACH = "#E8968A", "#F4C3B6", "#F6E6D4", "#F3B7A6"
P_SKYDEEP, P_COBALT2, P_HOT, P_LAV = "#7FB2EA", "#4F46C8", "#E9408F", "#C9B5F0"


def lines_c(rows, y0, step, font_name, size, color, x=None, anchor="middle", tracking=0.0):
    out, y = [], y0
    for r in rows:
        t, _ = text(r, font_name, size, W / 2 if x is None else x, y, color, anchor, tracking)
        out.append(t)
        y += step
    return "".join(out)


def five(x, y, R, color, center=None, rot=0.0):
    """Five round petals + a dot (the reference's simple white flower)."""
    out = [blob_flower(x, y, R, 5, color, rot=rot, depth=0.42)]
    if center:
        out.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{R * 0.2:.2f}" fill="{center}"/>')
    return "".join(out)


def star(x, y, R, n, color, rot=0.0, inner=0.22):
    pts = []
    for i in range(2 * n):
        r = R if i % 2 == 0 else R * inner
        a = math.radians(rot) + math.pi * i / n
        pts.append((x + r * math.sin(a), y - r * math.cos(a)))
    return f'<path fill="{color}" d="M' + " L".join(f"{px:.2f} {py:.2f}" for px, py in pts) + 'Z"/>'


def wave_band(points, width, color):
    d = "M" + " ".join(f"{x:.1f} {y:.1f}" if i == 0 else f"{x:.1f} {y:.1f}" for i, (x, y) in enumerate(points[:1]))
    for i in range(1, len(points) - 1):
        (x1, y1), (x2, y2) = points[i], points[i + 1]
        d += f" Q{x1:.1f} {y1:.1f} {(x1 + x2) / 2:.1f} {(y1 + y2) / 2:.1f}"
    d += f" L{points[-1][0]:.1f} {points[-1][1]:.1f}"
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def front_miluj():
    """'Miluj. Tvoř. Sni.' (люби, твори, мечтай): salmon card, fat cream ribbons, coral serif."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_SALMON}"/>']
    out.append(wave_band([(-10, 12), (20, -4), (40, 30), (62, 8), (88, 26), (122, 2)], 9, P_CREAM2))
    out.append(wave_band([(120, 40), (96, 52), (106, 80), (126, 92)], 9, P_CREAM2))
    out.append(wave_band([(-8, 118), (16, 104), (30, 136), (54, 122), (70, 160)], 9, P_CREAM2))
    out.append(wave_band([(84, 162), (92, 132), (118, 128)], 9, P_CREAM2))
    out.append(lines_c(["Miluj.", "Tvoř.", "Sni."], B + 62, 17, "Fraunces-SoftSemi.ttf", 17, "#D2564F", tracking=-0.01))
    out.append(small_brand(B + TH - 7, "#D2564F"))
    return "".join(out)


def front_nejlepsi():
    """'To nejlepší teprve přijde.' (лучшие дни ещё впереди): coral card, three white flowers."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_CORAL}"/>']
    out.append(lines_c(["To nejlepší"], B + 28, 0, "Fraunces-SoftItalic.ttf", 10, P_IVORY))
    for x, y, R, rot in ((44, 64, 15, 8), (74, 82, 13, -12), (46, 99, 11, 20)):
        out.append(five(B + x, B + y, R, P_IVORY, "#B5544A", rot))
    out.append(lines_c(["teprve přijde."], B + 124, 0, "Fraunces-SoftItalic.ttf", 10, P_IVORY))
    out.append(small_brand(B + TH - 6, P_IVORY))
    return "".join(out)


def front_usmev():
    """'Úsměv ti sluší.' (улыбайся — тебе так идёт): ivory card, sky-blue flowers tumbling from the top."""
    import random
    rnd = random.Random(9)
    out = [f'<rect width="{W}" height="{H}" fill="{P_IVORY}"/>']
    for x, y, R in ((6, 8, 14), (34, 4, 11), (62, 12, 15), (94, 2, 13), (112, 26, 12), (18, 34, 12), (48, 38, 9),
                    (80, 40, 13), (2, 62, 10), (34, 66, 8), (64, 64, 11), (100, 64, 9), (20, 88, 6), (86, 88, 7), (54, 90, 5)):
        out.append(blob_flower(x, y, R, 5, P_SKY, rot=rnd.uniform(0, 70), depth=0.38))
    out.append(lines_c(["Úsměv", "ti sluší."], B + 110, 11, "Fraunces-SoftSemi.ttf", 11, P_ROSE, tracking=-0.01))
    out.append(small_brand(B + TH - 6, P_ROSE))
    return "".join(out)


def wavy_rect(x0, y0, x1, y1, amp, n_x, n_y):
    pts = []
    for i in range(n_x * 20 + 1):
        t = i / (n_x * 20); pts.append((x0 + (x1 - x0) * t, y0 + amp * math.sin(t * n_x * 2 * math.pi)))
    for i in range(1, n_y * 20 + 1):
        t = i / (n_y * 20); pts.append((x1 + amp * math.sin(t * n_y * 2 * math.pi), y0 + (y1 - y0) * t))
    for i in range(1, n_x * 20 + 1):
        t = i / (n_x * 20); pts.append((x1 - (x1 - x0) * t, y1 - amp * math.sin(t * n_x * 2 * math.pi)))
    for i in range(1, n_y * 20):
        t = i / (n_y * 20); pts.append((x0 - amp * math.sin(t * n_y * 2 * math.pi), y1 - (y1 - y0) * t))
    return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + "Z"


def front_vic():
    """'Víc než jen květiny.' (more than just flowers): pink card, a wavy cream window, the line in the middle."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_PINK}"/>',
           f'<path fill="{P_IVORY}" d="{wavy_rect(B + 10, B + 12, B + TW - 10, B + TH - 12, 2.6, 6, 9)}"/>']
    t1, _ = text("VÍC NEŽ JEN", "Fraunces-SoftRegular.ttf", 6.6, W / 2, B + 72, P_ROSE, "middle", 0.06)
    t2, _ = text("květiny", "Fraunces-SoftItalic.ttf", 15, W / 2, B + 87, P_ROSE, "middle", -0.01)
    out += [t1, t2, small_brand(B + TH - 22, P_ROSE)]
    return "".join(out)


def stem(x0, y0, x1, y1, bend, w=3.2, col="#2A9A4B"):
    return (f'<path d="M{x0:.1f} {y0:.1f} C{x0 + bend:.1f} {y0 - (y0 - y1) * 0.35:.1f} {x1 - bend * 0.6:.1f} {y1 + (y0 - y1) * 0.4:.1f} {x1:.1f} {y1:.1f}" '
            f'fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>')


def cup_flower(x, y, s=1.0, tilt=0.0, petal="#FBEA8C", shade="#F2D65E", sepal="#B9D77C", dot="#4F46C8"):
    """A buttercup seen from the side: three soft petals opening like a cup, a dot in the middle, a small sepal under it.
    (x, y) = where the stem meets the flower."""
    def petal_path(ang, L, w):
        a = math.radians(ang - 90)
        tx, ty = math.cos(a), math.sin(a)
        nx, ny = -ty, tx
        p0 = (x, y)
        c1 = (x + tx * L * 0.35 + nx * w, y + ty * L * 0.35 + ny * w)
        c2 = (x + tx * L * 1.05 + nx * w * 0.9, y + ty * L * 1.05 + ny * w * 0.9)
        c3 = (x + tx * L * 1.05 - nx * w * 0.9, y + ty * L * 1.05 - ny * w * 0.9)
        c4 = (x + tx * L * 0.35 - nx * w, y + ty * L * 0.35 - ny * w)
        tip = (x + tx * L, y + ty * L)
        return (f"M{p0[0]:.2f} {p0[1]:.2f} C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {tip[0]:.2f} {tip[1]:.2f} "
                f"C{c3[0]:.2f} {c3[1]:.2f} {c4[0]:.2f} {c4[1]:.2f} {p0[0]:.2f} {p0[1]:.2f}Z")
    L, w = 10 * s, 3.4 * s
    g = f'<g transform="rotate({tilt:.1f} {x:.2f} {y:.2f})">'
    g += f'<path d="{petal_path(0, L * 1.05, w * 0.95)}" fill="{shade}"/>'
    g += f'<path d="{petal_path(-30, L, w)}" fill="{petal}"/>'
    g += f'<path d="{petal_path(30, L, w)}" fill="{petal}"/>'
    g += f'<circle cx="{x:.2f}" cy="{y - L * 0.5:.2f}" r="{1.1 * s:.2f}" fill="{dot}"/>'
    g += (f'<path d="M{x - 3.6 * s:.2f} {y - 0.6 * s:.2f} Q{x:.2f} {y + 3.2 * s:.2f} {x + 3.6 * s:.2f} {y - 0.6 * s:.2f} '
          f'Q{x:.2f} {y + 1.2 * s:.2f} {x - 3.6 * s:.2f} {y - 0.6 * s:.2f}Z" fill="{sepal}"/>')
    return g + "</g>"


def front_laska():
    """'Láska k sobě nepotřebuje důvod.' (для любви к себе не нужен повод): indigo card, buttercups on soft stems."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_COBALT2}"/>']
    out.append(lines_c(["Láska k sobě", "nepotřebuje", "důvod."], B + 26, 10.5, "Fraunces-SoftItalic.ttf", 10, P_IVORY))
    for x, y, bend, col in ((14, 92, 8, "#9CCB8C"), (36, 110, -6, "#5DAA6A"), (58, 86, 10, "#9CCB8C"), (80, 116, -8, "#5DAA6A"), (98, 96, 6, "#9CCB8C")):
        out.append(stem(B + x - bend * 0.5, H + 2, B + x, B + y + 1, bend, 2.6, col))
        out.append(cup_flower(B + x, B + y, 1.25, tilt=bend * 1.2))
    out.append(small_brand(0, P_IVORY, x=B + 47))
    return "".join(out)


def front_jedinecna():
    """'Jsi jedinečná.' (ты уникальна): ivory card, hot-pink panel with big butter-yellow abstract flowers."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_IVORY}"/>',
           f'<defs><clipPath id="panel"><rect x="{B + 9}" y="{B + 10}" width="{TW - 18}" height="{TH - 52}"/></clipPath></defs>',
           f'<rect x="{B + 9}" y="{B + 10}" width="{TW - 18}" height="{TH - 52}" fill="{P_HOT}"/>',
           '<g clip-path="url(#panel)">']
    for x, y, R, rot in ((28, 30, 24, 10), (80, 46, 22, 40), (34, 82, 20, -20), (82, 98, 24, 15)):
        out.append(blob_flower(B + x, B + y, R, 4, "#F4F08A", rot=rot, depth=0.55))
        out.append(f'<ellipse cx="{B + x + 3:.1f}" cy="{B + y - 4:.1f}" rx="2.2" ry="1.2" fill="#FFFFFF" transform="rotate(-20 {B + x + 3:.1f} {B + y - 4:.1f})"/>')
    out.append("</g>")
    out.append(lines_c(["Jsi jedinečná."], B + TH - 26, 0, "Fraunces-SoftSemi.ttf", 11.5, P_HOT, tracking=-0.01))
    out.append(small_brand(B + TH - 8, P_HOT))
    return "".join(out)


def front_sny():
    """'Tvé sny se splní. Uvidíš.' (твои мечты обязательно сбудутся): blush card, two brush-like rose lines."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_BLUSH}"/>']
    for off, w in ((0, 0.9), (1.4, 0.5), (-1.2, 0.4)):
        out.append(wave_band([(-4, 14 + off), (30, 6 + off), (60, 34 + off), (96, 26 + off), (118, 40 + off)], w, "#C9708F"))
        out.append(wave_band([(-4, 112 + off), (16, 106 + off), (26, 128 + off), (34, 160 + off)], w, "#C9708F"))
        out.append(wave_band([(118, 96 + off), (96, 104 + off), (88, 128 + off), (100, 160 + off)], w, "#C9708F"))
    out.append(lines_c(["TVÉ SNY", "SE SPLNÍ."], B + 64, 12.5, "Fraunces-SoftRegular.ttf", 11, "#B0436E", tracking=0.03))
    out.append(lines_c(["Uvidíš."], B + 92, 0, "Fraunces-SoftItalic.ttf", 9, "#B0436E"))
    out.append(small_brand(B + TH - 7, "#B0436E"))
    return "".join(out)


def front_jaro():
    """'Brzy jaro, brzy láska.' (скоро любовь, скоро весна): pink card, big butter outlined flowers, right-aligned serif."""
    out = [f'<rect width="{W}" height="{H}" fill="#F7C9D2"/>']
    out.append(blob_flower(B + 84, B - 4, 26, 8, None, rot=8, depth=0.3, stroke="#FBF0A6", sw=1.6))
    out.append(blob_flower(B - 2, B + 116, 34, 8, None, rot=-6, depth=0.3, stroke="#FBF0A6", sw=1.8))
    out.append(lines_c(["brzy jaro,", "brzy láska."], B + 66, 13, "Fraunces-SoftRegular.ttf", 12, "#C2476E", x=B + TW - 10, anchor="end"))
    out.append(lines_c(["Fakt."], B + 96, 0, "Fraunces-SoftItalic.ttf", 12, "#C2476E", x=B + TW - 10, anchor="end"))
    out.append(small_brand(B + TH - 7, "#C2476E"))
    return "".join(out)


def front_dopadne():
    """'Všechno dobře dopadne.' (всё точно получится): sky-blue card, a big hand-drawn white flower outline."""
    out = [f'<rect width="{W}" height="{H}" fill="{P_SKYDEEP}"/>']
    out.append(blob_flower(B + 30, B + 66, 62, 5, None, rot=14, depth=0.4, stroke=P_IVORY, sw=1.6))
    out.append(lines_c(["Všechno", "dobře dopadne."], B + 76, 12, "Fraunces-SoftSemi.ttf", 10.5, P_IVORY, tracking=-0.01))
    out.append(f'<path d="M{W / 2 - 4:.1f} {B + 97:.1f} Q{W / 2 + 10:.1f} {B + 94:.1f} {W / 2 + 26:.1f} {B + 97:.1f}" fill="none" stroke="{P_IVORY}" stroke-width="0.8" stroke-linecap="round"/>')
    out.append(small_brand(B + TH - 7, P_IVORY))
    return "".join(out)


# ---------------------------------------------------------------- cute illustrated fronts
import cute as C

PAPER = "#FBF6EC"


def hand_lines(rows, y0, step, size, color, x=None, anchor="middle", font_name="Caveat-SemiBold.ttf", tracking=0.0):
    return lines_c(rows, y0, step, font_name, size, color, x=x, anchor=anchor, tracking=tracking)


def front_zvladnes():
    """'Ty to zvládneš!' (у тебя всё получится): pink crayon square, a party cat with a star wand."""
    out = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>',
           C.scribble_rect(B + 10, B + 14, B + TW - 10, B + 104, ["#F4A0C0", "#F07DAA", "#F8C0D4"], seed=5, w=1.6)]
    out.append(C.party_cat(B + 48, B + 82, 0.95))
    out.append(hand_lines(["Ty to zvládneš!"], B + 124, 0, 13, C.NAVY_INK))
    out.append(small_brand(0, C.NAVY_INK, font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


def front_fajn():
    """'Přeju ti všechno, co je fajn. A nic, co fajn není.' (желаю всего самого прикольного...): pencil cat with a red hat."""
    out = [f'<rect width="{W}" height="{H}" fill="{PAPER}"/>']
    out.append(hand_lines(["PŘEJU TI VŠECHNO,", "CO JE FAJN.", "A NIC,", "CO FAJN NENÍ."], B + 20, 9.5, 9, C.BROWN_INK,
                          font_name="Caveat-Medium.ttf", tracking=0.06))
    out.append(C.sketch_cat2(B + 46, B + 88, 0.76))
    out.append(small_brand(0, C.BROWN_INK, x=B + TW - 14, font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


def front_narozeniny():
    """'Všechno nejlepší! A zař ještě víc.' (с днём рождения, сияй ярче): red ribbon frame, a heart with eyes."""
    red = "#D2373E"
    out = [f'<rect width="{W}" height="{H}" fill="#F7F1DA"/>', C.ribbon_frame(B + 9, B + 12, B + TW - 9, B + TH - 12, red)]
    out.append(hand_lines(["Všechno", "nejlepší!"], B + 36, 12, 14, red))
    out.append(C.face_heart(W / 2, B + 76, 20, red))
    out.append(hand_lines(["a zař ještě víc"], B + 108, 0, 11.5, red))
    out.append(small_brand(0, red, base=B + 119, font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


def front_pro_tebe():
    """'To je pro tebe.' (это тебе): a big soft heart held up by a little frog."""
    out = [f'<rect width="{W}" height="{H}" fill="#F6F2E6"/>']
    hx, hy, hs = B + 56, B + 64, 44
    out.append(f'<path d="{C.smooth(C.heart_pts(hx, hy, hs, 90))}" fill="#D3656F"/>')
    out.append(hand_lines(["to je pro tebe"], hy + 2, 0, 11, "#3A2A2A", font_name="Caveat-Medium.ttf"))
    fr, hand = C.frog(B + 21, B + 117, 1.05, reach=(hx, hy + 1.0625 * hs - 1))
    out.append(fr)
    out.append(small_brand(0, "#7A6A5A", font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


def front_stesti():
    """'Jaké štěstí, že tě mám!' (какое счастье, что ты есть в моей жизни): a crayon heart, someone cuddling it from the side."""
    out = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>']
    hx, hy, hs = B + 40, B + 74, 35
    body, arm = C.side_hugger(hx, hy, hs)
    hd = C.smooth(C.heart_pts(hx, hy, hs, 90))
    out.append(C.crayon("heartc", hd, "#D92A22", ["#C8211B", "#E5372E", "#B81C17", "#EE4A3E"], hx - hs, hy - hs, hx + hs, hy + hs, seed=3, w=1.0, n=520))
    out.append(hand_lines(["JAKÉ", "ŠTĚSTÍ,", "ŽE TĚ", "MÁM!"], hy - 8.5, 8.4, 8.2, "#FFFFFF", font_name="Caveat-Medium.ttf", x=hx - 5, tracking=0.06))
    out.append(body)
    out.append(arm)
    out.append(small_brand(0, "#888888", font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


import random


def front_laska_big():
    """'Mám s tebou velké štěstí.' over giant pink LÁSKA (after the big 'ЛЮБОВЬ' card); the last letter is a heart."""
    pink, red = "#F78BAA", "#D7222E"
    out = [f'<rect width="{W}" height="{H}" fill="#FBF8F6"/>']
    rows = [("LÁ", B + 47), ("SK", B + 98)]
    for txt, y in rows:
        _, wdt = text(txt, "Fraunces-SoftBlack.ttf", 62, 0, 0, pink, "start", -0.04)
        k = (W + 8) / wdt
        t, _ = text(txt, "Fraunces-SoftBlack.ttf", 62, 0, 0, pink, "start", -0.04)
        out.append(f'<g transform="translate(-4 {y:.1f}) scale({k:.3f} 1)">{t}</g>')
    a, aw = text("A", "Fraunces-SoftBlack.ttf", 62, 0, 0, pink, "start")
    out.append(f'<g transform="translate(-2 {B + 150:.1f}) scale({(W * 0.52) / aw:.3f} 1)">{a}</g>')
    hx, hy, hs = W * 0.76, B + 126, 20
    out.append(f'<path d="{C.smooth(C.heart_pts(hx, hy, hs, 90))}" fill="none" stroke="{pink}" stroke-width="7.5" stroke-linejoin="round"/>')
    t1, _ = text("Mám s tebou", "GreatVibes-Regular.ttf", 12.5, W / 2 + 2, B + 70, red, "middle")
    t2, _ = text("velké štěstí", "GreatVibes-Regular.ttf", 12.5, W / 2 + 6, B + 82, red, "middle")
    out += [t1, t2, small_brand(0, "#D7222E", x=W * 0.76, base=B + 128, size=3.8)]
    return "".join(out)


def front_doma():
    """'S tebou jsem doma.' (с тобой я как дома): two kittens cuddling inside a red heart outline, on pink."""
    red = "#D3263A"
    rnd = random.Random(5)
    out = [f'<rect width="{W}" height="{H}" fill="#F8CCD3"/>']
    out.append(C.outline_heart(W / 2, B + 54, 46, red, 0.75, rnd, amt=0.25))
    out.append(C.cuddling_cats(W / 2, B + 46, 1.13))
    out.append(lines_c(["S TEBOU", "JSEM DOMA."], B + 116, 10, "Fraunces-SoftRegular.ttf", 9.5, red, tracking=0.04))
    out.append(small_brand(B + TH - 6, red))
    return "".join(out)


def front_husa():
    """'Zlato, poslouchej svoje srdce.' (милая, слушай своё сердце): a white goose on deep red, little hearts."""
    out = [f'<rect width="{W}" height="{H}" fill="#9B1C2C"/>']
    out.append(lines_c(["Zlato,", "poslouchej svoje srdce."], B + 30, 9.5, "Comfortaa-Regular.ttf", 7.2, "#F6EFE6"))
    out.append(C.goose(B + 66, B + 86, 1.0))
    rnd = random.Random(2)
    for (x, y, s) in ((B + 32, B + 64, 3.4), (B + 37, B + 80, 2.6), (B + 84, B + 56, 2.4), (B + 92, B + 72, 3.6)):
        out.append(C.outline_heart(x, y, s, "#F6EFE6", 0.35, rnd))
    out.append(small_brand(0, "#F6EFE6", x=B + TW - 14, font_name="Comfortaa-Regular.ttf", size=3.6, tracking=0.2))
    return "".join(out)


def front_slunce():
    """'S tebou mi v duši vždycky svítí slunce.' (когда я с тобой, в моей душе солнце всегда светит ярко): a blue postage stamp."""
    yellow = "#F7F08A"
    out = [f'<rect width="{W}" height="{H}" fill="#FBF8F2"/>',
           f'<path d="{C.stamp_path(B + 6, B + 8, B + TW - 6, B + TH - 22)}" fill="#7DA6EC"/>']
    t0, _ = text("(k Valentýnu!)", "GreatVibes-Regular.ttf", 5.2, W / 2, B + 20, yellow, "middle")
    out.append(t0)
    for txt, y in (("S TEBOU MI", B + 34), ("V DUŠI", B + 44)):
        t, w = text(txt, "Fraunces-SoftSemi.ttf", 11, 0, 0, yellow, "start", 0.01)
        out.append(f'<g transform="translate({W / 2 - w * 0.72 / 2:.2f} {y:.2f}) scale(0.72 1)">{t}</g>')
    out.append(C.sun_burst(W / 2, B + 74, 19))
    t, w = text("VŽDYCKY SVÍTÍ", "Fraunces-SoftSemi.ttf", 11, 0, 0, yellow, "start", 0.01)
    out.append(f'<g transform="translate({B + TW - 12 - w * 0.72:.2f} {B + 106:.2f}) scale(0.72 1)">{t}</g>')
    t2, _ = text("slunce", "GreatVibes-Regular.ttf", 15, B + 18, B + 119, yellow)
    out.append(t2)
    out.append(small_brand(B + TH - 6, "#4E6FB8"))
    return "".join(out)


def front_odpust():
    """'Odpusť mi.' (прости меня): pink paper, a big green heart, a sorry dachshund puppy in dungarees."""
    out = [f'<rect width="{W}" height="{H}" fill="#F8D3DC"/>',
           f'<path d="{C.smooth(C.heart_pts(W / 2, B + 66, 58, 90))}" fill="#93C26F"/>']
    out.append(hand_lines(["ODPUSŤ MI"], B + 24, 0, 14, "#E23E62", font_name="Caveat-SemiBold.ttf", tracking=0.06))
    out.append(C.dachshund(W / 2, B + 60, 1.05))
    out.append(small_brand(0, "#E23E62"))
    return "".join(out)


def front_sny_srdicka():
    """'Ať se tvoje sny stanou skutečností!' (пусть твои мечты станут реальностью): white card, hand-drawn blue hearts, typewriter."""
    rnd = random.Random(14)
    blue = "#4F86C6"
    out = [f'<rect width="{W}" height="{H}" fill="#FBFAF7"/>']
    for r in range(8):
        for c in range(4):
            x = B + 13 + c * 27 + (13.5 if r % 2 else 0) + rnd.uniform(-2, 2)
            y = B + 10 + r * 17.5 + rnd.uniform(-1.5, 1.5)
            if abs(y - (B + 70)) < 15 and 20 < x < W - 20:
                continue
            if x > W - 6 or (abs(x - W / 2) < 12 and y > B + TH - 24):
                continue
            hd = C.smooth(C.wobble(C.heart_pts(x, y, 5.2, 40), 0.25, rnd))
            out.append(C.crayon(f"h{r}{c}", hd, blue, ["#3E74B5", "#5E95D2", "#467DC0"], x - 6, y - 6, x + 6, y + 6,
                                seed=r * 10 + c, w=0.55, n=40, angle=-60 + rnd.uniform(-15, 15)))
    out.append(lines_c(["Ať se tvoje sny", "stanou skutečností!"], B + 68, 7.5, "CourierPrime-Regular.ttf", 6.4, "#222222"))
    out.append(small_brand(0, "#222222", font_name="CourierPrime-Regular.ttf", size=4, tracking=0.2))
    return "".join(out)


def front_letadlo():
    """'Když se ti zdá, že je celý svět proti tobě, pamatuj, že letadlo vzlétá proti větru.' (самолёт взлетает против ветра):
    blue card with little clouds, the line in a hand-drawn white bubble."""
    rnd = random.Random(21)
    sky, ink_c = "#7E9FD6", "#1F2440"
    out = [f'<rect width="{W}" height="{H}" fill="{sky}"/>']

    def cloud(x, y, k):
        d = (f"M{x - 8 * k:.1f} {y:.1f} a{3.2 * k:.1f} {3.2 * k:.1f} 0 0 1 {3 * k:.1f} {-4 * k:.1f} a{4.6 * k:.1f} {4.6 * k:.1f} 0 0 1 {8.4 * k:.1f} {-1.4 * k:.1f} "
             f"a{3.4 * k:.1f} {3.4 * k:.1f} 0 0 1 {5.6 * k:.1f} {2.6 * k:.1f} a{2.8 * k:.1f} {2.8 * k:.1f} 0 0 1 {-0.6 * k:.1f} {2.8 * k:.1f}Z")
        return (f'<path d="{d}" fill="#F4F1EC"/>'
                f'<path d="M{x - 6 * k:.1f} {y - 0.8 * k:.1f} q{4 * k:.1f} {1.2 * k:.1f} {11 * k:.1f} 0" fill="none" stroke="#C9CFE6" stroke-width="{0.5 * k:.2f}" stroke-linecap="round"/>')
    spots = [(20, 14, 1.0), (62, 22, 1.4), (100, 12, 0.8), (16, 40, 0.6), (88, 46, 0.9), (40, 32, 0.7), (8, 60, 1.1), (104, 62, 0.7),
             (14, 106, 0.8), (96, 104, 1.1), (36, 118, 0.6), (70, 122, 0.9), (24, 140, 1.2), (100, 138, 0.8), (50, 8, 0.5)]
    for x, y, k in spots:
        out.append(cloud(B + x, B + y, k))
    bub = C.wobble(C.ellipse_pts(W / 2, B + 80, 40, 23, 40), 0.35, rnd)
    out.append(f'<path d="{C.smooth(bub)}" fill="#F4F1EC" stroke="{ink_c}" stroke-width="0.5"/>')
    rows = ["KDYŽ SE TI ZDÁ, ŽE", "JE CELÝ SVĚT PROTI", "TOBĚ, PAMATUJ, ŽE", "LETADLO VZLÉTÁ", "PROTI VĚTRU."]
    out.append(lines_c(rows, B + 69, 6.3, "Caveat-SemiBold.ttf", 6.4, ink_c, tracking=0.08))
    out.append(small_brand(0, "#FFFFFF", font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


def front_zar_tak():
    """'Zař tak, jak to umíš jen ty.' (сияй так, как умеешь только ты): red card, a big soft lighter flower, white words."""
    red, red2 = "#D43A3F", "#DD4E52"
    out = [f'<rect width="{W}" height="{H}" fill="{red}"/>',
           blob_flower(W / 2 + 4, B + 76, 52, 4, red2, rot=28, depth=0.5)]
    t, _ = text("Zař tak,", "Ubuntu-Medium.ttf", 13, W / 2, B + 76, "#FFFFFF", "middle", -0.02)
    out.append(t)
    out.append(lines_c(["jak to umíš", "jen ty."], B + 90, 11, "GreatVibes-Regular.ttf", 13, "#FFFFFF"))
    out.append(small_brand(0, "#FFFFFF"))
    return "".join(out)


def front_mooc():
    """'Miluju tě mooooc!' (я тебя люблю вооот так сильно): grid paper, pink clouds, a very long dachshund whose
    pink-sweater body is three bands carrying the stretched word."""
    PINK, PINK2, ROSE = "#E58FB8", "#D9789F", "#9C3A66"
    out = [f'<rect width="{W}" height="{H}" fill="#FFFDFD"/>']
    for i in range(0, int(W) + 6, 6):
        out.append(f'<path d="M{i} 0 V{H}" stroke="#F1D9E3" stroke-width="0.25"/>')
    for j in range(0, int(H) + 6, 6):
        out.append(f'<path d="M0 {j} H{W}" stroke="#F1D9E3" stroke-width="0.25"/>')
    out.append(blob_flower(B + 4, B - 6, 26, 3, "#E7A3C3", rot=30, depth=0.35))
    out.append(blob_flower(B + TW - 2, B + TH + 8, 28, 3, "#E7A3C3", rot=0, depth=0.35))
    rows = [(B + 30, B + TW + 5, "MOOOOOOOO-", B + 26), (-2, W + 2, "OOOOOOOOOOOO-", None), (-2, B + 80, "OOOOOOOOC!", None)]
    ys = [B + 56, B + 78, B + 100]
    for (x0, x1, word, _), yc in zip(rows, ys):
        out.append(f'<defs><linearGradient id="band{int(yc)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{PINK2}"/>'
                   f'<stop offset="1" stop-color="{PINK}"/></linearGradient></defs>')
        out.append(f'<rect x="{x0:.1f}" y="{yc - 6:.1f}" width="{x1 - x0:.1f}" height="12" fill="url(#band{int(yc)})"/>')
        t, wd = text(word, "Caveat-SemiBold.ttf", 12, 0, 0, "#FFFFFF", "start", 0.02)
        avail = (x1 - x0) - 6
        k = min(1.0, avail / wd)
        out.append(f'<g transform="translate({x0 + 3 + (avail - wd * k) / 2:.2f} {yc + 3.8:.2f}) scale({k:.3f} 1)">{t}</g>')
    out.append(C.long_dog_front(B + 30, ys[0], 1.0))
    out.append(C.long_dog_back(B + 80, ys[2], 1.0))
    out.append(hand_lines(["Miluju tě"], B + 44, 0, 9, ROSE, x=B + 64, font_name="Caveat-SemiBold.ttf"))
    out.append(hand_lines(["a ještě víc!"], B + 120, 0, 9, ROSE, x=B + 52, font_name="Caveat-SemiBold.ttf"))
    out.append(small_brand(0, ROSE, x=B + 18, font_name="Caveat-SemiBold.ttf", size=5.2, tracking=0.12))
    return "".join(out)


# ---------------------------------------------------------------- back (shared)
def qr(x, y, size, url=QR_URL, color=NAVY):
    q = segno.make(url, error="m")
    m = q.matrix
    n = len(m)
    c = size / n
    d = "".join(f"M{x + j * c:.3f} {y + i * c:.3f}h{c:.3f}v{c:.3f}h{-c:.3f}Z" for i, row in enumerate(m) for j, v in enumerate(row) if v)
    return f'<path fill="{color}" d="{d}"/>'


def back():
    """Back: plain ivory, everything above the footer left free for a printed or handwritten message.
    Footer: NARIN logo + 'Květiny · Dárky · Rostliny' on the left, the QR code (vezminarin.cz/tap) with its caption
    on the right, and a playful row of label daisies in all NARIN colours along the bottom edge."""
    blue = BRAND_BLUE
    out = [f'<rect width="{W}" height="{H}" fill="{P_IVORY}"/>']
    # a wave: daisies strung evenly (by length along the curve) on a gentle sine across the bottom,
    # big and small alternating, colours cycling; spacing keeps every daisy apart
    cols = [COBALT, YELLOW, RED, LILAC, GREEN, PURPLE]
    base, amp, lam = B + TH - 10, 4.5, 48.0
    wave = lambda x: base - amp * math.sin(2 * math.pi * (x - B - 6) / lam)
    pts, x = [], B + 1.0
    while x <= B + TW - 1:
        pts.append((x, wave(x)))
        x += 0.2
    sizes, i, acc, need = [9.5, 5.5], 0, 0.0, 0.0
    placed = [pts[int(len(pts) * 0.0) + 15]]
    out.append(daisy(*placed[0], sizes[0], cols[0], 0))
    for (x0, y0), (x1, y1) in zip(pts[15:], pts[16:]):
        acc += math.hypot(x1 - x0, y1 - y0)
        need = (sizes[i % 2] + sizes[(i + 1) % 2]) / 2 + 2.6
        if acc >= need and x1 > placed[-1][0]:
            i += 1
            d = sizes[i % 2]
            if x1 + d / 2 > B + TW - 1:
                break
            out.append(daisy(x1, y1, d, cols[i % len(cols)], (i * 19) % 72))
            placed.append((x1, y1))
            acc = 0.0
    # magic: a dotted trail along the wave, little sparkles and dots, two tiny daisies floating up
    trail = [(x, wave(x) + 0.0) for x in [B + 1 + k * 1.6 for k in range(int((TW - 2) / 1.6))]]
    for k, (tx, ty) in enumerate(trail):
        if k % 2 == 0:
            out.append(f'<circle cx="{tx:.2f}" cy="{ty:.2f}" r="0.35" fill="{BRAND_BLUE}" fill-opacity="0.35"/>')
    rnd = random.Random(33)
    sparkle_cols = ["#F2C14E", BRAND_BLUE, "#C9A7F5", RED]
    for sx, sy, r in ((B + 22, B + TH - 27, 2.4), (B + 51, B + TH - 30, 1.6), (B + 64, B + TH - 22, 2.8), (B + 93, B + TH - 26, 1.8),
                      (B + 38, B + TH - 21, 1.3), (B + 80, B + TH - 31, 1.2), (B + 7, B + TH - 22, 1.5), (B + 100, B + TH - 18, 1.4)):
        out.append(star(sx, sy, r, 4, rnd.choice(sparkle_cols), inner=0.28))
    for _ in range(14):
        out.append(f'<circle cx="{rnd.uniform(B + 4, B + TW - 4):.2f}" cy="{rnd.uniform(B + TH - 33, B + TH - 17):.2f}" '
                   f'r="{rnd.uniform(0.25, 0.5):.2f}" fill="{rnd.choice(sparkle_cols)}"/>')
    out.append(daisy(B + 57, B + TH - 26, 3.2, LILAC, 20))
    out.append(daisy(B + 46, B + TH - 33, 2.4, YELLOW, 50))
    # footer: logo left, QR right, on one line
    fy = B + TH - 44
    lw = 40
    out.append(logo(B + 10, fy + 3, lw, blue))
    t, _ = text("Květiny · Dárky · Rostliny", "HankenGrotesk-Medium.ttf", 3.0, B + 10 + lw / 2, fy + 17.5, blue, "middle", 0.03)
    out.append(t)
    qs = 17
    qx, qy = B + TW - 10 - qs, fy - 1
    out.append(qr(qx, qy, qs, color=NAVY))
    c, _ = text("vezminarin.cz", "HankenGrotesk-Medium.ttf", 2.4, qx + qs / 2, qy + qs + 3.4, blue, "middle", 0.03)
    out.append(c)
    return "".join(out)


CARDS = {
    "01-krasa-jsi-ty": front_krasa,
    "02-svet-je-s-tebou-barevnejsi": front_svet,
    "03-miluj-tvor-sni": front_miluj,
    "04-to-nejlepsi-teprve-prijde": front_nejlepsi,
    "05-usmev-ti-slusi": front_usmev,
    "06-at-se-sny-stanou-skutecnosti": front_sny_srdicka,
    "07-laska-k-sobe": front_laska,
    "08-jsi-jedinecna": front_jedinecna,
    "09-tve-sny-se-splni": front_sny,
    "10-letadlo-vzleta-proti-vetru": front_letadlo,
    "11-vsechno-dobre-dopadne": front_dopadne,
    "12-ty-to-zvladnes": front_zvladnes,
    "13-preju-ti-vsechno-fajn": front_fajn,
    "14-vsechno-nejlepsi": front_narozeniny,
    "15-to-je-pro-tebe": front_pro_tebe,
    "16-jake-stesti-ze-te-mam": front_stesti,
    "17-mam-s-tebou-velke-stesti": front_laska_big,
    "18-s-tebou-jsem-doma": front_doma,
    "19-zlato-poslouchej-srdce": front_husa,
    "20-v-dusi-mi-sviti-slunce": front_slunce,
    "21-miluju-te-mooc": front_mooc,
    "22-zar-tak-jak-to-umis-jen-ty": front_zar_tak,
}


def main():
    OUT.mkdir(exist_ok=True)
    (OUT / "zadni-strana.svg").write_text(svg(back(), "NARIN card back, A6 + 3 mm bleed"), encoding="utf-8")
    for name, fn in CARDS.items():
        (OUT / f"{name}.svg").write_text(svg(fn(), f"NARIN card {name}, A6 + 3 mm bleed"), encoding="utf-8")
    print("cards", len(CARDS))


if __name__ == "__main__":
    main()
