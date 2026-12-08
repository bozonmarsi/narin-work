"""Printable colourless stencils (A4) of the Christmas star shapes, for the shop's customers to download, cut out
and trace onto coloured paper. Shapes are traced from zdroj-hvezdy.jpg into vector outlines; the NARIN logo on top,
a short Czech how-to, the web address at the bottom.
Run: python make_stencils.py -> NARIN-vanocni-sablony-A4.svg (then PDF via topdf.js, 210 x 297)."""
import pathlib
import sys

import cv2
import numpy as np

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "cards"))
import make_cards as MC                                      # noqa: E402  (logo, shaped outlined text)

W, H = 210.0, 297.0
INK, BLUE = "#2B2B2B", "#336AD9"


def shapes():
    im = cv2.imread(str(HERE / "zdroj-hvezdy.jpg")).astype(int)
    m = (((255 - im).sum(axis=2)) > 40).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.resize(m, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)        # smooth the JPEG edge
    m = ((cv2.GaussianBlur(m, (0, 0), 3.5) > 127) * 255).astype(np.uint8)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cs = [cv2.approxPolyDP(c, 4.5, True)[:, 0, :].astype(float) / 3 for c in cs if cv2.contourArea(c) > 3600]
    pts = np.vstack(cs)
    return cs, pts.min(axis=0), pts.max(axis=0)


def main():
    cs, lo, hi = shapes()
    top, bottom, side = 44.0, 20.0, 12.0
    k = min((W - 2 * side) / (hi[0] - lo[0]), (H - top - bottom) / (hi[1] - lo[1]))
    ox = (W - (hi[0] - lo[0]) * k) / 2 - lo[0] * k
    oy = top - lo[1] * k
    d = " ".join("M" + " L".join(f"{x * k + ox:.2f} {y * k + oy:.2f}" for x, y in c) + "Z" for c in cs)
    body = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>',
            f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="0.45" stroke-linejoin="round"/>']
    lw = 46
    body.append(MC.logo(W / 2 - lw / 2, 10, lw, BLUE))
    t, _ = MC.text("Vánoční šablony", "Fraunces-SoftItalic.ttf", 7.5, W / 2, 32, INK, "middle")
    body.append(t)
    t, _ = MC.text("Vytiskni, vystřihni a obkresli na barevný papír. Ozdob si okno, dárky nebo stromeček.",
                   "HankenGrotesk-Regular.ttf", 3.2, W / 2, 38.5, INK, "middle", 0.01)
    body.append(t)
    t, _ = MC.text("vezminarin.cz  ·  Veselé Vánoce přeje NARIN", "HankenGrotesk-Medium.ttf", 3.0, W / 2, H - 8, BLUE, "middle", 0.04)
    body.append(t)
    svg = (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" '
           f'viewBox="0 0 {W} {H}"><title>NARIN – vánoční šablony A4</title>{"".join(body)}</svg>\n')
    (HERE / "NARIN-vanocni-sablony-A4.svg").write_text(svg, encoding="utf-8")
    print(len(cs), "shapes, scale", round(k, 4))


if __name__ == "__main__":
    main()
