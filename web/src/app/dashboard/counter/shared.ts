// Прилавок (офлайн-магазин): общие типы и помощники.
// Цены считает база (shop_nice_price, shop_sell), здесь - те же формулы для
// мгновенного показа, пока флорист собирает букет.

export type Flower = {
  name: string;
  display_name: string;
  k: number | null;
  cost_stem: number;
  price: number;
  photo: string | null;
  hidden: boolean;
};
export type Lot = { id: string; name: string; received_on: string; qty_in: number; qty_left: number; cost_stem: number };
export type SaleItem = { name: string; display_name: string; qty: number; price: number };
export type Sale = {
  id: string;
  kind: "vitrina" | "client" | "stems";
  status: "vitrina" | "sold" | "written_off";
  items: SaleItem[];
  price: number;
  cost: number;
  photo_url: string | null;
  staff_name: string | null;
  note: string | null;
  created_at: string;
  closed_at: string | null;
};
export type Stock = Flower & { left: number; oldest: string | null; lots: Lot[] };

// Та же формула, что shop_nice_price в базе: вверх до ...9, от 500 - до ...49 / ...99.
export function nicePrice(x: number) {
  if (!x || x <= 0) return 0;
  if (x < 500) return Math.ceil((x + 1) / 10) * 10 - 1;
  return Math.ceil((x + 1) / 50) * 50 - 1;
}

export function kc(n: number) {
  return `${Math.round(n).toLocaleString("cs-CZ")} Kč`;
}

export function daysSince(d: string | null) {
  if (!d) return 0;
  const a = new Date(d.slice(0, 10) + "T00:00:00");
  const b = new Date();
  b.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}

export function ageLabel(days: number) {
  if (days === 0) return "сегодня";
  if (days === 1) return "вчера";
  return `${days} дн.`;
}

// Название из накладной Van Vliet -> обычное ("Rosa tr lady bombastic 50cm" ->
// "Роза кустовая Lady Bombastic"). Флорист может поправить, база запомнит.
const GENUS: [RegExp, string][] = [
  [/^rosa gr\b/i, "Роза"],
  [/^rosa tr\b/i, "Роза кустовая"],
  [/^rosa\b/i, "Роза"],
  [/^chr g\b/i, "Хризантема одноголовая"],
  [/^chr (tr|s)\b/i, "Хризантема кустовая"],
  [/^chr\b/i, "Хризантема"],
  [/^dia (tr|sp)\b/i, "Гвоздика кустовая"],
  [/^dia( st)?\b/i, "Гвоздика"],
  [/^eust \(dbl\)/i, "Эустома махровая"],
  [/^eust\b/i, "Эустома"],
  [/^ranon|^ranunculus/i, "Ранункулюс"],
  [/^nerine/i, "Нерине"],
  [/^agapanthus/i, "Агапантус"],
  [/^anthurium|^anth\b/i, "Антуриум"],
  [/^hyperic/i, "Гиперикум"],
  [/^germini/i, "Гербера мини"],
  [/^gerbera|^gerb\b/i, "Гербера"],
  [/^tulipa|^tul\b/i, "Тюльпан"],
  [/^alstr/i, "Альстромерия"],
  [/^hydr/i, "Гортензия"],
  [/^delph/i, "Дельфиниум"],
  [/^matth/i, "Маттиола"],
  [/^dahlia/i, "Георгин"],
  [/^paeon/i, "Пион"],
  [/^gyps/i, "Гипсофила"],
  [/^limon/i, "Лимониум"],
  [/^(dec\.?\s*)?euc/i, "Эвкалипт"],
  [/^dec\.?\s*bos baby blue/i, "Эвкалипт Baby Blue"],
  [/^ruscus|^dec\.?\s*rus/i, "Рускус"],
  [/^pistach|^dec\.?\s*pist/i, "Фисташка"],
  [/^brassica/i, "Капуста декоративная"],
  [/^zantedes|^calla/i, "Калла"],
  [/^protea/i, "Протея"],
  [/^leucosp/i, "Леукоспермум"],
  [/^leucad/i, "Леукадендрон"],
  [/^scab/i, "Скабиоза"],
  [/^ilex/i, "Илекс"],
  [/^hellebor/i, "Морозник"],
  [/^anem/i, "Анемона"],
  [/^freesia|^frees/i, "Фрезия"],
  [/^lil(ium)?\b|^lil (or|la|as)/i, "Лилия"],
  [/^ornith|^orn\b/i, "Орнитогалум"],
  [/^craspedia/i, "Краспедия"],
  [/^celosia/i, "Целозия"],
  [/^amaranth/i, "Амарант"],
  [/^astilbe/i, "Астильба"],
  [/^allium/i, "Аллиум"],
  [/^hyacin/i, "Гиацинт"],
  [/^narc/i, "Нарцисс"],
  [/^iris/i, "Ирис"],
  [/^syringa/i, "Сирень"],
  [/^viburn/i, "Калина"],
  [/^cymb/i, "Цимбидиум"],
  [/^phalaen/i, "Фаленопсис"],
  [/^vanda/i, "Ванда"],
  [/^thlaspi/i, "Тласпи"],
  [/^eryng/i, "Эрингиум"],
  [/^molucc/i, "Молюцелла"],
  [/^solidago/i, "Солидаго"],
  [/^aster\b/i, "Астра"],
  [/^skimmia/i, "Скиммия"],
  [/^erica|^heather/i, "Вереск"],
  [/^cotton|^gossyp/i, "Хлопок"],
  [/^dec\.?/i, "Зелень"],
];

export function plainName(vv: string) {
  const s = vv.trim();
  for (const [re, ru] of GENUS) {
    const m = s.match(re);
    if (!m) continue;
    const rest = s
      .slice(m[0].length)
      .replace(/\(\s*(am|it|ec|col|imp|nl)\s*\)/gi, " ")
      .replace(/\(\d+\)/g, " ")
      .replace(/\b\d+([.,]\d+)?\s*(cm|gram|gr|st)\b/gi, " ")
      .replace(/\b(ec|it|am)\b/gi, " ")
      .replace(/\bwhi\b/gi, "white")
      .replace(/\s+/g, " ")
      .trim();
    const variety = rest.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    return variety ? `${ru} ${variety}` : ru;
  }
  return s;
}

export const btn = "rounded-full px-3 py-1.5 text-sm font-medium disabled:opacity-50";
export const ghost =
  "border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";
export const card = "rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900";

// Ошибка RPC -> понятный текст.
export function rpcError(msg: string | undefined | null) {
  const m = msg ?? "";
  if (m.includes("forbidden")) return "нет прав";
  if (m.includes("wrong_pin")) return "неверный PIN";
  if (m.includes("pin_taken")) return "такой PIN уже у другого флориста";
  if (m.includes("pin_4_6_digits")) return "PIN — 4–6 цифр";
  if (m.includes("empty")) return "ничего не выбрано";
  if (m.includes("unknown_flower")) return "цветка нет в холодильнике";
  if (m.includes("Could not find the function") || m.includes("does not exist")) return "база ещё не обновлена (SQL не применён)";
  return m || "ошибка";
}
