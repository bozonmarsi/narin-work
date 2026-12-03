"use client";

// Только менеджер: коэффициенты цен, флористы (PIN, ставка), часы и зарплата за месяц.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { btn, card, ghost, kc, nicePrice, rpcError } from "./shared";

type Staff = { id: string; name: string; hourly_rate: number; active: boolean; has_pin?: boolean };
type Brk = { id: string; started_at: string; ended_at: string | null };
type Shift = { id: string; staff_id: string; started_at: string; ended_at: string | null; staff_breaks?: Brk[] };

const input = "rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2 py-1 text-sm";
const span = (a: string, b: string | null, now = Date.now()) => ((b ? new Date(b).getTime() : now) - new Date(a).getTime()) / 3600000;
const breakHours = (s: Shift) => (s.staff_breaks ?? []).reduce((a, b) => a + span(b.started_at, b.ended_at), 0);
// Часы к оплате = смена - перерывы.
const hours = (s: Shift) => Math.max(0, span(s.started_at, s.ended_at) - breakHours(s));
const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function Prices({ data }: { data: CounterData }) {
  const [k, setK] = useState(String(data.kDefault || ""));
  const [msg, setMsg] = useState<string | null>(null);
  const [rowK, setRowK] = useState<Record<string, string>>({});
  const sample = data.flowers.find((f) => f.cost_stem > 0);

  async function save(name: string | null, value: number | null) {
    setMsg(null);
    const { error } = await createClient().rpc("shop_set_k", { p_name: name, p_k: value });
    if (error) return setMsg(rpcError(error.message));
    setMsg(name ? "Цена цветка пересчитана" : "Общий коэффициент сохранён, цены пересчитаны");
    await data.reload();
  }

  return (
    <section className={`${card} space-y-3 p-4`}>
      <h2 className="font-semibold">Цены за стебель</h2>
      <p className="text-xs text-zinc-500">
        Цена = закупка из накладной × 1,21 × коэффициент, вверх до …9 (39, 49, 59…). Работа и упаковка — внутри. Новая партия меняет цену, только
        если закупка сдвинулась больше чем на 10 %.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">Общий коэффициент</span>
        <input value={k} onChange={(e) => setK(e.target.value.replace(",", "."))} inputMode="decimal" className={`${input} w-20`} />
        <button onClick={() => save(null, Number(k))} disabled={!(Number(k) >= 1 && Number(k) <= 5) || Number(k) === data.kDefault} className={`${btn} bg-accent text-white`}>
          Сохранить и пересчитать
        </button>
        {sample && Number(k) > 0 && (
          <span className="text-xs text-zinc-500">
            напр. {sample.display_name}: закупка {sample.cost_stem.toFixed(0)} Kč → {nicePrice(sample.cost_stem * Number(k))} Kč
          </span>
        )}
      </div>
      {msg && <p className="text-xs text-accent">{msg}</p>}
      {data.flowers.length > 0 && (
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white dark:bg-zinc-900 text-left text-[11px] text-zinc-500">
              <tr>
                <th className="py-1 font-normal">Цветок</th>
                <th className="font-normal">Закупка</th>
                <th className="font-normal">Коэф.</th>
                <th className="font-normal">Цена</th>
                <th className="font-normal">Наценка</th>
              </tr>
            </thead>
            <tbody>
              {data.flowers.map((f) => {
                const v = rowK[f.name] ?? (f.k != null ? String(f.k) : "");
                return (
                  <tr key={f.name} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="py-1 pr-2 leading-tight">
                      {f.display_name}
                      <div className="font-mono text-[10px] text-zinc-500">{f.name}</div>
                    </td>
                    <td className="text-xs">{f.cost_stem.toFixed(2)}</td>
                    <td>
                      <input
                        value={v}
                        placeholder={String(data.kDefault)}
                        onChange={(e) => setRowK((p) => ({ ...p, [f.name]: e.target.value.replace(",", ".") }))}
                        onBlur={() => {
                          if (rowK[f.name] === undefined) return;
                          const n = v === "" ? null : Number(v);
                          if (n === f.k || (n != null && !(n >= 1 && n <= 5))) return;
                          save(f.name, n);
                        }}
                        inputMode="decimal"
                        className={`${input} w-16`}
                      />
                    </td>
                    <td className="font-semibold">{f.price} Kč</td>
                    <td className="text-xs text-zinc-500">{f.cost_stem > 0 ? `×${(f.price / f.cost_stem).toFixed(2)}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-zinc-500">Пустой коэффициент = общий. Меняется, когда уходишь из поля.</p>
        </div>
      )}
    </section>
  );
}

export function People() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [edit, setEdit] = useState<{ id: string | null; name: string; pin: string; rate: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    // has_pin берём из staff_board, чтобы хэши PIN не уходили в браузер.
    const [{ data }, { data: b }] = await Promise.all([
      supabase.from("staff").select("id, name, hourly_rate, active").order("name"),
      supabase.rpc("staff_board"),
    ]);
    const pins = new Map(((b ?? []) as { id: string; has_pin: boolean }[]).map((x) => [x.id, x.has_pin]));
    setStaff(((data ?? []) as Staff[]).map((s) => ({ ...s, has_pin: pins.get(s.id) ?? false })));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load]);

  async function save() {
    if (!edit) return;
    setMsg(null);
    const { error } = await createClient().rpc("staff_save", {
      p_id: edit.id,
      p_name: edit.name,
      p_pin: edit.pin || null,
      p_rate: edit.rate === "" ? null : Number(edit.rate.replace(",", ".")),
      p_active: true,
    });
    if (error) return setMsg(rpcError(error.message));
    setEdit(null);
    await load();
  }
  async function toggle(s: Staff) {
    await createClient().rpc("staff_save", { p_id: s.id, p_name: s.name, p_pin: null, p_rate: null, p_active: !s.active });
    await load();
  }

  return (
    <section className={`${card} space-y-3 p-4`}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Флористы</h2>
        <button onClick={() => setEdit({ id: null, name: "", pin: "", rate: "" })} className={`${btn} ${ghost}`}>
          ＋ Добавить
        </button>
      </div>
      <p className="text-xs text-zinc-500">
        Добавь имя и ставку. Флорист сам придумает свой PIN на компьютере магазина: на экране входа «Первый раз? Нажми на своё имя».
        PIN — это вход и начало смены; «Закончить смену» — конец. Забыла PIN — нажми «сбросить PIN», и она придумает новый.
      </p>
      {staff.map((s) => (
        <div key={s.id} className={`flex items-center gap-2 text-sm ${s.active ? "" : "opacity-50"}`}>
          <span className="flex-1">{s.name}</span>
          <span className="text-xs text-zinc-500">{s.hourly_rate} Kč/ч</span>
          <span className={`text-xs ${s.has_pin ? "text-emerald-600" : "text-amber-600"}`}>{s.has_pin ? "PIN есть" : "ждёт PIN"}</span>
          {s.has_pin && (
            <button
              onClick={async () => {
                if (!confirm(`Сбросить PIN у ${s.name}? Она придумает новый при следующем входе.`)) return;
                await createClient().rpc("staff_save", { p_id: s.id, p_name: s.name, p_pin: "", p_rate: null, p_active: s.active });
                await load();
              }}
              className="text-xs text-zinc-500 hover:text-accent"
            >
              сбросить PIN
            </button>
          )}
          <button onClick={() => setEdit({ id: s.id, name: s.name, pin: "", rate: String(s.hourly_rate) })} className="text-xs text-accent">
            изменить
          </button>
          <button onClick={() => toggle(s)} className="text-xs text-zinc-500">
            {s.active ? "уволить" : "вернуть"}
          </button>
        </div>
      ))}
      {edit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 p-2">
          <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Имя" className={`${input} w-36`} />
          <input
            value={edit.pin}
            onChange={(e) => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
            placeholder={edit.id ? "новый PIN (пусто = не менять)" : "PIN (можно пусто — придумает сама)"}
            inputMode="numeric"
            className={`${input} w-48`}
          />
          <input value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: e.target.value })} placeholder="Kč в час" inputMode="decimal" className={`${input} w-24`} />
          <button onClick={save} disabled={!edit.name.trim() || (edit.pin.length > 0 && edit.pin.length < 4)} className={`${btn} bg-accent text-white`}>
            Сохранить
          </button>
          <button onClick={() => setEdit(null)} className={`${btn} ${ghost}`}>
            Отмена
          </button>
        </div>
      )}
      {msg && <p className="text-xs text-rose-600">{msg}</p>}
    </section>
  );
}

export function Month({ data }: { data: CounterData }) {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [staff, setStaff] = useState<Staff[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const from = new Date(`${month}-01T00:00:00`);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    const supabase = createClient();
    const [st, sh] = await Promise.all([
      supabase.from("staff").select("id, name, hourly_rate, active").order("name"),
      supabase.from("staff_shifts").select("id, staff_id, started_at, ended_at, staff_breaks(id, started_at, ended_at)").gte("started_at", from.toISOString()).lt("started_at", to.toISOString()).order("started_at"),
    ]);
    setStaff((st.data ?? []) as Staff[]);
    setShifts((sh.data ?? []) as Shift[]);
  }, [month]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load from Supabase
    load();
  }, [load, data.sales]);

  const per = useMemo(
    () =>
      staff
        .map((s) => {
          const own = shifts.filter((x) => x.staff_id === s.id);
          const h = own.reduce((a, x) => a + hours(x), 0);
          return { s, own, h, pay: h * s.hourly_rate };
        })
        .filter((x) => x.own.length || x.s.active),
    [staff, shifts],
  );
  const payroll = per.reduce((a, x) => a + x.pay, 0);

  async function fix(s: Shift, start: string, end: string, del = false) {
    await createClient().rpc("staff_shift_fix", {
      p_id: s.id,
      p_start: start ? new Date(start).toISOString() : null,
      p_end: end ? new Date(end).toISOString() : null,
      p_delete: del,
    });
    await load();
  }

  return (
    <section className={`${card} space-y-3 p-4`}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Часы и зарплата</h2>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={input} />
      </div>
      <div className="text-sm">
        Всего за месяц: <b>{per.reduce((a, x) => a + x.h, 0).toFixed(1)} ч</b> · к выплате <b>{kc(payroll)}</b>
      </div>
      <div className="space-y-1">
        {per.length === 0 && <p className="text-xs text-zinc-500">Флористов пока нет.</p>}
        {per.map(({ s, own, h, pay }) => (
          <div key={s.id} className="border-t border-zinc-100 dark:border-zinc-800 pt-1.5">
            <button onClick={() => setOpen(open === s.id ? null : s.id)} className="flex w-full items-center gap-2 text-left text-sm">
              <span className="flex-1">{s.name}</span>
              <span className="text-xs text-zinc-500">{own.length} смен</span>
              <span className="w-20 text-right">{h.toFixed(1)} ч</span>
              <span className="w-24 text-right font-semibold">{kc(pay)}</span>
            </button>
            {open === s.id && (
              <div className="mt-1 space-y-1 pl-2">
                {own.map((x) => (
                  <ShiftRow key={x.id} x={x} onSave={(a, b) => fix(x, a, b)} onDelete={() => confirm("Удалить смену?") && fix(x, "", "", true)} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function ShiftRow({ x, onSave, onDelete }: { x: Shift; onSave: (start: string, end: string) => void; onDelete: () => void }) {
  const [a, setA] = useState(toLocal(x.started_at));
  const [b, setB] = useState(x.ended_at ? toLocal(x.ended_at) : "");
  const changed = a !== toLocal(x.started_at) || b !== (x.ended_at ? toLocal(x.ended_at) : "");
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <input type="datetime-local" value={a} onChange={(e) => setA(e.target.value)} className={input} />
      →
      <input type="datetime-local" value={b} onChange={(e) => setB(e.target.value)} className={input} />
      {!x.ended_at && <span className="text-amber-600">ещё на смене / забыла отметиться</span>}
      <span className="text-zinc-500">
        {hours(x).toFixed(1)} ч{breakHours(x) > 0 ? ` (перерыв ${Math.round(breakHours(x) * 60)} мин)` : ""}
      </span>
      {(x.staff_breaks ?? []).some((b) => !b.ended_at) && <span className="text-amber-600">сейчас на перерыве</span>}
      {changed && (
        <button onClick={() => onSave(a, b)} className="text-accent">
          сохранить
        </button>
      )}
      <button onClick={onDelete} className="text-zinc-400 hover:text-rose-600">
        удалить
      </button>
    </div>
  );
}
