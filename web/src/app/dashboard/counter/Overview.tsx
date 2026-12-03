"use client";

// Обзор прилавка для владельца: деньги за день / неделю / месяц, что в холодильнике
// по закупке и по цене, что стареет, что лучше продаётся, кто на смене.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { ageLabel, card, daysSince, kc, type Sale } from "./shared";

type Period = "today" | "week" | "month";
type WriteOff = { qty: number; created_at: string; shop_lots: { cost_stem: number; name: string } | null };
type Shift = { staff_id: string; started_at: string; ended_at: string | null; staff_breaks?: { started_at: string; ended_at: string | null }[] };

function periodStart(p: Period) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (p === "month") d.setDate(1);
  return d;
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className={`${card} p-3`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`text-xl font-semibold ${tone ?? ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-zinc-500">{sub}</div>}
    </div>
  );
}

export function Overview({ data }: { data: CounterData }) {
  const [period, setPeriod] = useState<Period>("today");
  const [sales, setSales] = useState<Sale[]>([]);
  const [writeoffs, setWriteoffs] = useState<WriteOff[]>([]);
  const [payroll, setPayroll] = useState(0);
  const [hoursTotal, setHoursTotal] = useState(0);

  const load = useCallback(async () => {
    const from = periodStart(period).toISOString();
    const supabase = createClient();
    const [s, w, sh, st] = await Promise.all([
      supabase.from("shop_sales").select("*").gte("created_at", from).limit(2000),
      supabase.from("shop_moves").select("qty, created_at, shop_lots(cost_stem, name)").eq("reason", "writeoff").gte("created_at", from).limit(2000),
      supabase.from("staff_shifts").select("staff_id, started_at, ended_at, staff_breaks(started_at, ended_at)").gte("started_at", from),
      supabase.from("staff").select("id, hourly_rate"),
    ]);
    setSales((s.data ?? []) as Sale[]);
    setWriteoffs((w.data ?? []) as unknown as WriteOff[]);
    const rate = new Map(((st.data ?? []) as { id: string; hourly_rate: number }[]).map((x) => [x.id, Number(x.hourly_rate)]));
    let pay = 0;
    let hrs = 0;
    for (const x of (sh.data ?? []) as Shift[]) {
      const span = (a: string, b: string | null) => ((b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()) / 3600000;
      const h = Math.max(0, span(x.started_at, x.ended_at) - (x.staff_breaks ?? []).reduce((a, b) => a + span(b.started_at, b.ended_at), 0));
      hrs += h;
      pay += h * (rate.get(x.staff_id) ?? 0);
    }
    setPayroll(pay);
    setHoursTotal(hrs);
  }, [period]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load, data.sales]);

  const sold = sales.filter((s) => s.status === "sold");
  const revenue = sold.reduce((a, s) => a + s.price, 0);
  const cost = sold.reduce((a, s) => a + Number(s.cost), 0);
  const gross = revenue - cost;
  const lostBouquets = sales.filter((s) => s.status === "written_off").reduce((a, s) => a + Number(s.cost), 0);
  const lostStems = writeoffs.reduce((a, w) => a + -w.qty * Number(w.shop_lots?.cost_stem ?? 0), 0);
  const lost = lostBouquets + lostStems;
  const left = gross - lost - payroll;

  const inStock = data.stock.filter((f) => f.left > 0);
  const stockCost = inStock.reduce((a, f) => a + f.lots.reduce((b, l) => b + l.qty_left * Number(l.cost_stem), 0), 0);
  const stockPrice = inStock.reduce((a, f) => a + f.left * f.price, 0);
  const stems = inStock.reduce((a, f) => a + f.left, 0);
  const vitrina = data.sales.filter((s) => s.status === "vitrina");
  const aging = inStock
    .map((f) => ({ f, days: daysSince(f.oldest) }))
    .filter((x) => x.days >= 5)
    .sort((a, b) => b.days - a.days);

  const top = (() => {
    const m = new Map<string, { name: string; qty: number; sum: number }>();
    for (const s of sold)
      for (const i of s.items) {
        const r = m.get(i.name) ?? { name: i.display_name, qty: 0, sum: 0 };
        r.qty += i.qty;
        r.sum += i.qty * i.price;
        m.set(i.name, r);
      }
    return [...m.values()].sort((a, b) => b.sum - a.sum).slice(0, 8);
  })();

  const kinds = {
    vitrina: sold.filter((s) => s.kind === "vitrina"),
    client: sold.filter((s) => s.kind === "client"),
    stems: sold.filter((s) => s.kind === "stems"),
  };
  const onShift = data.board.filter((b) => b.on_shift_since);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["today", "Сегодня"],
            ["week", "Эта неделя"],
            ["month", "Этот месяц"],
          ] as [Period, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setPeriod(k)}
            className={`rounded-full px-3 py-1.5 text-sm ${period === k ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500 hover:text-zinc-800"}`}
          >
            {l}
          </button>
        ))}
        <span className="ml-auto text-xs text-zinc-500">
          {onShift.length ? `На смене: ${onShift.map((b) => b.name).join(", ")}` : "Сейчас никто не на смене"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Выручка" value={kc(revenue)} sub={`${sold.length} продаж${sold.length ? ` · средний чек ${kc(revenue / sold.length)}` : ""}`} />
        <Stat label="Цветы в проданном" value={kc(cost)} sub="по закупке с DPH" />
        <Stat label="Заработали на цветах" value={kc(gross)} sub={revenue ? `${Math.round((gross / revenue) * 100)} % от выручки` : undefined} tone="text-emerald-600" />
        <Stat label="Списано" value={kc(lost)} sub={`букеты ${kc(lostBouquets)} · стебли ${kc(lostStems)}`} tone={lost > 0 ? "text-rose-600" : undefined} />
        <Stat label="Зарплаты" value={kc(payroll)} sub={`${hoursTotal.toFixed(1)} ч`} />
        <Stat
          label="Остаётся"
          value={kc(left)}
          sub="заработали − списано − зарплаты"
          tone={left >= 0 ? "text-emerald-600" : "text-rose-600"}
        />
        <Stat label="В холодильнике" value={kc(stockCost)} sub={`${stems} стеблей · продать можно на ${kc(stockPrice)}`} />
        <Stat label="На витрине" value={`${vitrina.length} букетов`} sub={kc(vitrina.reduce((a, s) => a + s.price, 0))} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-semibold">Что продаётся</h2>
          {top.length === 0 ? (
            <p className="text-xs text-zinc-500">Продаж за этот период нет.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {top.map((t) => (
                <li key={t.name} className="flex justify-between gap-2">
                  <span className="truncate">{t.name}</span>
                  <span className="shrink-0 text-zinc-500">
                    {t.qty} шт · <b className="text-zinc-800 dark:text-zinc-100">{kc(t.sum)}</b>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-zinc-500">
            Букеты с витрины: {kinds.vitrina.length} · букеты клиенту: {kinds.client.length} · стеблями: {kinds.stems.length}
          </p>
        </section>

        <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-semibold">Стареет в холодильнике</h2>
          {aging.length === 0 ? (
            <p className="text-xs text-zinc-500">Всё свежее (меньше 5 дней).</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {aging.map(({ f, days }) => (
                <li key={f.name} className="flex justify-between gap-2">
                  <span className="truncate">{f.display_name}</span>
                  <span className={`shrink-0 ${days >= 8 ? "text-rose-600" : "text-amber-600"}`}>
                    {f.left} шт · {ageLabel(days)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
