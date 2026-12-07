"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useDashboard } from "../layout";
import { decodeHtmlEntities } from "@/lib/format";
import { Modal } from "./Modal";
import { postcardLines, postcardImage, isPostcardName } from "@/lib/postcard";

export type OrderLite = {
  id: string;
  order_id: string | null;
  customer_name: string | null;
  recipient_name: string | null;
  products_text: string | null;
  raw_payload: { payment?: { products?: { name?: string; quantity?: number; portion?: string | number | null }[] } } | null;
  postcard_comment?: string | null;
  recipients_name_postcard?: string | null;
  senders_name_postcard?: string | null;
};

type StickerLite = { id: string; product_name: string; category: string | null; unit: string | null; order_unit_size: number; image_url?: string | null };
type RecipeLite = { bouquet_sticker_id: string; ingredient_sticker_id: string; quantity_needed: number };
type BatchLite = { id: string; product_sticker_id: string; remaining: number; purchase_date: string };
type BatchAlloc = { batchId: string; available: number; purchaseDate: string; take: string };
type NeedRow = { ingredientId: string; ingredientName: string; unit: string | null; neededQty: number; batches: BatchAlloc[] };

// inPieces — позиция из "весового" товара Tilda (в заказе есть portion, unit pc,
// цена за штуку): quantity там уже в штуках (10 = 10 стеблей), а не в упаковках.
// В старых заказах и в кассе portion нет, и quantity — число упаковок по
// order_unit_size стеблей (см. lineItemStems).
export type LineItem = { name: string; rawName: string; quantity: number; inPieces: boolean };

export function parseLineItems(order: OrderLite): LineItem[] {
  const items = order.raw_payload?.payment?.products;
  if (items && items.length > 0) {
    return items.map((p) => ({
      rawName: p.name ?? "",
      name: decodeHtmlEntities(p.name ?? ""),
      quantity: Number(p.quantity ?? 1),
      inPieces: Number(p.portion) > 0,
    }));
  }
  return (order.products_text ?? "")
    .split("\n")
    .map((line) => {
      const m = line.match(/^(.*?)\s*x\s*(\d+)\s*$/i);
      if (!m) return { name: line.trim(), rawName: line.trim(), quantity: 1, inPieces: false };
      return { name: m[1].trim(), rawName: m[1].trim(), quantity: parseInt(m[2], 10) || 1, inPieces: false };
    })
    .filter((i) => i.name);
}

// Сколько стеблей охапки реально заказано в позиции. Умножать на размер
// упаковки можно только для старого формата — иначе заказ на 10 штук
// превращается в 100 (и в "К заказу", и в списании со склада при сборке).
export function lineItemStems(item: LineItem, orderUnitSize: number): number {
  return item.inPieces ? item.quantity : item.quantity * orderUnitSize;
}

export function OrderAssembleModal({
  order,
  stickers,
  recipes,
  onClose,
  onDone,
}: {
  order: OrderLite;
  stickers: StickerLite[];
  recipes: RecipeLite[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { user } = useDashboard();
  const [needs, setNeeds] = useState<NeedRow[]>([]);
  const [noRecipe, setNoRecipe] = useState<{ name: string; qty: number }[]>([]);
  const [adHocPicks, setAdHocPicks] = useState<Record<string, { ingredientId: string; qty: string }>>({});
  const [planLoading, setPlanLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardDone, setCardDone] = useState(false);

  const rawMaterials = stickers.filter((s) => s.category === "ohapka");
  const items = parseLineItems(order);
  const cards = postcardLines(items);

  function findSticker(rawName: string, decodedName: string) {
    return stickers.find((s) => s.product_name === rawName) ?? stickers.find((s) => decodeHtmlEntities(s.product_name) === decodedName);
  }

  useEffect(() => {
    (async () => {
      const noRecipeItems: { name: string; qty: number }[] = [];
      const needMap = new Map<string, number>();

      for (const item of items) {
        if (isPostcardName(item.name)) continue; // открытка — не цветы, у неё своя плашка ниже
        const sticker = findSticker(item.rawName, item.name);
        if (!sticker) {
          noRecipeItems.push({ name: item.name, qty: item.quantity });
          continue;
        }
        if (sticker.category === "ohapka") {
          needMap.set(sticker.id, (needMap.get(sticker.id) ?? 0) + lineItemStems(item, sticker.order_unit_size));
          continue;
        }
        const bouquetRecipe = recipes.filter((r) => r.bouquet_sticker_id === sticker.id);
        if (bouquetRecipe.length === 0) {
          noRecipeItems.push({ name: item.name, qty: item.quantity });
          continue;
        }
        for (const r of bouquetRecipe) {
          needMap.set(r.ingredient_sticker_id, (needMap.get(r.ingredient_sticker_id) ?? 0) + r.quantity_needed * item.quantity);
        }
      }

      const ingredientIds = [...needMap.keys()];
      const supabase = createClient();
      const { data: batchData } = ingredientIds.length
        ? await supabase
            .from("batches")
            .select("id, product_sticker_id, remaining, purchase_date")
            .in("product_sticker_id", ingredientIds)
            .gt("remaining", 0)
            .order("purchase_date", { ascending: true })
        : { data: [] as BatchLite[] };

      const rows: NeedRow[] = ingredientIds.map((id) => {
        const sticker = stickers.find((s) => s.id === id);
        const availableBatches = (batchData ?? []).filter((b) => b.product_sticker_id === id);
        let toFill = needMap.get(id) ?? 0;
        const batches: BatchAlloc[] = availableBatches.map((b) => {
          const take = Math.min(b.remaining, Math.max(toFill, 0));
          toFill -= take;
          return { batchId: b.id, available: b.remaining, purchaseDate: b.purchase_date, take: take > 0 ? String(take) : "" };
        });
        return {
          ingredientId: id,
          ingredientName: sticker ? decodeHtmlEntities(sticker.product_name) : "—",
          unit: sticker?.unit ?? null,
          neededQty: needMap.get(id) ?? 0,
          batches,
        };
      });

      setNeeds(rows);
      setNoRecipe(noRecipeItems);
      setPlanLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  function updateTake(ingredientId: string, batchId: string, value: string) {
    setNeeds((prev) =>
      prev.map((n) =>
        n.ingredientId !== ingredientId ? n : { ...n, batches: n.batches.map((b) => (b.batchId === batchId ? { ...b, take: value } : b)) }
      )
    );
  }

  async function addAdHocToNeeds(lineName: string) {
    const pick = adHocPicks[lineName];
    if (!pick?.ingredientId || !(parseFloat(pick.qty) > 0)) return;
    const qty = parseFloat(pick.qty);
    const sticker = stickers.find((s) => s.id === pick.ingredientId);

    setNoRecipe((prev) => prev.filter((n) => n.name !== lineName));
    setNeeds((prev) => {
      const existing = prev.find((n) => n.ingredientId === pick.ingredientId);
      if (existing) return prev.map((n) => (n.ingredientId === pick.ingredientId ? { ...n, neededQty: n.neededQty + qty } : n));
      return [...prev, { ingredientId: pick.ingredientId, ingredientName: sticker ? decodeHtmlEntities(sticker.product_name) : "—", unit: sticker?.unit ?? null, neededQty: qty, batches: [] }];
    });

    const supabase = createClient();
    const { data: batchData } = await supabase
      .from("batches")
      .select("id, product_sticker_id, remaining, purchase_date")
      .eq("product_sticker_id", pick.ingredientId)
      .gt("remaining", 0)
      .order("purchase_date", { ascending: true });

    setNeeds((prev) =>
      prev.map((n) => {
        if (n.ingredientId !== pick.ingredientId || n.batches.length > 0) return n;
        let toFill = n.neededQty;
        const batches: BatchAlloc[] = (batchData ?? []).map((b) => {
          const take = Math.min(b.remaining, Math.max(toFill, 0));
          toFill -= take;
          return { batchId: b.id, available: b.remaining, purchaseDate: b.purchase_date, take: take > 0 ? String(take) : "" };
        });
        return { ...n, batches };
      })
    );
  }

  async function confirm() {
    setConfirming(true);
    setError(null);
    const supabase = createClient();
    try {
      for (const need of needs) {
        for (const b of need.batches) {
          const take = parseFloat(b.take);
          if (!(take > 0)) continue;
          const { error: moveErr } = await supabase.from("stock_movements").insert({
            batch_id: b.batchId,
            change_qty: -take,
            reason: "sold",
            reference_type: "order",
            reference_id: order.id,
            created_by: user.id,
          });
          if (moveErr) throw new Error(moveErr.message);
        }
      }
      const { error: statusErr } = await supabase.from("tilda_orders").update({ status: "assembled" }).eq("id", order.id);
      if (statusErr) throw new Error(statusErr.message);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка сборки");
    } finally {
      setConfirming(false);
    }
  }

  return (
    <Modal title={`Сборка №${order.order_id ?? "—"}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/50 p-3">
          <p className="text-sm font-medium">{order.recipient_name ?? order.customer_name ?? "—"}</p>
          <div className="mt-1 space-y-0.5">
            {items.map((it, i) => (
              <p key={i} className="text-xs text-zinc-500 dark:text-zinc-400">
                {it.name} × {it.quantity}
              </p>
            ))}
          </div>
        </div>

        {planLoading ? (
          <p className="text-sm text-zinc-400">Считаем расход…</p>
        ) : (
          <>
            {needs.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">Списать со склада</p>
                {needs.map((n) => {
                  const totalTaken = n.batches.reduce((sum, b) => sum + (parseFloat(b.take) || 0), 0);
                  const short = totalTaken < n.neededQty;
                  return (
                    <div key={n.ingredientId} className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3">
                      <p className="text-sm font-medium">
                        {n.ingredientName} — нужно {n.neededQty} {n.unit ?? ""}
                        {short && <span className="ml-2 text-amber-600 dark:text-amber-400">не хватает {n.neededQty - totalTaken}</span>}
                      </p>
                      {n.batches.length === 0 ? (
                        <p className="mt-1 text-xs text-red-500">Нет партий на складе</p>
                      ) : (
                        <div className="mt-2 space-y-1.5">
                          {n.batches.map((b) => (
                            <div key={b.batchId} className="flex items-center gap-2 text-xs">
                              <span className="flex-1 text-zinc-400">
                                партия от {new Date(b.purchaseDate).toLocaleDateString("ru-RU")} (доступно {b.available})
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={b.available}
                                value={b.take}
                                onChange={(e) => updateTake(n.ingredientId, b.batchId, e.target.value)}
                                className="w-20 rounded-md border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {noRecipe.map((nr) => (
              <div key={nr.name} className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/40 p-3">
                <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                  «{nr.name}» × {nr.qty} — нет рецепта, укажи состав вручную
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <select
                    value={adHocPicks[nr.name]?.ingredientId ?? ""}
                    onChange={(e) => setAdHocPicks((p) => ({ ...p, [nr.name]: { ingredientId: e.target.value, qty: p[nr.name]?.qty ?? "1" } }))}
                    className="min-w-0 flex-1 rounded-md border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1.5 text-sm"
                  >
                    <option value="">Что использовали…</option>
                    {rawMaterials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {decodeHtmlEntities(m.product_name)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={adHocPicks[nr.name]?.qty ?? "1"}
                    onChange={(e) => setAdHocPicks((p) => ({ ...p, [nr.name]: { ingredientId: p[nr.name]?.ingredientId ?? "", qty: e.target.value } }))}
                    className="w-16 rounded-md border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1.5 text-sm"
                  />
                  <button onClick={() => addAdHocToNeeds(nr.name)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white">
                    Добавить
                  </button>
                </div>
              </div>
            ))}

            {cards.length > 0 && (
              <div className="rounded-2xl border-2 border-pink-200 dark:border-pink-500/40 bg-pink-50/60 dark:bg-pink-500/10 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-pink-600 dark:text-pink-300">Открытка</p>
                {cards.map((c, i) => {
                  const img = postcardImage(c.motif, stickers);
                  return (
                    <div key={i} className="mt-2 flex items-center gap-4">
                      {img && <img src={img} alt="" className="h-32 w-32 shrink-0 rounded-xl object-cover" />}
                      <div className="text-sm">
                        <p className="text-base font-semibold">«{c.motif}»{c.quantity > 1 ? ` × ${c.quantity}` : ""}</p>
                        <p className="text-zinc-500">{c.free ? "Бесплатная (заказ от 900 Kč)" : "Платная, 20 Kč"}</p>
                      </div>
                    </div>
                  );
                })}
                <div className="mt-3 space-y-1.5 rounded-xl bg-white dark:bg-zinc-900 p-3 text-sm">
                  <p><span className="text-zinc-400">Кому: </span>{order.recipients_name_postcard || "—"}</p>
                  <p><span className="text-zinc-400">Подпись: </span>{/anonym/i.test(order.senders_name_postcard ?? "") ? "анонимно, без имени" : order.customer_name || "имя заказчика"}</p>
                  {order.postcard_comment ? (
                    <p className="whitespace-pre-line pt-1 text-[15px] leading-snug text-zinc-900 dark:text-zinc-50">{order.postcard_comment}</p>
                  ) : (
                    <p className="pt-1 font-medium text-red-600 dark:text-red-400">Текст не указан — уточнить у клиента перед сборкой</p>
                  )}
                </div>
                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <input type="checkbox" checked={cardDone} onChange={(e) => setCardDone(e.target.checked)} className="h-5 w-5 accent-pink-600" />
                  Открытка подписана и вложена
                </label>
              </div>
            )}

            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

            <button
              onClick={confirm}
              disabled={confirming || (cards.length > 0 && !cardDone)}
              className="w-full rounded-xl bg-accent py-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              {confirming ? "Списываем…" : "Подтвердить сборку"}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
