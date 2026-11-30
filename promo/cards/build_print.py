"""Rebuild everything for the printer: per-card PDFs (out/), the duplex print PDF with exact boxes (tisk/), previews.
Run: python build_print.py   (needs node + the scratchpad svgshot/topdf tools; paths below)."""
import glob
import pathlib
import subprocess
import sys
import zipfile

from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

HERE = pathlib.Path(__file__).parent
TOOLS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("tools")
OUT, TISK = HERE / "out", HERE / "tisk"
MM = 72 / 25.4

subprocess.run([sys.executable, str(HERE / "make_cards.py")], check=True, cwd=HERE)
for old in OUT.glob("*.pdf"):
    old.unlink()
for svg in sorted(OUT.glob("*.svg")):
    subprocess.run(["node", str(TOOLS / "svgshot.js"), str(svg.resolve()), str(svg.with_suffix(".png")), "666", "#ffffff"], check=True)
    subprocess.run(["node", str(TOOLS / "topdf.js"), str(svg.resolve()), str(svg.with_suffix(".pdf").resolve()), "111", "154"], check=True)
fronts = sorted(glob.glob(str(OUT / "[0-9][0-9]-*.pdf")))
ims = [Image.open(f.replace(".pdf", ".png")).convert("RGB") for f in fronts]
w, h = ims[0].size
cols = 8
sheet = Image.new("RGB", (cols * (w + 16) + 16, ((len(ims) + cols - 1) // cols) * (h + 16) + 16), (230, 228, 224))
for i, im in enumerate(ims):
    sheet.paste(im, (16 + (i % cols) * (w + 16), 16 + (i // cols) * (h + 16)))
sheet.save(OUT / "serie.png")
back = PdfReader(str(OUT / "zadni-strana.pdf")).pages[0]
wr = PdfWriter()
for f in fronts:
    for p in (PdfReader(f).pages[0], back):
        top = float(p.mediabox.top)
        media = [0, top - 154 * MM, 111 * MM, top]
        for box in ("mediabox", "cropbox", "bleedbox"):
            setattr(p, box, RectangleObject(media))
        p.trimbox = RectangleObject([3 * MM, top - 151 * MM, 108 * MM, top - 3 * MM])
        wr.add_page(p)
wr.add_metadata({"/Title": f"NARIN pohlednice A6 – oboustranný tisk ({len(fronts)} motivů)"})
TISK.mkdir(exist_ok=True)
pdf = TISK / "NARIN-pohlednice-A6-oboustranne.pdf"
wr.write(str(pdf))
with zipfile.ZipFile(TISK / "NARIN-pohlednice-TISK.zip", "w", zipfile.ZIP_DEFLATED) as z:
    z.write(pdf, pdf.name)
    z.write(TISK / "POKYNY-PRO-TISKARNU.txt", "POKYNY-PRO-TISKARNU.txt")
print(len(fronts), "designs ->", pdf.name, len(PdfReader(str(pdf)).pages), "pages")
