"use client";

// Приход: накладные Van Vliet приходят в базу сами (почта -> n8n -> invoice_drafts).
// Флорист открывает накладную, оставляет галочки на том, что ставит в холодильник,
// при необходимости меняет количество (остальное - под заказы с сайта) и жмёт
// "Принять". Цена за стебель появляется сразу.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { btn, card, ghost, kc, nicePrice, plainName, rpcError } from "./shared";

type DraftItem = { quantity: number; unit_price: number; supplier_item_name: string };
type Draft = { id: string; invoice_date: string | null; invoice_number: string | null; supplier_name: string | null; items: DraftItem[]; created_at: string };
type Line = { on: boolean; name: string; display: string; qty: string; ordered: number; unit: number };

// Не цветы: перчатки, Google, упаковка и прочие покупки, попавшие в ту же почту.
const NOT_FLOWER = /google|rukavic|textili|mop\b|fee for|doprav|obal|pytel|papír|papir|stuha|lepic|sáček|sacek|krabic/i;

function looksLikeFlowers(d: Draft) {
  const items = d.items ?? [];
  return items.length > 0 && items.some((i) => i.unit_price > 0 && !NOT_FLOWER.test(i.supplier_item_name));
}

export function Receive({ data, onDone }: { data: CounterData; onDone: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [showOther, setShowOther] = useState(false);

  const load = useCallback(async () => {
    const { data: rows } = await createClient()
      .from("invoice_drafts")
      .select("id, invoice_date, invoice_number, supplier_name, items, created_at")
      .in("status", ["pending", "needs_sender_review"])
      .order("invoice_date", { ascending: false })
      .limit(60);
    setDrafts((rows ?? []) as Draft[]);
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load]);

  const flowerDrafts = drafts.filter(looksLikeFlowers);
  const other = drafts.filter((d) => !looksLikeFlowers(d));

  async function skip(d: Draft) {
    setDrafts((p) => p.filter((x) => x.id !== d.id));
    await createClient().rpc("shop_skip_invoice", { p_draft: d.id });
  }

  if (loading) return <p className="text-sm text-zinc-500">Загрузка накладных…</p>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-500">
        Накладные Van Vliet появляются здесь сами. Открой, сними галочки с того, что ушло на заказы с сайта (или уменьши количество), и
        нажми «Принять в холодильник».
      </p>
      {flowerDrafts.length === 0 && <div className={`${card} p-6 text-center text-sm text-zinc-500`}>Новых накладных нет.</div>}
      {flowerDrafts.map((d) => (
        <DraftCard key={d.id} d={d} data={data} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)} onSkip={() => skip(d)} onDone={async () => {
          setDrafts((p) => p.filter((x) => x.id !== d.id));
          await data.reload();
          onDone();
        }} />
      ))}

      <ManualReceive data={data} />

      {other.length > 0 && (
        <div className="pt-2">
          <button onClick={() => setShowOther(!showOther)} className="text-xs text-zinc-500 hover:text-accent">
            {showOther ? "▴" : "▾"} другие счета, не цветы ({other.length})
          </button>
          {showOther &&
            other.map((d) => (
              <div key={d.id} className="mt-1 flex items-center gap-2 text-xs text-zinc-500">
                <span className="flex-1 truncate">
                  {d.invoice_date} · {(d.items ?? []).map((i) => i.supplier_item_name).join(", ")}
                </span>
                <button onClick={() => skip(d)} className="hover:text-rose-600">убрать</button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function DraftCard({ d, data, open, onToggle, onSkip, onDone }: { d: Draft; data: CounterData; open: boolean; onToggle: () => void; onSkip: () => void; onDone: () => Promise<void> }) {
  const known = useMemo(() => new Map(data.flowers.map((f) => [f.name, f])), [data.flowers]);
  const [lines, setLines] = useState<Line[]>(() =>
    (d.items ?? []).map((i) => ({
      on: i.unit_price > 0 && !NOT_FLOWER.test(i.supplier_item_name),
      name: i.supplier_item_name.trim(),
      display: known.get(i.supplier_item_name.trim())?.display_name ?? plainName(i.supplier_item_name),
      qty: String(i.quantity),
      ordered: i.quantity,
      unit: i.unit_price,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const total = (d.items ?? []).reduce((a, i) => a + i.quantity * i.unit_price, 0) * 1.21;

  function priceFor(l: Line) {
    const f = known.get(l.name);
    const cost = l.unit * 1.21;
    const p = nicePrice(cost * (f?.k ?? data.kDefault));
    if (f && f.price > 0 && Math.abs(p - f.price) <= f.price * 0.1) return f.price;
    return p;
  }

  async function accept() {
    setBusy(true);
    setErr(null);
    const payload = lines
      .filter((l) => l.on && Number(l.qty) > 0)
      .map((l) => ({ name: l.name, display_name: l.display, qty: Number(l.qty), unit_price: l.unit }));
    const { error } = await createClient().rpc("shop_receive", { p_draft: d.id, p_lines: payload, p_date: d.invoice_date ?? undefined });
    setBusy(false);
    if (error) return setErr(rpcError(error.message));
    await onDone();
  }

  const set = (i: number, patch: Partial<Line>) => setLines((p) => p.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const input = "rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";

  return (
    <div className={`${card} p-3`}>
      <button onClick={onToggle} className="flex w-full items-center gap-3 text-left">
        <span className="text-2xl">📦</span>
        <span className="flex-1">
          <span className="block text-sm font-medium">
            Van Vliet · {d.invoice_date ? new Date(d.invoice_date).toLocaleDateString("ru-RU") : "без даты"}
          </span>
          <span className="block text-xs text-zinc-500">
            {(d.items ?? []).length} позиций · {(d.items ?? []).reduce((a, i) => a + i.quantity, 0)} стеблей · {kc(total)} с DPH
          </span>
        </span>
        <span className="text-xs text-accent">{open ? "▴" : "открыть ▾"}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          <div className="hidden grid-cols-[24px_1fr_90px_110px] gap-2 px-1 text-[11px] text-zinc-500 sm:grid">
            <span />
            <span>Цветок (как будет называться у нас)</span>
            <span>В холодильник</span>
            <span className="text-right">Цена за стебель</span>
          </div>
          {lines.map((l, i) => (
            <div key={i} className={`grid grid-cols-[24px_1fr] gap-2 rounded-xl p-1 sm:grid-cols-[24px_1fr_90px_110px] ${l.on ? "" : "opacity-45"}`}>
              <input type="checkbox" checked={l.on} onChange={(e) => set(i, { on: e.target.checked })} className="mt-2" />
              <div className="min-w-0">
                <input value={l.display} onChange={(e) => set(i, { display: e.target.value })} className={`${input} w-full`} />
                <div className="truncate font-mono text-[10px] text-zinc-500">
                  {l.name} · {l.ordered} шт по {(l.unit * 1.21).toFixed(2)} Kč
                  {!known.has(l.name) && <span className="ml-1 text-sky-600">новый</span>}
                </div>
              </div>
              <div className="col-start-2 flex items-center gap-1 sm:col-start-auto">
                <input
                  value={l.qty}
                  onChange={(e) => set(i, { qty: e.target.value.replace(/\D/g, "") })}
                  inputMode="numeric"
                  className={`${input} w-16`}
                />
                {Number(l.qty) < l.ordered && l.on && <span className="text-[10px] text-zinc-500">{l.ordered - Number(l.qty)} на заказы</span>}
              </div>
              <div className="col-start-2 text-sm font-semibold sm:col-start-auto sm:text-right">{l.on ? `${priceFor(l)} Kč` : "—"}</div>
            </div>
          ))}
          {err && <p className="text-xs text-rose-600">Не получилось: {err}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={accept} disabled={busy || !lines.some((l) => l.on && Number(l.qty) > 0)} className={`${btn} bg-accent text-white`}>
              {busy ? "Принимаю…" : `✓ Принять в холодильник (${lines.filter((l) => l.on).reduce((a, l) => a + (Number(l.qty) || 0), 0)} шт)`}
            </button>
            <button onClick={onSkip} className={`${btn} ${ghost}`}>
              Всё ушло на заказы — не в холодильник
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Без накладной: купили где-то ещё или накладная не пришла.
function ManualReceive({ data }: { data: CounterData }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [display, setDisplay] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const known = data.flowers.find((f) => f.name.toLowerCase() === name.trim().toLowerCase());

  async function save() {
    setBusy(true);
    setMsg(null);
    const { error } = await createClient().rpc("shop_receive", {
      p_draft: null,
      p_lines: [{ name: known?.name ?? name.trim(), display_name: display || known?.display_name || plainName(name), qty: Number(qty), unit_price: Number(unit.replace(",", ".")) }],
    });
    setBusy(false);
    if (error) return setMsg(`Не получилось: ${rpcError(error.message)}`);
    setMsg(`Добавлено: ${qty} шт`);
    setName("");
    setDisplay("");
    setQty("");
    setUnit("");
    await data.reload();
  }

  const input = "rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="text-xs text-zinc-500 hover:text-accent">
        ＋ принять без накладной
      </button>
    );
  return (
    <div className={`${card} space-y-2 p-3`}>
      <div className="text-sm font-medium">Без накладной</div>
      <input list="shop-flower-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="Название как у поставщика (Rosa tr …)" className={`${input} w-full`} />
      <datalist id="shop-flower-names">
        {data.flowers.map((f) => (
          <option key={f.name} value={f.name}>
            {f.display_name}
          </option>
        ))}
      </datalist>
      {!known && name.trim() && (
        <input value={display} onChange={(e) => setDisplay(e.target.value)} placeholder={plainName(name)} className={`${input} w-full`} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} placeholder="шт" inputMode="numeric" className={`${input} w-20`} />
        <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="цена стебля без DPH" inputMode="decimal" className={`${input} w-44`} />
        <button onClick={save} disabled={busy || !name.trim() || !Number(qty) || !(Number(unit.replace(",", ".")) > 0)} className={`${btn} bg-accent text-white`}>
          Добавить
        </button>
        <button onClick={() => setOpen(false)} className={`${btn} ${ghost}`}>
          Закрыть
        </button>
      </div>
      {msg && <p className="text-xs text-accent">{msg}</p>}
    </div>
  );
}
