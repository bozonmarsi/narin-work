// NARIN postcards (Dárky -> Přání). Every design is its own Tilda product "Pohlednice <text on the card>",
// 20 Kč. From 900 Kč of other goods the cart drawer swaps one of them for the 0 Kč product
// "Pohlednice zdarma: <text on the card>", so the design always travels in the product name.

export type PostcardLine = { name: string; motif: string; quantity: number; free: boolean };

const PREFIX = /^pohlednice\b\s*/i;
const FREE = /^zdarma\s*[:\-–—]?\s*/i;

export function isPostcardName(name: string | null | undefined): boolean {
  return PREFIX.test(String(name ?? "").trim());
}

// "Pohlednice zdarma: Krása jsi ty" -> { motif: "Krása jsi ty", free: true }
export function postcardMotif(name: string): { motif: string; free: boolean } {
  let rest = String(name).trim().replace(PREFIX, "");
  const free = FREE.test(rest);
  if (free) rest = rest.replace(FREE, "");
  // Tilda may append chosen options in brackets: "... (Motiv: Krása jsi ty)"
  const opt = rest.match(/\(\s*motiv\s*:\s*([^)]+)\)/i);
  if (opt) rest = rest.replace(opt[0], "").trim() || opt[1];
  return { motif: rest.trim(), free };
}

export function postcardLines(products: { name?: string | null; quantity?: number | null }[]): PostcardLine[] {
  return products
    .filter((p) => isPostcardName(p.name))
    .map((p) => {
      const { motif, free } = postcardMotif(String(p.name));
      return { name: String(p.name), motif, quantity: Number(p.quantity) || 1, free };
    });
}

// Image of a design from product_stickers: the sticker is named "Pohlednice <motif>".
export function postcardImage(
  motif: string,
  stickers: { product_name: string; image_url?: string | null }[],
): string | null {
  const want = ("pohlednice " + motif).toLowerCase().trim();
  const hit = stickers.find((s) => s.product_name.toLowerCase().trim() === want);
  return hit?.image_url ?? null;
}
