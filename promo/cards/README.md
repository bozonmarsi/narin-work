# NARIN greeting cards (A6)

`make_cards.py` writes `out/*.svg`: A6 = 105 × 148 mm + 3 mm bleed (111 × 154 mm), 1 unit = 1 mm, all text outlined
(HarfBuzz shaping, fonts in `fonts/`: Fraunces (OFL, static "soft" instances) + Ubuntu). PDFs at physical size via the
scratchpad `topdf.js` tool: `node topdf.js out/X.svg out/X.pdf 111 154`.

- Style: soft pastel cards after the references (lime, blush, rose, sage, butter, ivory), soft flower silhouettes and outlines,
  Fraunces (soft) semibold, regular caps and italic; NARIN colours only on the back logo.
- Fronts (20, all after the user's references): 01 Krása jsi ty · 02 Svět je s tebou barevnější · 03 Miluj. Tvoř. Sni. ·
  04 To nejlepší teprve přijde · 05 Úsměv ti sluší · 06 Ať se tvoje sny stanou skutečností! (blue hearts, typewriter) · 07 Láska k sobě nepotřebuje důvod ·
  08 Jsi jedinečná · 09 Tvé sny se splní. Uvidíš. · 10 Když se ti zdá, že je celý svět proti tobě… letadlo vzlétá proti větru (clouds) · 11 Všechno dobře dopadne ·
  12 Ty to zvládneš! · 13 Přeju ti všechno, co je fajn · 14 Všechno nejlepší! a zař ještě víc · 15 to je pro tebe ·
  16 Jaké štěstí, že tě mám! · 17 LÁSKA / Mám s tebou velké štěstí · 18 S tebou jsem doma · 19 Zlato, poslouchej svoje
  srdce · 20 S tebou mi v duši vždycky svítí slunce · 21 Miluju tě mooooc! (very long dachshund in a pink sweater) · 22 Zař tak, jak to umíš jen ty (red, soft flower). (Own occasion cards and "Zař" were removed on request.)
- Back (shared): `zadni-strana` — plain ivory, middle free (for print or handwriting); label daisies in all NARIN colours
  strung evenly along a gentle wave at the bottom with sparkles, dots and two floating daisies above; logo left, QR right + 'Květiny · Dárky · Rostliny' (Hanken Grotesk, a free stand-in for PP Neue Montreal), QR → https://vezminarin.cz/tap.
- `out/serie.png` — all fronts on one sheet. Needs: `pip install segno uharfbuzz fonttools`.

- Every front carries the NARIN tulip A (`amark()`, from `a_mark.svgfrag`, cut out of the shop logo), 12 mm tall,
  in the same spot at the bottom centre: brand blue (#336AD9) A on light cards, white A on dark cards, tulips as in the logo.

## Print package: `tisk/`

`NARIN-pohlednice-A6-oboustranne.pdf` — 44 pages (front 01, back, front 02, back, …), MediaBox 111 × 154 mm
(3 mm bleed), TrimBox 105 × 148 mm, text in curves, RGB. `POKYNY-PRO-TISKARNU.txt` — instructions for the printer (CZ).
Rebuild everything with `python build_print.py <tools dir>`.
