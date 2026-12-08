"""Printable colourless Christmas stencils (A4, 4 pages) after the shop's star sticker sheet (zdroj-hvezdy.jpg).
Every shape is drawn as clean geometry (not traced), so all edges are perfectly straight or smooth, and sized to be
easy to cut: big stars 2 per row, medium 3 per row, shooting stars, icicles and small garland stars.
Each shape sits in its own cell, separated by fine dotted lines. NARIN logo + page title on top, web address below.
Run: python make_stencils.py -> sablony-1..4.svg + NARIN-vanocni-sablony-A4.pdf (needs node + topdf.js path as arg)."""
import math
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "cards"))
import make_cards as MC                                      # noqa: E402  (logo, shaped outlined text)

W, H = 210.0, 297.0
INK, BLUE, GUIDE = "#222222", "#336AD9", "#B8B8B8"
LINE = 0.5
TOP, BOTTOM, SIDE = 40.0, 16.0, 10.0


def poly(pts):
    return "M" + " L".join(f"{x:.3f} {y:.3f}" for x, y in pts) + "Z"


def star(cx, cy, R, n, inner, rot=0.0):
    """Regular star: n points, outer radius R, inner radius inner*R; first point straight up."""
    pts = []
    for i in range(2 * n):
        r = R if i % 2 == 0 else R * inner
        a = math.radians(rot) + math.pi * i / n - math.pi / 2
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return poly(pts)


def star_alt(cx, cy, R, n, short, inner, rot=0.0):
    """Star with n long rays and n short rays in between (compass-rose style)."""
    pts = []
    for i in range(4 * n):
        k = i % 4
        r = R if k == 0 else (short * R if k == 2 else inner * R)
        a = math.radians(rot) + 2 * math.pi * i / (4 * n) - math.pi / 2
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return poly(pts)


def shooting(cx, cy, s):
    """Shooting star as on the sticker sheet: an 8-point star top right, and a curved tail that leaves the star
    narrow, bends down-left and gets wider towards its flat, slanted end. (cx, cy) = cell centre, s ~ 1 for 60 mm."""
    sx, sy = cx + 12 * s, cy - 19 * s
    head = star(sx, sy, 12.5 * s, 8, 0.5, 12)
    # centre line: cubic from inside the star down to the bottom left
    P = [(sx - 2 * s, sy + 2 * s), (sx - 13 * s, sy + 8 * s), (cx - 18 * s, cy + 6 * s), (cx - 17 * s, cy + 29 * s)]

    def bez(t):
        u = 1 - t
        x = u ** 3 * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t ** 3 * P[3][0]
        y = u ** 3 * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t ** 3 * P[3][1]
        return x, y
    n = 60
    pts = [bez(i / n) for i in range(n + 1)]
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        x0, y0 = pts[max(i - 1, 0)]
        x1, y1 = pts[min(i + 1, n)]
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        w = (1.6 + 2.6 * (i / n)) * s                    # half width: narrow at the star, wide at the end
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    # slanted flat end: lift the outer corner a little
    lx, ly = left[-1]
    left[-1] = (lx, ly - 2.0 * s)
    tail = poly(left + right[::-1])
    return [tail, head]


def icicle(cx, top, length, width):
    """Long tapering drop: pointed top, rounded bottom."""
    b = top + length
    r = width / 2
    return (f"M{cx:.3f} {top:.3f} C{cx + r * 0.35:.3f} {top + length * 0.35:.3f} {cx + r:.3f} {top + length * 0.6:.3f} {cx + r:.3f} {b - r:.3f} "
            f"A{r:.3f} {r:.3f} 0 0 1 {cx - r:.3f} {b - r:.3f} "
            f"C{cx - r:.3f} {top + length * 0.6:.3f} {cx - r * 0.35:.3f} {top + length * 0.35:.3f} {cx:.3f} {top:.3f}Z")


# ---------- page 5 shapes: drawn as unions of simple shapes with shapely (one clean outer outline each)
def _geom_path(g):
    from shapely.geometry import Polygon
    polys = [g] if isinstance(g, Polygon) else list(g.geoms)
    out = []
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            out.append(poly(list(ring.coords)[:-1]))
    return " ".join(out)


def _star_geom(cx, cy, R, n, inner, rot=0.0):
    from shapely.geometry import Polygon
    pts = []
    for i in range(2 * n):
        r = R if i % 2 == 0 else R * inner
        a = math.radians(rot) + math.pi * i / n - math.pi / 2
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return Polygon(pts)


def sparkle(cx, cy, R, rot=0.0):
    """Four-point sparkle with concave sides (smooth curves)."""
    from shapely.geometry import Polygon
    pts, k = [], 0.16
    for q in range(4):
        a0 = math.radians(rot + 90 * q - 90)
        a1 = math.radians(rot + 90 * (q + 1) - 90)
        p0 = (cx + R * math.cos(a0), cy + R * math.sin(a0))
        p1 = (cx + R * math.cos(a1), cy + R * math.sin(a1))
        c = (cx + k * R * (math.cos(a0) + math.cos(a1)), cy + k * R * (math.sin(a0) + math.sin(a1)))
        for i in range(24):
            t = i / 24
            pts.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
                        (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]))
    return poly(pts)


def dove(cx, cy, s=1.0, flip=False):
    """A flying dove, own simple silhouette: small head with beak, one raised wing, fanned tail."""
    import cute as C
    pts = [(33, -4), (28, -8), (23, -12), (18, -11.5), (15, -7.5), (11, -7.5), (8, -16), (2, -24), (-6, -30),
           (-8, -24), (-12, -25.5), (-12, -19.5), (-16.5, -19.5), (-13, -12.5), (-8, -7.5), (-16, -6), (-26, -10),
           (-34, -10.5), (-30, -4.5), (-36, -1), (-30, 2), (-34, 7), (-24, 6.5), (-12, 10.5), (0, 12.5), (10, 10.5),
           (18, 5.5), (23, 0.5), (27, -2)]
    k = -1 if flip else 1
    pts = [(cx + k * x * s, cy + y * s) for x, y in pts]
    eye = (cx + k * 22 * s, cy - 7 * s)
    return [C.smooth(pts), f"M{eye[0] + 0.9 * s:.2f} {eye[1]:.2f} A{0.9 * s:.2f} {0.9 * s:.2f} 0 1 0 {eye[0] - 0.9 * s:.2f} {eye[1]:.2f} "
            f"A{0.9 * s:.2f} {0.9 * s:.2f} 0 1 0 {eye[0] + 0.9 * s:.2f} {eye[1]:.2f}Z"]


def beads(cx, top, radii, gap=-1.2):
    """Bead drop ornament: circles stacked downwards (touching), ending in a little point."""
    from shapely.geometry import Point, Polygon
    from shapely.ops import unary_union
    parts, y = [], top
    for r in radii:
        y += r
        parts.append(Point(cx, y).buffer(r, 64))
        y += r + gap
    r = radii[-1]
    parts.append(Polygon([(cx - r * 0.55, y - r * 0.4), (cx + r * 0.55, y - r * 0.4), (cx, y + r * 1.4)]))
    return _geom_path(unary_union(parts))


def star_garland(cx, top, R, n, kind=(8, 0.5)):
    """A strip of stars tip to tip, cut as one piece."""
    from shapely.ops import unary_union
    from shapely.geometry import box
    stars = [_star_geom(cx, top + R + i * (2 * R - 1.2), R, *kind) for i in range(n)]
    link = box(cx - 0.9, top + R, cx + 0.9, top + R + (n - 1) * (2 * R - 1.2))
    return _geom_path(unary_union(stars + [link]))


def moon(cx, cy, R):
    from shapely.geometry import Point
    return _geom_path(Point(cx, cy).buffer(R, 96).difference(Point(cx + R * 0.45, cy - R * 0.25).buffer(R * 0.82, 96)))


def tri_tree(cx, top, w, h):
    from shapely.geometry import Polygon, box
    from shapely.ops import unary_union
    parts, th = [], h * 0.36
    for i, f in enumerate((0.62, 0.82, 1.0)):
        y0 = top + i * th * 0.78
        parts.append(Polygon([(cx, y0), (cx + w * f / 2, y0 + th), (cx - w * f / 2, y0 + th)]))
    parts.append(box(cx - w * 0.07, top + 2 * th * 0.78 + th - 1, cx + w * 0.07, top + h))
    return _geom_path(unary_union(parts))


def bauble(cx, cy, R):
    from shapely.geometry import Point, box
    from shapely.ops import unary_union
    ring = Point(cx, cy - R - R * 0.42).buffer(R * 0.22, 48).difference(Point(cx, cy - R - R * 0.42).buffer(R * 0.11, 48))
    g = unary_union([Point(cx, cy).buffer(R, 96), box(cx - R * 0.28, cy - R - R * 0.25, cx + R * 0.28, cy - R * 0.85), ring])
    return _geom_path(g)


def grid(cols, rows, x0=SIDE, y0=TOP, x1=W - SIDE, y1=H - BOTTOM):
    cw, ch = (x1 - x0) / cols, (y1 - y0) / rows
    cells = [(x0 + cw * (i + 0.5), y0 + ch * (j + 0.5)) for j in range(rows) for i in range(cols)]
    lines = [f"M{x0 + cw * i:.2f} {y0:.2f} V{y1:.2f}" for i in range(1, cols)]
    lines += [f"M{x0:.2f} {y0 + ch * j:.2f} H{x1:.2f}" for j in range(1, rows)]
    return cells, cw, ch, lines


def page(title, subtitle, shapes, guides):
    body = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>']
    if guides:
        body.append(f'<path d="{" ".join(guides)}" fill="none" stroke="{GUIDE}" stroke-width="0.3" stroke-dasharray="0.6 1.6" stroke-linecap="round"/>')
    # each shape its own white-filled path: where shapes overlap (shooting star head over its tail) the hidden
    # part of the outline disappears and only the outer cutting line is left
    for d in shapes:
        body.append(f'<path d="{d}" fill="#FFFFFF" stroke="{INK}" stroke-width="{LINE}" stroke-linejoin="miter" stroke-miterlimit="10"/>')
    lw = 34
    body.append(MC.logo(SIDE + 2, 11, lw, BLUE))
    t, _ = MC.text(title, "Fraunces-SoftItalic.ttf", 7.5, W - SIDE - 2, 19.5, INK, "end")
    body.append(t)
    t, _ = MC.text(subtitle, "HankenGrotesk-Regular.ttf", 3.0, W - SIDE - 2, 26, INK, "end", 0.01)
    body.append(t)
    body.append(f'<path d="M{SIDE} 33 H{W - SIDE}" stroke="{BLUE}" stroke-width="0.3"/>')
    t, _ = MC.text("vezminarin.cz  ·  Veselé Vánoce přeje NARIN", "HankenGrotesk-Medium.ttf", 3.0, W / 2, H - 7, BLUE, "middle", 0.04)
    body.append(t)
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" '
            f'viewBox="0 0 {W} {H}"><title>NARIN – vánoční šablony</title>{"".join(body)}</svg>\n')


HOW = "Vytiskni, vystřihni a obkresli na barevný papír."


def pages():
    out = []
    # 1 – big stars, 2 x 2, ~85 mm
    cells, cw, ch, g = grid(2, 2)
    R = min(cw, ch) / 2 - 5
    big = [star_alt(*cells[0], R, 4, 0.55, 0.2),              # north star: 4 long, 4 short rays
           star(*cells[1], R, 5, 0.45, -6),                   # classic five-point
           star_alt(*cells[2], R, 4, 0.72, 0.26, 22.5),       # eight rays, alternating
           star_alt(*cells[3], R, 6, 0.62, 0.2)]              # twelve rays
    out.append(page("Velké hvězdy", HOW, big, g))
    # 2 – medium stars and suns, 2 x 3
    cells, cw, ch, g = grid(2, 3)
    R = min(cw, ch) / 2 - 5
    med = [star(*cells[0], R, 8, 0.45), star(*cells[1], R, 9, 0.68), star(*cells[2], R, 10, 0.72),
           star(*cells[3], R, 12, 0.62), star(*cells[4], R, 30, 0.84), star(*cells[5], R, 20, 0.8)]
    out.append(page("Hvězdy a sluníčka", HOW, med, g))
    # 3 – shooting stars (2 x 2) and a row of icicles
    cells, cw, ch, g = grid(2, 2, y1=H - BOTTOM - 70)
    sh = []
    for c in cells:
        sh += shooting(*c, min(cw, ch) / 66)
    y_ice = H - BOTTOM - 64
    g.append(f"M{SIDE:.2f} {y_ice - 4:.2f} H{W - SIDE:.2f}")
    n = 6
    step = (W - 2 * SIDE) / n
    for i in range(n):
        sh.append(icicle(SIDE + step * (i + 0.5), y_ice, 58 - (i % 2) * 10, 9))
    out.append(page("Padající hvězdy a rampouchy", HOW, sh, g))
    # 4 – small stars for a garland, 4 x 5
    cells, cw, ch, g = grid(4, 5)
    R = min(cw, ch) / 2 - 4
    kinds = [lambda c: star(*c, R, 8, 0.5), lambda c: star(*c, R, 6, 0.55), lambda c: star(*c, R, 5, 0.45),
             lambda c: star(*c, R, 9, 0.7), lambda c: star(*c, R, 16, 0.78)]
    small = [kinds[(i + i // 4) % len(kinds)](c) for i, c in enumerate(cells)]
    out.append(page("Hvězdičky na girlandu", HOW + " Navlékni na provázek.", small, g))
    # 5 – doves, sparkles, bead drops, star strips, moon, tree, bauble (3 x 3, after the tree photo)
    cells, cw, ch, g = grid(3, 3)
    R = min(cw, ch) / 2 - 5
    sh = []
    sh += dove(cells[0][0], cells[0][1] + 4, R / 31)
    sh.append(sparkle(*cells[1], R))
    sh += dove(cells[2][0], cells[2][1] + 4, R / 31, flip=True)
    x, y = cells[3]
    sh.append(beads(x, y - ch / 2 + 6, [3.5, 6, 8.5, 6.5, 9.5, 5.5]))
    x, y = cells[4]
    sh.append(star_garland(x, y - ch / 2 + 6, 7.4, 5))
    sh.append(star(*cells[5], R, 12, 0.25))
    sh.append(moon(*cells[6], R * 0.92))
    x, y = cells[7]
    sh.append(tri_tree(x, y - R, R * 1.7, 2 * R))
    x, y = cells[8]
    sh.append(bauble(x, y + R * 0.2, R * 0.75))
    out.append(page("Ptáčci, ozdoby a girlandy", HOW + " Zavěs na nitku.", sh, g))
    return out


def main():
    topdf = sys.argv[1] if len(sys.argv) > 1 else None
    files = []
    for i, svg in enumerate(pages(), 1):
        p = HERE / f"sablony-{i}.svg"
        p.write_text(svg, encoding="utf-8")
        files.append(p)
    if topdf:
        pdfs = []
        for p in files:
            q = p.with_suffix(".pdf")
            subprocess.run(["node", topdf, str(p.resolve()), str(q.resolve()), "210", "297"], check=True)
            pdfs.append(str(q))
        subprocess.run(["pdfunite", *pdfs, str(HERE / "NARIN-vanocni-sablony-A4.pdf")], check=True)
        for q in pdfs:
            pathlib.Path(q).unlink()
    print(len(files), "pages")


if __name__ == "__main__":
    main()
