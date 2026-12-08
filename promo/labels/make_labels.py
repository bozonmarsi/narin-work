"""Christmas bouquet stickers on the same A4 label sheet as NARIN-nalepky-bile-A4 (4 x 14 labels, 48.5 x 20 mm, gapless). Bigger logo (38 mm), a little Santa hat on the I (as on the Christmas box sticker), 'Veselé Vánoce' under it.
Always the blue NARIN logo, on four soft light grounds (cream, white, pink, ice blue). Backgrounds run edge to edge across the grid, so a slightly
shifted print never shows a white border on a label.
Run: python make_labels.py <topdf.js> -> NARIN-nalepky-vanoce-A4.pdf (page 1 mixed, pages 2-5 one colourway each)."""
import pathlib
import random
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "cards"))
sys.path.insert(0, str(HERE.parent / "box"))
import make_cards as MC                                      # noqa: E402
from make_box import santa_hat                               # noqa: E402

W, H = 210.0, 297.0
COLS, ROWS, LW, LH = 4, 14, 48.5, 20.0
X0, Y0 = (W - COLS * LW) / 2, (H - ROWS * LH) / 2
PT = 72 / 25.4
LOGO_W = 38.0
LOGO_H = LOGO_W * 317 / 1181

BLUE = "#336AD9"
STYLES = [  # background, logo (always the blue NARIN), script, snow dots
    ("#FBF6EC", BLUE, "#C8324A", "#9DB8E3"),
    ("#FFFFFF", BLUE, "#C8324A", "#9DB8E3"),
    ("#F6D6E4", BLUE, "#B0243A", "#FFFFFF"),
    ("#E3EDFB", BLUE, "#C8324A", "#FFFFFF"),
]


EVERYDAY = [  # background, logo, tagline, (no snow) – blue logo on soft light grounds
    ("#FBF6EC", BLUE, BLUE, None),
    ("#FFFFFF", BLUE, BLUE, None),
    ("#F6D6E4", BLUE, BLUE, None),
    ("#E3EDFB", BLUE, BLUE, None),
]


def label_everyday(x, y, style, seed):
    """Everyday sticker: big logo, 'Květiny · Dárky · Rostliny' under it, nothing seasonal."""
    bg, logo_c, tag_c, _ = style
    out = [f'<rect x="{x:.3f}" y="{y:.3f}" width="{LW}" height="{LH}" fill="{bg}"/>']
    lx, ly = x + (LW - LOGO_W) / 2, y + 3.0
    out.append(MC.logo(lx, ly, LOGO_W, logo_c))
    base = ly + 299 / 317 * LOGO_H + 3.4                       # right under the letters
    t, _ = MC.text("Květiny · Dárky · Rostliny", "HankenGrotesk-Medium.ttf", 3.0, x + LW / 2, base, tag_c, "middle", 0.04)
    out.append(t)
    return "".join(out)


def label(x, y, style, seed):
    bg, logo_c, script_c, snow = style
    out = [f'<rect x="{x:.3f}" y="{y:.3f}" width="{LW}" height="{LH}" fill="{bg}"/>']
    if snow:
        rnd = random.Random(seed)
        for _ in range(9):
            sx, sy = rnd.choice([rnd.uniform(x + 1.2, x + 4.2), rnd.uniform(x + LW - 4.2, x + LW - 1.2)]), rnd.uniform(y + 1.5, y + LH - 1.5)
            out.append(f'<circle cx="{sx:.2f}" cy="{sy:.2f}" r="{rnd.uniform(0.25, 0.5):.2f}" fill="{snow}" fill-opacity="0.85"/>')
    lx, ly = x + (LW - LOGO_W) / 2, y + 2.5
    out.append(MC.logo(lx, ly, LOGO_W, logo_c))
    # Santa hat on the I (I centre at 0.7257 of the logo width, letter top at 44/317 of its height)
    hx, hy = lx + 0.7257 * LOGO_W, ly + 44 / 317 * LOGO_H + 0.25
    out.append(f'<g transform="translate({hx:.3f} {hy:.3f}) scale({1 / PT:.5f})">{santa_hat(0, 0, s=0.45, rot=6)}</g>')
    w1, a1 = MC.text("Veselé", "GreatVibes-Regular.ttf", 5.6, 0, 0, script_c)
    w2, a2 = MC.text("Vánoce", "GreatVibes-Regular.ttf", 5.6, 0, 0, script_c)
    gap = 1.6
    sx = x + LW / 2 - (a1 + gap + a2) / 2
    by = ly + 299 / 317 * LOGO_H + 5.3                         # right under the letters
    out.append(f'<g transform="translate({sx:.3f} {by:.3f})">{w1}</g><g transform="translate({sx + a1 + gap:.3f} {by:.3f})">{w2}</g>')
    return "".join(out)


def crop_marks():
    m = []
    for i in range(COLS + 1):
        x = X0 + i * LW
        m.append(f"M{x:.2f} {Y0 - 6:.2f} V{Y0 - 2:.2f} M{x:.2f} {Y0 + ROWS * LH + 2:.2f} V{Y0 + ROWS * LH + 6:.2f}")
    for j in range(ROWS + 1):
        y = Y0 + j * LH
        m.append(f"M{X0 - 6:.2f} {y:.2f} H{X0 - 2:.2f} M{X0 + COLS * LW + 2:.2f} {y:.2f} H{X0 + COLS * LW + 6:.2f}")
    return f'<path d="{" ".join(m)}" stroke="#000000" stroke-width="0.2"/>'


def sheet(pick, styles=STYLES, draw=None):
    draw = draw or label
    body = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>']
    for j in range(ROWS):
        for i in range(COLS):
            body.append(draw(X0 + i * LW, Y0 + j * LH, styles[pick(i, j)], j * 10 + i))
    body.append(crop_marks())
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" '
            f'viewBox="0 0 {W} {H}"><title>NARIN – vánoční nálepky</title>{"".join(body)}</svg>\n')


def build(pages, stem, topdf):
    files = []
    for n, svg in enumerate(pages, 1):
        p = HERE / f"{stem}-{n}.svg"
        p.write_text(svg, encoding="utf-8")
        files.append(p)
    if topdf:
        pdfs = []
        for p in files:
            q = p.with_suffix(".pdf")
            subprocess.run(["node", topdf, str(p.resolve()), str(q.resolve()), "210", "297"], check=True)
            pdfs.append(str(q))
        name = {"nalepky": "NARIN-nalepky-vanoce-A4.pdf", "nalepky-bezne": "NARIN-nalepky-A4.pdf"}[stem]
        subprocess.run(["pdfunite", *pdfs, str(HERE / name)], check=True)
        for q in pdfs:
            pathlib.Path(q).unlink()


def label_white(x, y, style, seed, hat=False):
    """White sticker: blue logo, 'Květiny · Dárky · Rostliny' right under it; hat=True adds the Santa hat on the I."""
    out = [label_everyday(x, y, ("#FFFFFF", BLUE, BLUE, None), seed)]
    if hat:
        lx, ly = x + (LW - LOGO_W) / 2, y + 3.0
        hx, hy = lx + 0.7257 * LOGO_W, ly + 44 / 317 * LOGO_H + 0.25
        out.append(f'<g transform="translate({hx:.3f} {hy:.3f}) scale({1 / PT:.5f})">{santa_hat(0, 0, s=0.45, rot=6)}</g>')
    return "".join(out)


def main():
    topdf = sys.argv[1] if len(sys.argv) > 1 else None
    white = sheet(lambda i, j: 0, [None], lambda x, y, st, sd: label_white(x, y, st, sd))
    xmas = sheet(lambda i, j: 0, [None], lambda x, y, st, sd: label_white(x, y, st, sd, hat=True))
    for stem, svg, name in (("bile", white, "NARIN-nalepky-bile-A4.pdf"), ("bile-vanoce", xmas, "NARIN-nalepky-bile-vanoce-A4.pdf")):
        p = HERE / f"nalepky-{stem}.svg"
        p.write_text(svg, encoding="utf-8")
        if topdf:
            subprocess.run(["node", topdf, str(p.resolve()), str((HERE / name).resolve()), "210", "297"], check=True)
    print("ok")


if __name__ == "__main__":
    main()
