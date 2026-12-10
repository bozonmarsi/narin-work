"use client";

// Зарплата флористов (только менеджер): календарь месяца - кто сколько работал по дням,
// у каждого флориста заработано / выплачено / баланс за всё время, смены задним числом,
// выплаты. Часы к оплате = смена - перерывы.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { btn, card, ghost, kc, rpcError } from "./shared";

type Staff = { id: string; name: string; hourly_rate: number; active: boolean };
type Brk = { id: string; started_at: string; ended_at: string | null };
type Shift = { id: string; staff_id: string; started_at: string; ended_at: string | null; note: string | null; staff_breaks?: Brk[] };
type Payment = { id: string; staff_id: string; paid_on: string; amount: number; note: string | null };

const COLORS = ["bg-rose-100 text-rose-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-800", "bg-emerald-100 text-emerald-800", "bg-violet-100 text-violet-800"];
const input = "rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";

const span = (a: string, b: string | null) => ((b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()) / 3600000;
const paidHours = (s: Shift) => Math.max(0, span(s.started_at, s.ended_at) - (s.staff_breaks ?? []).reduce((a, b) => a + span(b.started_at, b.ended_at), 0));
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hhmm = (s: string) => new Date(s).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
const h1 = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString("ru-RU")} ч`;
const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function Payroll({ data }: { data: CounterData }) {
  const [month, setMonth] = useState(() => dayKey(new Date()).slice(0, 7));
  const [staff, setStaff] = useState<Staff[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<Staff | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Всё время: баланс считается с самого начала, календарь показывает выбранный месяц.
  const load = useCallback(async () => {
    const supabase = createClient();
    const [st, sh, pa] = await Promise.all([
      supabase.from("staff").select("id, name, hourly_rate, active").order("name"),
      supabase.from("staff_shifts").select("id, staff_id, started_at, ended_at, note, staff_breaks(id, started_at, ended_at)").order("started_at").limit(5000),
      supabase.from("staff_payments").select("id, staff_id, paid_on, amount, note").order("paid_on").limit(5000),
    ]);
    setStaff((st.data ?? []) as Staff[]);
    setShifts((sh.data ?? []) as Shift[]);
    setPayments(((pa.data ?? []) as Payment[]).map((p) => ({ ...p, amount: Number(p.amount) })));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load, data.sales]);

  const color = useMemo(() => new Map(staff.map((s, i) => [s.id, COLORS[i % COLORS.length]])), [staff]);
  const inMonth = (iso: string) => dayKey(new Date(iso)).startsWith(month);

  const rows = staff
    .map((s) => {
      const own = shifts.filter((x) => x.staff_id === s.id);
      const pays = payments.filter((p) => p.staff_id === s.id);
      const monthH = own.filter((x) => inMonth(x.started_at)).reduce((a, x) => a + paidHours(x), 0);
      const allH = own.reduce((a, x) => a + paidHours(x), 0);
      const earned = allH * s.hourly_rate;
      const paid = pays.reduce((a, p) => a + p.amount, 0);
      return {
        s,
        monthH,
        monthEarned: monthH * s.hourly_rate,
        monthPaid: pays.filter((p) => p.paid_on.startsWith(month)).reduce((a, p) => a + p.amount, 0),
        balance: earned - paid,
      };
    })
    .filter((r) => r.s.active || r.monthH > 0);

  // Календарь: недели с понедельника.
  const first = new Date(`${month}-01T00:00:00`);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days: Date[] = [];
  for (let d = new Date(start); days.length < 42; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  while (days.length > 35 && days[days.length - 7].getMonth() !== first.getMonth()) days.splice(-7);
  const byDay = new Map<string, Shift[]>();
  for (const x of shifts) {
    const k = dayKey(new Date(x.started_at));
    byDay.set(k, [...(byDay.get(k) ?? []), x]);
  }
  const today = dayKey(new Date());

  async function rpc(fn: string, args: Record<string, unknown>) {
    setMsg(null);
    const { error } = await createClient().rpc(fn, args);
    if (error) {
      setMsg(error.message.includes("bad_time") ? "конец смены раньше начала" : rpcError(error.message));
      return false;
    }
    await load();
    return true;
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Часы и зарплата</h2>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={input} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.s.id} className={`${card} space-y-1.5 p-3`}>
            <div className="flex items-center justify-between">
              <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${color.get(r.s.id)}`}>{r.s.name}</span>
              <span className="text-xs text-zinc-500">{r.s.hourly_rate} Kč/ч</span>
            </div>
            <div className="text-sm">
              За месяц: <b>{h1(r.monthH)}</b> = {kc(r.monthEarned)} · выплачено {kc(r.monthPaid)}
            </div>
            <div className={`text-sm font-semibold ${r.balance > 0.5 ? "text-rose-600" : r.balance < -0.5 ? "text-emerald-600" : "text-zinc-500"}`}>
              {r.balance > 0.5 ? `Должен ей: ${kc(r.balance)}` : r.balance < -0.5 ? `Выплачено вперёд: ${kc(-r.balance)}` : "Всё выплачено"}
            </div>
            <button onClick={() => setPayFor(r.s)} className={`${btn} ${ghost} text-xs`}>
              💸 Выплатил
            </button>
          </div>
        ))}
      </div>

      <div className={`${card} p-3`}>
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] text-zinc-500">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const k = dayKey(d);
            const list = byDay.get(k) ?? [];
            const out = d.getMonth() !== first.getMonth();
            return (
              <button
                key={k}
                onClick={() => setDay(day === k ? null : k)}
                className={`min-h-16 rounded-lg border p-1 text-left align-top ${out ? "opacity-40" : ""} ${
                  day === k ? "border-accent ring-1 ring-accent" : "border-zinc-100 dark:border-zinc-800"
                } ${k === today ? "bg-zinc-50 dark:bg-zinc-800/60" : ""}`}
              >
                <div className="text-[11px] text-zinc-500">{d.getDate()}</div>
                {list.map((x) => {
                  const name = staff.find((s) => s.id === x.staff_id)?.name ?? "?";
                  return (
                    <div key={x.id} className={`mt-0.5 rounded px-1 text-[10px] leading-tight ${color.get(x.staff_id)}`}>
                      <div className="truncate font-medium">{name}</div>
                      <div className="truncate">
                        {hhmm(x.started_at)}–{x.ended_at ? hhmm(x.ended_at) : "…"}
                      </div>
                    </div>
                  );
                })}
              </button>
            );
          })}
        </div>
      </div>

      {day && <DayPanel day={day} staff={staff} shifts={byDay.get(day) ?? []} rpc={rpc} onClose={() => setDay(null)} />}
      {payFor && <PayPanel s={payFor} rpc={rpc} onClose={() => setPayFor(null)} />}
      {msg && <p className="text-xs text-rose-600">{msg}</p>}

      <ShiftList staff={staff} shifts={shifts.filter((x) => inMonth(x.started_at))} color={color} onDay={setDay} />

      <Payments staff={staff} payments={payments.filter((p) => p.paid_on.startsWith(month))} rpc={rpc} />
    </section>
  );
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<boolean>;

// Подробно: каждая смена месяца - день, со скольки до скольки, перерывы, часы. Фильтр по человеку.
function ShiftList({ staff, shifts, color, onDay }: { staff: Staff[]; shifts: Shift[]; color: Map<string, string>; onDay: (d: string) => void }) {
  const [who, setWho] = useState<string>("all");
  const people = staff.filter((s) => shifts.some((x) => x.staff_id === s.id));
  const list = shifts.filter((x) => who === "all" || x.staff_id === who);
  const total = list.reduce((a, x) => a + paidHours(x), 0);
  if (shifts.length === 0) return null;
  return (
    <div className={`${card} p-3`}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm font-medium">Все смены за месяц</span>
        {[{ id: "all", name: "Все" }, ...people].map((p) => (
          <button
            key={p.id}
            onClick={() => setWho(p.id)}
            className={`rounded-full px-2.5 py-0.5 text-xs ${who === p.id ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"}`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {list.map((x) => {
          const d = new Date(x.started_at);
          const brks = (x.staff_breaks ?? []).filter((b) => b.ended_at);
          return (
            <button key={x.id} onClick={() => onDay(dayKey(d))} className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-left text-sm">
              <span className="w-24 text-zinc-500 first-letter:uppercase">{d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className={`rounded-full px-2 text-xs font-medium ${color.get(x.staff_id)}`}>{staff.find((s) => s.id === x.staff_id)?.name ?? "?"}</span>
              <span className="font-medium tabular-nums">
                {hhmm(x.started_at)}–{x.ended_at ? hhmm(x.ended_at) : "сейчас"}
              </span>
              <span className="tabular-nums">{h1(paidHours(x))}</span>
              {brks.length > 0 && (
                <span className="text-xs text-zinc-500">перерыв {brks.map((b) => `${hhmm(b.started_at)}–${hhmm(b.ended_at!)}`).join(", ")}</span>
              )}
              {!x.ended_at && <span className="text-xs text-amber-600">смена не закрыта</span>}
              {x.note && <span className="text-xs text-zinc-400">{x.note}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-2 border-t border-zinc-100 pt-2 text-right text-sm dark:border-zinc-800">
        Итого: <b>{h1(total)}</b>
      </div>
    </div>
  );
}

function DayPanel({ day, staff, shifts, rpc, onClose }: { day: string; staff: Staff[]; shifts: Shift[]; rpc: Rpc; onClose: () => void }) {
  const [who, setWho] = useState(staff.find((s) => s.active)?.id ?? "");
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("18:00");
  const title = new Date(`${day}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className={`${card} space-y-3 p-4`}>
      <div className="flex items-center justify-between">
        <h3 className="font-medium first-letter:uppercase">{title}</h3>
        <button onClick={onClose} className="text-zinc-400">✕</button>
      </div>
      {shifts.length === 0 && <p className="text-xs text-zinc-500">В этот день смен нет.</p>}
      {shifts.map((x) => (
        <ShiftEdit key={x.id} x={x} name={staff.find((s) => s.id === x.staff_id)?.name ?? "?"} rpc={rpc} />
      ))}
      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 dark:border-zinc-800 pt-3 text-sm">
        <span className="text-zinc-500">Добавить смену:</span>
        <select value={who} onChange={(e) => setWho(e.target.value)} className={input}>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />—
        <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
        <button
          disabled={!who || !from || !to}
          onClick={() =>
            rpc("staff_shift_add", {
              p_staff: who,
              p_start: new Date(`${day}T${from}:00`).toISOString(),
              p_end: new Date(`${day}T${to}:00`).toISOString(),
              p_note: "внесено менеджером",
            })
          }
          className={`${btn} bg-accent text-white`}
        >
          Добавить
        </button>
      </div>
    </div>
  );
}

function ShiftEdit({ x, name, rpc }: { x: Shift; name: string; rpc: Rpc }) {
  const [a, setA] = useState(toLocal(x.started_at));
  const [b, setB] = useState(x.ended_at ? toLocal(x.ended_at) : "");
  const changed = a !== toLocal(x.started_at) || b !== (x.ended_at ? toLocal(x.ended_at) : "");
  const brk = (x.staff_breaks ?? []).reduce((s, v) => s + span(v.started_at, v.ended_at), 0);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="w-24 font-medium">{name}</span>
      <input type="datetime-local" value={a} onChange={(e) => setA(e.target.value)} className={input} />→
      <input type="datetime-local" value={b} onChange={(e) => setB(e.target.value)} className={input} />
      <span className="text-zinc-500">
        {hhmm(x.started_at)}–{x.ended_at ? hhmm(x.ended_at) : "сейчас"} · {h1(paidHours(x))}
        {brk > 0 ? ` (перерыв ${Math.round(brk * 60)} мин)` : ""}
      </span>
      {!x.ended_at && <span className="text-amber-600">смена не закрыта</span>}
      {x.note && <span className="text-zinc-400">{x.note}</span>}
      {changed && (
        <button
          onClick={() => rpc("staff_shift_fix", { p_id: x.id, p_start: new Date(a).toISOString(), p_end: b ? new Date(b).toISOString() : null, p_delete: false })}
          className="text-accent"
        >
          сохранить
        </button>
      )}
      <button onClick={() => confirm(`Удалить смену ${name}?`) && rpc("staff_shift_fix", { p_id: x.id, p_start: null, p_end: null, p_delete: true })} className="text-zinc-400 hover:text-rose-600">
        удалить
      </button>
    </div>
  );
}

function PayPanel({ s, rpc, onClose }: { s: Staff; rpc: Rpc; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(dayKey(new Date()));
  const [note, setNote] = useState("");
  return (
    <div className={`${card} flex flex-wrap items-center gap-2 p-4 text-sm`}>
      <span className="font-medium">Выплата: {s.name}</span>
      <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} placeholder="Kč" inputMode="numeric" className={`${input} w-24`} />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="за что (необязательно)" className={`${input} flex-1`} />
      <button
        disabled={!Number(amount)}
        onClick={async () => (await rpc("staff_payment_add", { p_staff: s.id, p_date: date, p_amount: Number(amount), p_note: note || null })) && onClose()}
        className={`${btn} bg-accent text-white`}
      >
        Записать
      </button>
      <button onClick={onClose} className={`${btn} ${ghost}`}>
        Отмена
      </button>
    </div>
  );
}

function Payments({ staff, payments, rpc }: { staff: Staff[]; payments: Payment[]; rpc: Rpc }) {
  if (payments.length === 0) return null;
  return (
    <div className={`${card} space-y-1 p-3 text-sm`}>
      <div className="mb-1 text-xs text-zinc-500">Выплаты в этом месяце</div>
      {payments.map((p) => (
        <div key={p.id} className="flex items-center gap-2">
          <span className="w-20 text-xs text-zinc-500">{new Date(`${p.paid_on}T12:00:00`).toLocaleDateString("ru-RU")}</span>
          <span className="flex-1">
            {staff.find((s) => s.id === p.staff_id)?.name ?? "?"}
            {p.note ? <span className="text-xs text-zinc-500"> · {p.note}</span> : null}
          </span>
          <b>{kc(p.amount)}</b>
          <button onClick={() => confirm("Удалить выплату?") && rpc("staff_payment_delete", { p_id: p.id })} className="text-xs text-zinc-400 hover:text-rose-600">
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
