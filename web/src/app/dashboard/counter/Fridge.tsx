"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { ageLabel, btn, card, daysSince, ghost, kc, nicePrice, rpcError, type Stock } from "./shared";

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

// Лист цен для холодильника: открывается отдельным окном и сразу печатается.
function printPrices(items: Stock[]) {
  const w = window.open("", "_blank");
  if (!w) return;
  const cards = items
    .map((f) => `<div class="c"><div class="n">${esc(f.display_name)}</div><div class="p">${f.price} Kč</div><div class="u">za 1 ks</div></div>`)
    .join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Ceny NARIN</title><style>
    @page{size:A4;margin:10mm}body{font-family:-apple-system,Helvetica,Arial,sans-serif;margin:0}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}
    .c{border:1px solid #999;border-radius:3mm;padding:5mm 4mm;text-align:center;break-inside:avoid}
    .n{font-size:13pt;line-height:1.2;min-height:2.4em}.p{font-size:30pt;font-weight:700;margin-top:2mm}.u{font-size:9pt;color:#666}
  </style></head><body><div class="g">${cards}</div><script>onload=()=>{print()}</script></body></html>`);
  w.document.close();
}

export function Fridge({ data, isManager }: { data: CounterData; isManager: boolean }) {
  const [q, setQ] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.stock
      .filter((f) => (showEmpty ? true : f.left > 0))
      .filter((f) => !s || f.display_name.toLowerCase().includes(s) || f.name.toLowerCase().includes(s))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "ru"));
  }, [data.stock, q, showEmpty]);

  const inStock = data.stock.filter((f) => f.left > 0);
  const total = inStock.reduce((a, f) => a + f.left, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Найти цветок…"
          className="min-w-0 flex-1 rounded-full border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-4 py-2 text-sm"
        />
        <label className="flex items-center gap-1.5 text-xs text-zinc-500">
          <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> закончившиеся
        </label>
        <button onClick={() => printPrices([...inStock].sort((a, b) => a.display_name.localeCompare(b.display_name, "ru")))} className={`${btn} ${ghost}`}>
          🖨 Лист цен
        </button>
      </div>
      <p className="text-xs text-zinc-500">
        В холодильнике {inStock.length} видов, {total} стеблей. Цена — за 1 стебель. Нажми на цветок: списать, пересчитать, переименовать.
      </p>

      {list.length === 0 ? (
        <div className={`${card} p-6 text-center text-sm text-zinc-500`}>
          {data.stock.length === 0 ? "Холодильник пуст. Прими накладную на вкладке «Приход»." : "Ничего не найдено."}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((f) => {
            const days = daysSince(f.oldest);
            const tone = f.left === 0 ? "text-zinc-400" : days >= 8 ? "text-rose-600" : days >= 5 ? "text-amber-600" : "text-emerald-600";
            return (
              <button
                key={f.name}
                onClick={() => setOpen(open === f.name ? null : f.name)}
                className={`${card} flex gap-2 p-2 text-left ${open === f.name ? "ring-2 ring-accent" : ""} ${f.left === 0 ? "opacity-60" : ""}`}
              >
                {f.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800 text-2xl">🌸</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-tight">{f.display_name}</span>
                  <span className="mt-0.5 block text-xl font-semibold">{f.price} Kč</span>
                  <span className={`block text-[11px] ${tone}`}>
                    {f.left} шт{f.left > 0 ? ` · ${ageLabel(days)}` : ""}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {open && (() => {
        const f = data.stock.find((x) => x.name === open);
        return f ? <FlowerPanel key={f.name} f={f} data={data} isManager={isManager} onClose={() => setOpen(null)} /> : null;
      })()}
    </div>
  );
}

function FlowerPanel({ f, data, isManager, onClose }: { f: Stock; data: CounterData; isManager: boolean; onClose: () => void }) {
  const [name, setName] = useState(f.display_name);
  const [woQty, setWoQty] = useState("");
  const [woNote, setWoNote] = useState("");
  const [count, setCount] = useState("");
  const [k, setK] = useState(f.k != null ? String(f.k) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true);
    setMsg(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setMsg(`Не получилось: ${rpcError(error.message)}`);
    setMsg(ok);
    await data.reload();
  }
  const sb = () => createClient();
  const input = "w-20 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 max-h-[80vh] overflow-y-auto border-t border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[420px] sm:rounded-2xl sm:border">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{f.display_name}</div>
          <div className="font-mono text-[11px] text-zinc-500">{f.name}</div>
        </div>
        <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700">✕</button>
      </div>

      <div className="mb-3 text-sm">
        <b className="text-lg">{f.price} Kč</b> за стебель · в холодильнике {f.left} шт
        {isManager && (
          <div className="text-xs text-zinc-500">
            закупка {f.cost_stem.toFixed(2)} Kč с DPH · коэффициент {f.k ?? data.kDefault}
            {f.k == null ? " (общий)" : " (свой)"}
          </div>
        )}
      </div>

      {f.lots.length > 0 && (
        <div className="mb-3 space-y-0.5 text-xs text-zinc-500">
          {f.lots.map((l) => (
            <div key={l.id}>
              партия {new Date(l.received_on).toLocaleDateString("ru-RU")} ({ageLabel(daysSince(l.received_on))}): осталось {l.qty_left} из {l.qty_in}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-24 text-zinc-500">Списать</span>
          <input value={woQty} onChange={(e) => setWoQty(e.target.value.replace(/\D/g, ""))} placeholder="шт" inputMode="numeric" className={input} />
          <input value={woNote} onChange={(e) => setWoNote(e.target.value)} placeholder="почему (завял, сломан)" className={`${input} w-40 flex-1`} />
          <button
            disabled={busy || !woQty}
            onClick={() => run(() => sb().rpc("shop_writeoff", { p_name: f.name, p_qty: Number(woQty), p_note: woNote || null }), `Списано ${woQty} шт`)}
            className={`${btn} ${ghost}`}
          >
            OK
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-24 text-zinc-500">На самом деле</span>
          <input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} placeholder={String(f.left)} inputMode="numeric" className={input} />
          <span className="text-xs text-zinc-500">шт в холодильнике</span>
          <button
            disabled={busy || count === ""}
            onClick={() => run(() => sb().rpc("shop_recount", { p_name: f.name, p_actual: Number(count) }), "Пересчитано")}
            className={`${btn} ${ghost}`}
          >
            OK
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-24 text-zinc-500">Название</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} w-40 flex-1`} />
          <button
            disabled={busy || !name.trim() || name === f.display_name}
            onClick={() => run(() => sb().rpc("shop_rename", { p_name: f.name, p_display: name }), "Название сохранено")}
            className={`${btn} ${ghost}`}
          >
            OK
          </button>
        </div>
        {isManager && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-24 text-zinc-500">Свой коэф.</span>
            <input value={k} onChange={(e) => setK(e.target.value.replace(",", "."))} placeholder={String(data.kDefault)} inputMode="decimal" className={input} />
            <span className="text-xs text-zinc-500">
              {k && Number(k) > 0 ? `→ ${kc(nicePrice(f.cost_stem * Number(k)))}` : "пусто = общий"}
            </span>
            <button
              disabled={busy || (k !== "" && !(Number(k) >= 1 && Number(k) <= 5))}
              onClick={() => run(() => sb().rpc("shop_set_k", { p_name: f.name, p_k: k === "" ? null : Number(k) }), "Цена пересчитана")}
              className={`${btn} ${ghost}`}
            >
              OK
            </button>
          </div>
        )}
        {f.left === 0 && (
          <button
            disabled={busy}
            onClick={() => run(() => sb().rpc("shop_rename", { p_name: f.name, p_display: f.display_name, p_hidden: true }), "Убран из списка")}
            className="text-xs text-zinc-500 hover:text-rose-600"
          >
            убрать из списка закончившихся
          </button>
        )}
      </div>
      {msg && <p className="mt-3 text-xs text-accent">{msg}</p>}
    </div>
  );
}

