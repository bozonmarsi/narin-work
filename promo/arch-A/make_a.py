"""A big NARIN tulip 'A' to pin on the blue curtain that covers the arch above the entrance (glass removed for
the decal). Arch opening 1440 x 700 mm (plan_pomeshchenie_i_dver.pdf). The A is 380 mm tall, centred, 90 mm above
the arch base, with a white sticker border (easy scissor cut) and three gold sparkles as separate pieces.
Outputs (1 unit = 1 mm):
  nahled.svg              – preview on the blue curtain
  A-plna-velikost.svg     – the cut-out pieces at full size (for a copy shop: poster print)
  A-dlazdice-A4.pdf       – the same split into A4 pages with 10 mm overlap and alignment marks (home printer)
Run: python make_a.py <scratchpad tools dir>"""
import base64
import math
import pathlib
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).parent
CARDS = HERE.parent / "cards"
TOOLS = pathlib.Path(sys.argv[1])
A_MARK = (CARDS / "a_mark.svgfrag").read_text(encoding="utf-8")
DAISY = (HERE.parent / "shop" / "daisy_path.txt").read_text().strip()      # the label daisy, 100 x 100 centred
HOLE = "M8.5 0A8.5 8.5 0 1 0 -8.5 0A8.5 8.5 0 1 0 8.5 0Z"
BOX = (528.5, 172.5, 690.0, 356.5)
AW, AH = 1440.0, 700.0
A_H = 380.0
K = A_H / (BOX[3] - BOX[1])
A_W = (BOX[2] - BOX[0]) * K
BORDER = 9.0
GOLD, CURTAIN = "#F2C14E", "#2F5FC4"
PAD = 20.0                                          # piece sheet margin


def sparkle(cx, cy, R, rot=0.0):
    pts = []
    for q in range(4):
        a0 = math.radians(rot + 90 * q - 90)
        a1 = a0 + math.pi / 2
        p0 = (cx + R * math.cos(a0), cy + R * math.sin(a0))
        p1 = (cx + R * math.cos(a1), cy + R * math.sin(a1))
        c = (cx + .16 * R * (math.cos(a0) + math.cos(a1)), cy + .16 * R * (math.sin(a0) + math.sin(a1)))
        for i in range(30):
            t = i / 30
            pts.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
                        (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]))
    return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + "Z"


# label daisies round the A: (dx, dy) relative to the A box, diameter, colour, rotation
DAISIES = [(-150, 300, 110, "#FFD84A", 10), (-55, 352, 66, "#F3CDF6", 35), (A_W + 150, 315, 96, "#FF3B2F", 20),
           (A_W + 62, 362, 58, "#8B55F6", 5), (A_W + 205, 200, 46, "#2A9A4B", 40), (-215, 190, 42, "#FF3B2F", 15)]


def daisy(cx, cy, d, color, rot, cut=False):
    """A label daisy on a round white sticker (a circle is the easiest shape to cut), cream centre instead of the hole."""
    k = d / 100
    stroke = ' stroke="#9A9A9A" stroke-width="0.6" stroke-dasharray="3 2"' if cut else ""
    centre = "#FFFFFF" if color == "#FFD84A" else "#FFD84A"
    return (f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{d / 2 + 6:.2f}" fill="#FFFFFF"{stroke}/>'
            f'<path transform="translate({cx:.2f} {cy:.2f}) rotate({rot}) scale({k:.4f})" fill="{color}" d="{DAISY}"/>'
            f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{d * 0.085:.2f}" fill="{centre}"/>')


def a_group(x, y):
    """The A (body white, tulips in colour) with its bounding box top-left at x, y."""
    return f'<g transform="translate({x - BOX[0] * K:.3f} {y - BOX[1] * K:.3f}) scale({K:.5f})">{A_MARK}</g>'


def svg(w, h, body, title):
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" '
            f'viewBox="0 0 {w} {h}"><title>{title}</title>{body}</svg>\n')


def border_path():
    """White sticker border round the A: offset outline traced from a 2 px/mm render, smooth and simple to cut."""
    tmp = HERE / "_mask.svg"
    # svgmask.js always renders a 1440 x 700 mm canvas, so the mask is drawn in that frame
    tmp.write_text(svg(1440, 700, a_group(PAD, PAD), "mask"), encoding="utf-8")
    png = HERE / "_mask.png"
    subprocess.run(["node", str(TOOLS / "svgmask.js"), str(tmp.resolve()), str(png), "2"], check=True)
    a = np.asarray(Image.open(png).convert("RGBA"))[..., 3]
    m = (a > 20).astype(np.uint8) * 255
    k = 2
    r = int(BORDER * k)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    m = cv2.GaussianBlur(m, (0, 0), 3)
    m = (m > 127).astype(np.uint8) * 255
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)
    p = cv2.approxPolyDP(c, 0.8, True)[:, 0, :] / k
    tmp.unlink(); png.unlink()
    return "M" + " L".join(f"{x - PAD:.2f} {y - PAD:.2f}" for x, y in p) + "Z"   # relative to the A box


def pieces(ox, oy, d, cut=True):
    """A + border at (ox, oy) = A box top-left; three sparkles to its right/left."""
    stroke = ' stroke="#9A9A9A" stroke-width="0.6" stroke-dasharray="3 2"' if cut else ""
    out = [f'<path transform="translate({ox:.2f} {oy:.2f})" d="{d}" fill="#FFFFFF"{stroke}/>', a_group(ox, oy)]
    return "".join(out)


_k = A_H / 520
SPARKS = [(-95 * _k, 60 * _k, 55 * _k, 8), (A_W + 80 * _k, 150 * _k, 42 * _k, -10), (A_W + 40 * _k, -10 * _k, 26 * _k, 15)]   # relative to the A box


def sparkles(ox, oy, cut=True):
    out = []
    for dx, dy, R, rot in SPARKS:
        cx, cy = ox + dx, oy + dy
        if cut:
            out.append(f'<path d="{sparkle(cx, cy, R + 7, rot)}" fill="#FFFFFF" stroke="#9A9A9A" stroke-width="0.6" stroke-dasharray="3 2"/>')
        else:
            out.append(f'<path d="{sparkle(cx, cy, R + 7, rot)}" fill="#FFFFFF"/>')
        out.append(f'<path d="{sparkle(cx, cy, R, rot)}" fill="{GOLD}"/>')
    return "".join(out)


def main():
    d = border_path()
    # ---- preview on the curtain
    arch = f"M0 {AH} A{AW / 2} {AH} 0 0 1 {AW} {AH} Z"
    fr = 55
    ox, oy = AW / 2 - A_W / 2, AH - 90 - A_H
    folds = "".join(f'<path d="M{x} 0 V{AH}" stroke="#244FA8" stroke-width="{6 if i % 2 else 3}" stroke-opacity="0.45"/>'
                    for i, x in enumerate(range(30, int(AW), 60)))
    body = (f'<rect x="-80" y="-80" width="{AW + 160}" height="{AH + 120}" fill="#E9DFCF"/>'
            f'<path d="M{-fr} {AH} A{AW / 2 + fr} {AH + fr} 0 0 1 {AW + fr} {AH} Z" fill="#B88A55"/>'
            f'<defs><clipPath id="arch"><path d="{arch}"/></clipPath></defs>'
            f'<g clip-path="url(#arch)"><rect width="{AW}" height="{AH}" fill="{CURTAIN}"/>{folds}</g>'
            + "".join(daisy(ox + dx, oy + dy, dd, c, r) for dx, dy, dd, c, r in DAISIES)
            + pieces(ox, oy, d, cut=False) + sparkles(ox, oy, cut=False))
    (HERE / "nahled.svg").write_text(svg(AW + 160, AH + 120, f'<g transform="translate(80 80)">{body}</g>', "preview"), encoding="utf-8")
    # ---- full-size cut sheet: the A alone (sparkles get their own page)
    x0, y0 = -BORDER - 6, -BORDER - 6
    FW, FH = round(A_W + 2 * BORDER + 12), round(A_H + 2 * BORDER + 12)
    full = f'<rect width="{FW}" height="{FH}" fill="#FFFFFF"/>' + pieces(-x0, -y0, d)
    (HERE / "A-plna-velikost.svg").write_text(svg(FW, FH, full, "NARIN A – full size"), encoding="utf-8")
    subprocess.run(["node", str(TOOLS / "topdf.js"), str((HERE / "A-plna-velikost.svg").resolve()),
                    str((HERE / "A-plna-velikost.pdf").resolve()), str(FW), str(FH)], check=True)
    # ---- A4 tiles (portrait), printable area 190 x 277, 10 mm overlap, + one page with the sparkles
    pw, ph, m, ov = 210, 297, 10, 10
    sw, sh = pw - 2 * m, ph - 2 * m
    nx = math.ceil((FW - ov) / (sw - ov))
    ny = math.ceil((FH - ov) / (sh - ov))
    pages = []
    for j in range(ny):
        for i in range(nx):
            tx, ty = i * (sw - ov), j * (sh - ov)
            lab = f"{chr(65 + j)}{i + 1}"
            pages.append((lab, f'<rect width="{pw}" height="{ph}" fill="#FFFFFF"/>'
                          f'<defs><clipPath id="c"><rect x="{m}" y="{m}" width="{sw}" height="{sh}"/></clipPath></defs>'
                          f'<g clip-path="url(#c)"><g transform="translate({m - tx} {m - ty})">{full}</g></g>'
                          # overlap marks only in the white page margin, never over the artwork:
                          # short ticks where the 10 mm overlap starts (left and top edge of the printed area)
                          f'<path d="M{m + ov} {m - 6} V{m - 1} M{m + ov} {m + sh + 1} V{m + sh + 6} '
                          f'M{m - 6} {m + ov} H{m - 1} M{m + sw + 1} {m + ov} H{m + sw + 6}" stroke="#C04060" stroke-width="0.4"/>'
                          f'<text x="{pw - m}" y="{ph - 3}" font-family="sans-serif" font-size="5" text-anchor="end" fill="#888">{lab}  ·  '
                          f'řada {j + 1}/{ny}, sloupec {i + 1}/{nx}  ·  překryv 10 mm (podle značek na okraji)</text>'))
    sp = [(105, 85, SPARKS[0][2], 8), (70, 215, SPARKS[1][2], -10), (160, 210, SPARKS[2][2], 15)]
    body = f'<rect width="{pw}" height="{ph}" fill="#FFFFFF"/>'
    for cx, cy, R, rot in sp:
        body += (f'<path d="{sparkle(cx, cy, R + 7, rot)}" fill="#FFFFFF" stroke="#9A9A9A" stroke-width="0.6" stroke-dasharray="3 2"/>'
                 f'<path d="{sparkle(cx, cy, R, rot)}" fill="{GOLD}"/>')
    body += f'<text x="{pw - m}" y="{ph - 3}" font-family="sans-serif" font-size="5" text-anchor="end" fill="#888">hvězdičky</text>'
    pages.append(("hvezdicky", body))
    slots = [(72, 72), (140, 165), (45, 180), (170, 60), (60, 255), (150, 255)]   # largest first, no overlaps
    body = f'<rect width="{pw}" height="{ph}" fill="#FFFFFF"/>'
    for (cx, cy), (dx, dy, dd, c, r) in zip(slots, sorted(DAISIES, key=lambda q: -q[2])):
        body += daisy(cx, cy, dd, c, r, cut=True)
    body += f'<text x="{pw - m}" y="{ph - 3}" font-family="sans-serif" font-size="5" text-anchor="end" fill="#888">kopretiny</text>'
    pages.append(("kopretiny", body))
    tiles = []
    for lab, body in pages:
        p = HERE / f"_tile-{lab}.svg"
        p.write_text(svg(pw, ph, body, lab), encoding="utf-8")
        q = p.with_suffix(".pdf")
        subprocess.run(["node", str(TOOLS / "topdf.js"), str(p.resolve()), str(q.resolve()), "210", "297"], check=True)
        tiles.append((p, q))
    subprocess.run(["pdfunite", *[str(q) for _, q in tiles], str(HERE / "A-dlazdice-A4.pdf")], check=True)
    for p, q in tiles:
        p.unlink(); q.unlink()
    print(f"A {A_W:.0f} x {A_H:.0f} mm, sheet {FW} x {FH} mm, A4 pages {len(pages)}")


if __name__ == "__main__":
    main()
