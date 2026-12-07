"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { decodeHtmlEntities, formatDateTime } from "@/lib/format";
import { statusLabel, statusColor, isPickupOrder } from "@/lib/order-status";
import { NewOrderModal } from "./NewOrderModal";
import { OrderAssembleModal } from "./OrderAssembleModal";
import { postcardLines, postcardImage, isPostcardName } from "@/lib/postcard";

const VISIBLE_STATUSES = ["confirmed", "courier_assigned", "assembling", "assembled", "in_transit"];
const ASSEMBLABLE_STATUSES = ["confirmed", "courier_assigned"];

type OrderLite = {
  id: string;
  order_id: string | null;
  customer_name: string | null;
  recipient_name: string | null;
  delivery_date: string | null;
  delivery_slot: string | null;
  delivery_type: string | null;
  products_text: string | null;
  status: string | null;
  raw_payload: { payment?: { products?: { name?: string; quantity?: number }[] } } | null;
  postcard_comment: string | null;
  recipients_name_postcard: string | null;
  senders_name_postcard: string | null;
};

type StickerLite = { id: string; product_name: string; category: string | null; unit: string | null; order_unit_size: number; price: number | null; image_url: string | null };
type RecipeLite = { bouquet_sticker_id: string; ingredient_sticker_id: string; quantity_needed: number };

type OrderItem = { name: string; quantity: number | null };

function orderItems(order: OrderLite): OrderItem[] {
  const items = order.raw_payload?.payment?.products;
  if (items && items.length > 0) {
    return items.map((p) => ({ name: decodeHtmlEntities(p.name ?? ""), quantity: p.quantity ?? 1 }));
  }
  return (order.products_text ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ name: line, quantity: null }));
}

const MAX_ITEMS_SHOWN = 6;

// Насколько горит время сборки — чтобы флорист видел с первого взгляда
// на список, что брать в первую очередь, а не читал каждую карточку.
function deadlineClass(deliveryDate: string | null): string {
  if (!deliveryDate) return "bg-zinc-100 dark:bg-zinc-800 text-zinc-500";
  const hoursLeft = (new Date(deliveryDate).getTime() - Date.now()) / 3600000;
  if (hoursLeft <= 2) return "bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400";
  if (hoursLeft <= 6) return "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400";
  return "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
}

function deadlineText(order: OrderLite): string {
  if (!order.delivery_date) return "Без даты";
  const d = new Date(order.delivery_date);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();
  const day = isToday ? "Сегодня" : isTomorrow ? "Завтра" : formatDateTime(order.delivery_date).split(",")[0];
  const time = order.delivery_slot || formatDateTime(order.delivery_date).split(",")[1]?.trim();
  return time ? `${day}, ${time}` : day;
}

type RangeKey = "today" | "tomorrow" | "week" | "next_week";

const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Сегодня",
  tomorrow: "Завтра",
  week: "Эта неделя",
  next_week: "Следующая неделя",
};

// Недели — понедельник-воскресенье (ISO), а не "ближайшие 7 дней" — так
// предсказуемее: "следующая неделя" всегда значит одно и то же, а не
// зависит от того, в какой день сейчас смотришь.
function getRange(key: RangeKey): { start: Date; end: Date } {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (key === "today") {
    const end = new Date(startOfToday);
    end.setDate(end.getDate() + 1);
    return { start: startOfToday, end };
  }
  if (key === "tomorrow") {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
  }

  const dayOfWeek = (startOfToday.getDay() + 6) % 7; // 0 = понедельник
  const mondayThisWeek = new Date(startOfToday);
  mondayThisWeek.setDate(mondayThisWeek.getDate() - dayOfWeek);

  if (key === "week") {
    const end = new Date(mondayThisWeek);
    end.setDate(end.getDate() + 7);
    return { start: mondayThisWeek, end };
  }

  const start = new Date(mondayThisWeek);
  start.setDate(start.getDate() + 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dayHeaderLabel(d: Date): string {
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Сегодня";
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return "Завтра";
  return d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
}

function OrderCard({
  order,
  stickers,
  onAssemble,
  onMarkDelivered,
}: {
  order: OrderLite;
  stickers: StickerLite[];
  onAssemble: (order: OrderLite) => void;
  onMarkDelivered: (id: string) => void;
}) {
  const canAssemble = ASSEMBLABLE_STATUSES.includes(order.status ?? "");
  const canMarkDelivered = order.status === "assembled" && isPickupOrder(order.delivery_type);
  const all = orderItems(order);
  const cards = postcardLines(all);
  const items = all.filter((it) => !isPostcardName(it.name));
  const shownItems = items.slice(0, MAX_ITEMS_SHOWN);
  const hiddenCount = items.length - shownItems.length;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        {/* Мелкая служебная строка сверху — номер/статус/дедлайн важны
            для сортировки и статус-борда, но не для того, что физически
            собирать, поэтому она приглушена и уступает место составу. */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
          <span>№{order.order_id ?? "—"}</span>
          <span className={`rounded-full px-2 py-0.5 font-medium ${statusColor(order.status)}`}>{statusLabel(order.status)}</span>
          <span className={`rounded-full px-2 py-0.5 font-bold ${deadlineClass(order.delivery_date)}`}>{deadlineText(order)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canMarkDelivered && (
            <button
              onClick={() => onMarkDelivered(order.id)}
              className="rounded-xl border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Выдано
            </button>
          )}
          {canAssemble && (
            <button
              onClick={() => onAssemble(order)}
              className="rounded-xl bg-accent/10 px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/20"
            >
              Собрать
            </button>
          )}
        </div>
      </div>

      {/* Что собирать — главное содержимое карточки: крупно, жирно,
          чтобы флорист прочитал это в первую очередь, а не искал среди
          служебных деталей. Тот же текст, что он потом ищет глазами,
          когда забыл на середине сборки. */}
      {shownItems.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {shownItems.map((item, i) => (
            <li key={i} className="flex items-baseline gap-1.5 text-[15px] leading-snug">
              {item.quantity != null && <span className="shrink-0 font-bold text-accent">{item.quantity}×</span>}
              <span className="font-medium text-zinc-900 dark:text-zinc-50">{item.name}</span>
            </li>
          ))}
          {hiddenCount > 0 && <li className="text-sm text-zinc-400">+{hiddenCount} ещё</li>}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-zinc-400">Состав не указан</p>
      )}

      {/* Открытка — отдельной плашкой с картинкой: флорист должен видеть, какую открытку
          взять с полки и что на ней написать, а не искать это в составе. */}
      {cards.map((c, i) => {
        const img = postcardImage(c.motif, stickers);
        return (
          <div key={i} className="mt-3 flex gap-3 rounded-xl bg-pink-50 dark:bg-pink-500/10 p-2.5">
            {img && <img src={img} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-pink-700 dark:text-pink-300">
                💌 Открытка «{c.motif}»{c.quantity > 1 ? ` × ${c.quantity}` : ""}
                {c.free && <span className="ml-1.5 rounded-full bg-white/70 px-1.5 py-0.5 text-[11px] font-medium">бесплатно</span>}
              </p>
              {order.postcard_comment ? (
                <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-zinc-700 dark:text-zinc-200">«{order.postcard_comment}»</p>
              ) : (
                <p className="mt-0.5 font-medium text-red-600 dark:text-red-400">Текст не указан — позвонить клиенту</p>
              )}
            </div>
          </div>
        );
      })}

      <p className="mt-2 text-xs text-zinc-400">Кому: {order.recipient_name ?? order.customer_name ?? "—"}</p>
    </div>
  );
}

export function OrdersView() {
  const [orders, setOrders] = useState<OrderLite[]>([]);
  const [stickers, setStickers] = useState<StickerLite[]>([]);
  const [recipes, setRecipes] = useState<RecipeLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [assembleOrder, setAssembleOrder] = useState<OrderLite | null>(null);
  const [range, setRange] = useState<RangeKey>("today");

  async function load() {
    const supabase = createClient();
    const [ordersRes, stickersRes, recipesRes] = await Promise.all([
      supabase
        .from("tilda_orders")
        .select("id, order_id, customer_name, recipient_name, delivery_date, delivery_slot, delivery_type, products_text, status, raw_payload, postcard_comment, recipients_name_postcard, senders_name_postcard")
        .in("status", VISIBLE_STATUSES)
        .order("delivery_date", { ascending: true }),
      supabase.from("product_stickers").select("id, product_name, category, unit, order_unit_size, price, image_url"),
      supabase.from("product_recipes").select("bouquet_sticker_id, ingredient_sticker_id, quantity_needed"),
    ]);
    setOrders(ordersRes.data ?? []);
    setStickers(stickersRes.data ?? []);
    setRecipes(recipesRes.data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function markDelivered(orderId: string) {
    const supabase = createClient();
    await supabase.from("tilda_orders").update({ status: "delivered" }).eq("id", orderId);
    load();
  }

  const { start, end } = useMemo(() => getRange(range), [range]);

  const visibleOrders = useMemo(
    () =>
      orders.filter((o) => {
        const d = o.delivery_date ? new Date(o.delivery_date) : new Date();
        return d >= start && d < end;
      }),
    [orders, start, end],
  );

  const toAssemble = visibleOrders.filter((o) => ASSEMBLABLE_STATUSES.includes(o.status ?? ""));
  const nearestDeadline = toAssemble
    .filter((o) => o.delivery_date)
    .sort((a, b) => new Date(a.delivery_date!).getTime() - new Date(b.delivery_date!).getTime())[0];

  // На день — плоский список, на неделю — с заголовками по датам, иначе
  // 10+ заказов на неделю превращаются в нечитаемую стену карточек.
  const grouped = range === "week" || range === "next_week";
  const groups = useMemo(() => {
    if (!grouped) return null;
    const map = new Map<string, { date: Date; orders: OrderLite[] }>();
    for (const o of visibleOrders) {
      const d = o.delivery_date ? new Date(o.delivery_date) : new Date();
      const key = dayKey(d);
      if (!map.has(key)) map.set(key, { date: d, orders: [] });
      map.get(key)!.orders.push(o);
    }
    return [...map.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [grouped, visibleOrders]);

  if (loading) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">Загрузка…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Заказы</h1>
        <button
          onClick={() => setNewOrderOpen(true)}
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover"
        >
          + Новый заказ
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(RANGE_LABELS) as RangeKey[]).map((key) => (
          <button
            key={key}
            onClick={() => setRange(key)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium border transition-colors ${
              range === key
                ? "bg-accent border-accent text-white"
                : "border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            {RANGE_LABELS[key]}
          </button>
        ))}
      </div>

      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {visibleOrders.length} {visibleOrders.length === 1 ? "заказ" : "заказов"}
        {toAssemble.length > 0 && (
          <>
            {" "}
            · собрать: <span className="font-semibold text-accent">{toAssemble.length}</span>
            {nearestDeadline && <> · ближайший к {deadlineText(nearestDeadline).split(", ")[1] ?? deadlineText(nearestDeadline)}</>}
          </>
        )}
      </p>

      {visibleOrders.length === 0 && (
        <p className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-10 text-center text-sm text-zinc-400">
          Нет заказов на {RANGE_LABELS[range].toLowerCase()}
        </p>
      )}

      {grouped && groups ? (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={dayKey(g.date)}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                {dayHeaderLabel(g.date)} · {g.orders.length}
              </p>
              <div className="space-y-2.5">
                {g.orders.map((order) => (
                  <OrderCard key={order.id} order={order} stickers={stickers} onAssemble={setAssembleOrder} onMarkDelivered={markDelivered} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleOrders.map((order) => (
            <OrderCard key={order.id} order={order} stickers={stickers} onAssemble={setAssembleOrder} onMarkDelivered={markDelivered} />
          ))}
        </div>
      )}

      {newOrderOpen && (
        <NewOrderModal
          stickers={stickers.filter((s) => s.product_name !== "__default__")}
          onClose={() => setNewOrderOpen(false)}
          onCreated={load}
        />
      )}

      {assembleOrder && (
        <OrderAssembleModal
          order={assembleOrder}
          stickers={stickers}
          recipes={recipes}
          onClose={() => setAssembleOrder(null)}
          onDone={() => {
            setAssembleOrder(null);
            load();
          }}
        />
      )}
    </div>
  );
}
