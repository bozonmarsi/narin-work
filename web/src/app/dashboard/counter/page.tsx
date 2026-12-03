"use client";

// Прилавок - офлайн-магазин NARIN. Для флористов (аккаунт склада) и менеджера.
// Флорист: сначала вход по своему PIN (PinGate = кто работает + начало смены),
// потом Холодильник / Приход / Собрать / Витрина. Продажа = заказ с кассы.
// Менеджер: Обзор (деньги) / Холодильник с закупкой / Продажи / Цены / Флористы и зарплаты.
//   Холодильник: что есть, цена за стебель, сколько дней.
//   Приход: накладные Van Vliet (приходят сами) -> в холодильник одной кнопкой.
//   Собрать: флорист выбирает стебли, цена букета считается сразу.
//   Витрина: собранные букеты и продажи за сегодня.


import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/lib/useRealtimeRefresh";
import { useDashboard } from "../layout";
import type { Flower, Lot, Sale, Stock } from "./shared";
import { Fridge } from "./Fridge";
import { Receive } from "./Receive";
import { Build } from "./Build";
import { Vitrina } from "./Vitrina";
import { PinGate, IDLE_MS, loadWho, saveWho, type ShiftState, type Who } from "./PinGate";
import { ShiftBar, ShiftGate } from "./Shift";
import { People, Prices } from "./Settings";
import { Payroll } from "./Payroll";
import { Schedule } from "./Schedule";
import { Overview } from "./Overview";

type Tab = "overview" | "fridge" | "receive" | "build" | "vitrina" | "schedule" | "prices" | "staff";

export type CounterData = {
  flowers: Flower[];
  stock: Stock[];
  sales: Sale[];
  kDefault: number;
  board: { id: string; name: string; on_shift_since: string | null; has_pin: boolean }[];
  who: Who | null;
  reload: () => Promise<void>;
};

export default function CounterPage() {
  const { profile } = useDashboard();
  const isManager = profile?.role === "manager";
  const allowed = isManager || profile?.role === "warehouse";
  const [tab, setTab] = useState<Tab>(profile?.role === "manager" ? "overview" : "fridge");
  const [flowers, setFlowers] = useState<Flower[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [kDefault, setKDefault] = useState(0);
  const [board, setBoard] = useState<CounterData["board"]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [who, setWho] = useState<Who | null>(() => (typeof window === "undefined" ? null : loadWho()));
  const isFlorist = profile?.role === "warehouse";
  const signIn = useCallback((w: Who) => {
    saveWho(w);
    setWho(w);
  }, []);
  const lock = useCallback(() => {
    saveWho(null);
    setWho(null);
  }, []);

  // 20 минут без действий - экран снова закрывается PIN-ом (смена идёт дальше).
  useEffect(() => {
    if (!isFlorist || !who) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
      saveWho(who);
    };
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const t = setInterval(() => Date.now() - last > IDLE_MS && lock(), 30000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(t);
    };
  }, [isFlorist, who, lock]);

  const setShift = useCallback(
    (st: ShiftState) =>
      setWho((w) => {
        if (!w) return w;
        const next = { ...w, ...st };
        saveWho(next);
        return next;
      }),
    [],
  );

  // После обновления страницы - свежее состояние смены из базы.
  useEffect(() => {
    if (!isFlorist || !who?.id) return;
    createClient()
      .rpc("staff_status", { p_staff: who.id })
      .then(({ data: st }) => st && setShift(st as ShiftState));
  }, [isFlorist, who?.id, setShift]);


  const reload = useCallback(async () => {
    const supabase = createClient();
    const since = new Date(Date.now() - 14 * 86400000).toISOString();
    const [f, l, s, st, b] = await Promise.all([
      supabase.from("shop_flowers").select("name, display_name, k, cost_stem, price, photo, hidden").order("display_name"),
      supabase.from("shop_lots").select("id, name, received_on, qty_in, qty_left, cost_stem").gt("qty_left", 0).order("received_on"),
      supabase.from("shop_sales").select("*").or(`status.eq.vitrina,created_at.gte.${since}`).order("created_at", { ascending: false }).limit(500),
      supabase.from("shop_settings").select("k_default").maybeSingle(),
      supabase.rpc("staff_board"),
    ]);
    if (f.error) {
      setLoadErr(f.error.message.includes("does not exist") || f.error.code === "42P01" ? "База ещё не обновлена: нужно применить SQL прилавка." : f.error.message);
      setLoading(false);
      return;
    }
    setLoadErr(null);
    setFlowers((f.data ?? []) as Flower[]);
    setLots((l.data ?? []) as Lot[]);
    setSales((s.data ?? []) as Sale[]);
    setKDefault(Number(st.data?.k_default ?? 0));
    setBoard((b.data ?? []) as CounterData["board"]);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    if (allowed) reload();
  }, [allowed, reload]);
  useRealtimeRefresh("shop_lots", reload);
  useRealtimeRefresh("shop_sales", reload);

  const stock = useMemo<Stock[]>(() => {
    const byName = new Map<string, Lot[]>();
    for (const l of lots) byName.set(l.name, [...(byName.get(l.name) ?? []), l]);
    return flowers
      .filter((f) => !f.hidden)
      .map((f) => {
        const ls = byName.get(f.name) ?? [];
        return { ...f, lots: ls, left: ls.reduce((a, x) => a + x.qty_left, 0), oldest: ls[0]?.received_on ?? null };
      });
  }, [flowers, lots]);

  if (!allowed) {
    return <p className="text-sm text-zinc-500">Раздел для флористов и менеджера.</p>;
  }

  if (isFlorist && !who) {
    return <PinGate onIn={(w) => { signIn(w); reload(); }} />;
  }
  const data: CounterData = { flowers, stock, sales, kDefault, board, who, reload };

  // Смена не начата - экран "Начать смену", под ним расписание (можно взять смены, не начиная работу).
  if (isFlorist && who && (!who.shift_started_at || who.break_started_at)) {
    return (
      <div className="mx-auto max-w-6xl space-y-2">
        <ShiftGate who={who} onState={setShift} onLock={lock} />
        {!who.break_started_at && (
          <div className="pt-2">
            <h2 className="mb-2 text-sm font-semibold">📅 Расписание — можно взять смены</h2>
            <Schedule data={data} isManager={false} />
          </div>
        )}
      </div>
    );
  }
  const onShift = board.filter((b) => b.on_shift_since);
  // Флористу - работа (приход, сборка, витрина, часы); владельцу - деньги и управление.
  const tabs: { key: Tab; label: string }[] = isManager
    ? [
        { key: "overview", label: "📊 Обзор" },
        { key: "fridge", label: "🌷 Холодильник" },
        { key: "vitrina", label: "🧾 Витрина и продажи" },
        { key: "prices", label: "💰 Цены" },
        { key: "schedule", label: "📅 Расписание" },
        { key: "staff", label: "👩‍🌾 Флористы и зарплаты" },
      ]
    : [
        { key: "fridge", label: "🌷 Холодильник" },
        { key: "receive", label: "📦 Приход" },
        { key: "build", label: "💐 Собрать" },
        { key: "vitrina", label: "🪟 Витрина и продажи" },
        { key: "schedule", label: "📅 Расписание" },
      ];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-3.5 py-2 text-sm font-medium ${
              tab === t.key ? "bg-accent text-white" : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
            }`}
          >
            {t.label}
          </button>
        ))}
        {who ? (
          <ShiftBar
            who={who}
            onState={setShift}
            onLock={lock}
            onEnded={() => {
              lock();
              reload();
            }}
          />
        ) : (
          <span className="ml-auto text-xs text-zinc-500">
            {onShift.length ? `На смене: ${onShift.map((b) => b.name).join(", ")}` : "Сейчас никто не на смене"}
          </span>
        )}
      </div>

      {loadErr ? (
        <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-800 dark:text-amber-200">{loadErr}</p>
      ) : loading ? (
        <p className="text-sm text-zinc-500">Загрузка…</p>
      ) : tab === "fridge" ? (
        <Fridge data={data} isManager={isManager} />
      ) : tab === "receive" ? (
        <Receive data={data} onDone={() => setTab("fridge")} />
      ) : tab === "build" ? (
        <Build data={data} onDone={() => setTab("vitrina")} />
      ) : tab === "vitrina" ? (
        <Vitrina data={data} />
      ) : tab === "overview" ? (
        <Overview data={data} />
      ) : tab === "schedule" ? (
        <Schedule data={data} isManager={isManager} />
      ) : tab === "prices" ? (
        <Prices data={data} />
      ) : (
        <div className="space-y-6">
          <People />
          <Payroll data={data} />
        </div>
      )}
    </div>
  );
}
