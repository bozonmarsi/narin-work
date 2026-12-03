"use client";

// Расписание: менеджер задаёт смены на неделю (можно шаблоном), флористы забирают
// свободные себе. Отказаться флорист может сам только больше чем за сутки.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { ConfirmSheet } from "./Shift";
import { btn, card, ghost, rpcError } from "./shared";

type Slot = { id: string; day: string; start_time: string; end_time: string; staff_id: string | null; note: string | null };
type Ask = { title: string; text?: string; yes: string; danger?: boolean; run: () => Promise<void> };

const COLORS = ["bg-rose-100 text-rose-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-800", "bg-emerald-100 text-emerald-800", "bg-violet-100 text-violet-800"];
const DOW = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const input = "rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";
const t5 = (t: string) => t.slice(0, 5);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoursOf = (s: Slot) => {
  const [a, b] = [s.start_time, s.end_time].map((t) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60);
  return b - a;
};

function mondayOf(offset: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}

function err(m: string) {
  if (m.includes("slot_taken")) return "эту смену уже кто-то взял";
  if (m.includes("too_late")) return "меньше суток до смены — отказаться можно только через менеджера";
  return rpcError(m);
}

export function Schedule({ data, isManager }: { data: CounterData; isManager: boolean }) {
  const [week, setWeek] = useState(0);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("18:00");
  const [daysOn, setDaysOn] = useState<boolean[]>([true, true, true, true, true, true, true]);

  const monday = mondayOf(week);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return d;
  });
  const staff = data.board;
  const color = new Map(staff.map((s, i) => [s.id, COLORS[i % COLORS.length]]));
  const nameOf = (id: string | null) => staff.find((s) => s.id === id)?.name ?? "?";
  const me = data.who;

  const load = useCallback(async () => {
    const from = ymd(mondayOf(week));
    const end = mondayOf(week);
    end.setDate(end.getDate() + 6);
    const { data: rows, error } = await createClient()
      .from("staff_slots")
      .select("id, day, start_time, end_time, staff_id, note")
      .gte("day", from)
      .lte("day", ymd(end))
      .order("start_time");
    if (error) setMsg(error.code === "42P01" ? "База ещё не обновлена: нужно применить SQL расписания." : error.message);
    setSlots((rows ?? []) as Slot[]);
  }, [week]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load]);

  async function rpc(fn: string, args: Record<string, unknown>) {
    const { error } = await createClient().rpc(fn, args);
    if (error) throw new Error(err(error.message));
    await load();
  }
  async function quick(fn: string, args: Record<string, unknown>) {
    setMsg(null);
    try {
      await rpc(fn, args);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "ошибка");
    }
  }

  const label = (s: Slot) => `${new Date(`${s.day}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}, ${t5(s.start_time)}–${t5(s.end_time)}`;
  const weekHours = staff
    .map((s) => ({ s, h: slots.filter((x) => x.staff_id === s.id).reduce((a, x) => a + hoursOf(x), 0) }))
    .filter((x) => x.h > 0);
  const free = slots.filter((s) => !s.staff_id).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setWeek(week - 1)} className={`${btn} ${ghost}`}>←</button>
        <span className="text-sm font-medium">
          {days[0].toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} — {days[6].toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
          {week === 0 ? " · эта неделя" : week === 1 ? " · следующая" : ""}
        </span>
        <button onClick={() => setWeek(week + 1)} className={`${btn} ${ghost}`}>→</button>
        <span className="ml-auto text-xs text-zinc-500">
          {free ? `Свободных смен: ${free}` : slots.length ? "Все смены разобраны" : ""}
          {weekHours.length ? ` · ${weekHours.map((x) => `${x.s.name} ${x.h} ч`).join(", ")}` : ""}
        </span>
      </div>

      {isManager && (
        <div className={`${card} flex flex-wrap items-center gap-2 p-3 text-sm`}>
          <span className="text-zinc-500">Смены на эту неделю:</span>
          {DOW.map((d, i) => (
            <label key={d} className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={daysOn[i]} onChange={(e) => setDaysOn(daysOn.map((v, j) => (j === i ? e.target.checked : v)))} />
              {d}
            </label>
          ))}
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />—
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
          <button
            disabled={!daysOn.some(Boolean) || !(to > from)}
            onClick={() =>
              quick("slot_fill_week", {
                p_monday: ymd(monday),
                p_days: daysOn.map((v, i) => (v ? i + 1 : 0)).filter(Boolean),
                p_start: from,
                p_end: to,
              })
            }
            className={`${btn} bg-accent text-white`}
          >
            Добавить
          </button>
          <span className="w-full text-[11px] text-zinc-500">
            Нужны две смены в день (например, 10–14 и 14–18)? Добавь дважды с разным временем. «＋» в дне добавляет одну смену с этим временем.
          </span>
        </div>
      )}

      {msg && <p className="text-sm text-rose-600">{msg}</p>}

      <div className="grid gap-2 md:grid-cols-7">
        {days.map((d) => {
          const k = ymd(d);
          const list = slots.filter((s) => s.day === k);
          const past = k < ymd(new Date());
          return (
            <div key={k} className={`${card} min-h-28 space-y-1.5 p-2 ${past ? "opacity-50" : ""} ${k === ymd(new Date()) ? "ring-1 ring-accent" : ""}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">
                  {DOW[(d.getDay() + 6) % 7]} {d.getDate()}.{d.getMonth() + 1}
                </span>
                {isManager && (
                  <button onClick={() => quick("slot_add", { p_day: k, p_start: from, p_end: to })} title={`Добавить смену ${from}–${to}`} className="text-zinc-400 hover:text-accent">
                    ＋
                  </button>
                )}
              </div>
              {list.length === 0 && <div className="text-[11px] text-zinc-400">нет смен</div>}
              {list.map((s) => {
                const mine = me && s.staff_id === me.id;
                return (
                  <div key={s.id} className={`rounded-lg p-1.5 text-xs ${s.staff_id ? color.get(s.staff_id) : "border border-dashed border-zinc-300 dark:border-zinc-600"}`}>
                    <div className="font-medium">
                      {t5(s.start_time)}–{t5(s.end_time)}
                    </div>
                    <div>{s.staff_id ? nameOf(s.staff_id) : <span className="text-zinc-500">свободно</span>}</div>

                    {!isManager && me && !past && !s.staff_id && (
                      <button
                        onClick={() => setAsk({ title: "Взять эту смену?", text: label(s), yes: "Да, беру", run: () => rpc("slot_claim", { p_id: s.id, p_staff: me.id }) })}
                        className="mt-1 w-full rounded-md bg-accent py-1 font-semibold text-white"
                      >
                        Беру
                      </button>
                    )}
                    {!isManager && mine && !past && (
                      <button
                        onClick={() =>
                          setAsk({ title: "Отказаться от смены?", text: label(s), yes: "Да, отказываюсь", danger: true, run: () => rpc("slot_release", { p_id: s.id, p_staff: me!.id }) })
                        }
                        className="mt-1 text-[11px] underline opacity-70"
                      >
                        отказаться
                      </button>
                    )}

                    {isManager && (
                      <div className="mt-1 flex items-center gap-1">
                        <select
                          value={s.staff_id ?? ""}
                          onChange={(e) => quick("slot_assign", { p_id: s.id, p_staff: e.target.value || null })}
                          className="min-w-0 flex-1 rounded bg-white/70 dark:bg-zinc-800 px-1 text-[11px]"
                        >
                          <option value="">— свободно —</option>
                          {staff.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                        <button onClick={() => confirm("Удалить смену из расписания?") && quick("slot_delete", { p_id: s.id })} className="text-zinc-400 hover:text-rose-600">
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {ask && <ConfirmSheet ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
