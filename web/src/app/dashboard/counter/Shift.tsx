"use client";

// Смена флориста: начать, перерыв (обед), вернуться, закончить - каждое действие
// с подтверждением "точно?" и временем. Часы к оплате = смена - перерывы.

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { card, rpcError } from "./shared";
import type { ShiftState, Who } from "./PinGate";

const hhmm = (d: string | Date) => new Date(d).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
export function dur(min: number) {
  const m = Math.max(0, Math.round(min));
  return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`;
}
const minsSince = (d: string) => (Date.now() - new Date(d).getTime()) / 60000;

type Ask = { title: string; text?: string; yes: string; danger?: boolean; run: () => Promise<void> };

export function ConfirmSheet({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-3xl bg-white dark:bg-zinc-900 p-6 text-center">
        <div className="text-lg font-semibold">{ask.title}</div>
        {ask.text && <div className="whitespace-pre-line text-sm text-zinc-500">{ask.text}</div>}
        <div className="grid gap-2">
          <button
            autoFocus
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await ask.run();
                onClose();
              } catch (e) {
                setErr(rpcError(e instanceof Error ? e.message : String(e)));
                setBusy(false);
              }
            }}
            className={`rounded-2xl py-3.5 text-base font-semibold text-white disabled:opacity-50 ${ask.danger ? "bg-rose-600" : "bg-accent"}`}
          >
            {busy ? "…" : ask.yes}
          </button>
          <button onClick={onClose} className="rounded-2xl py-3 text-sm text-zinc-500">
            Нет, отмена
          </button>
        </div>
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </div>
    </div>
  );
}

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await createClient().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as ShiftState;
}

// Экран после PIN, пока смена не начата / пока идёт перерыв.
export function ShiftGate({ who, onState, onLock }: { who: Who; onState: (s: ShiftState) => void; onLock: () => void }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const onBreak = !!who.break_started_at;

  return (
    <div className="mx-auto max-w-sm py-10">
      <div className={`${card} space-y-5 p-7 text-center`}>
        <div className="text-4xl">{onBreak ? "☕" : "🌷"}</div>
        {onBreak ? (
          <>
            <div>
              <div className="text-lg font-semibold">{who.name}, ты на перерыве</div>
              <div className="text-sm text-zinc-500">
                с {hhmm(who.break_started_at!)} · уже {dur(minsSince(who.break_started_at!))}
              </div>
            </div>
            <button
              onClick={() =>
                setAsk({
                  title: "Вернуться к работе?",
                  text: `Перерыв закончится в ${hhmm(new Date())}.`,
                  yes: "Да, возвращаюсь",
                  run: async () => onState(await call("staff_break", { p_staff: who.id, p_on: false })),
                })
              }
              className="w-full rounded-2xl bg-accent py-4 text-lg font-semibold text-white"
            >
              ▶ Вернуться к работе
            </button>
          </>
        ) : (
          <>
            <div>
              <div className="text-lg font-semibold">Привет, {who.name}!</div>
              <div className="text-sm text-zinc-500">Смена ещё не начата</div>
            </div>
            <button
              onClick={() =>
                setAsk({
                  title: "Начать смену?",
                  text: `Время начала: ${hhmm(new Date())}.`,
                  yes: "Да, начинаю",
                  run: async () => onState(await call("staff_start_shift", { p_staff: who.id })),
                })
              }
              className="w-full rounded-2xl bg-accent py-4 text-lg font-semibold text-white"
            >
              ▶ Начать смену
            </button>
          </>
        )}
        <button onClick={onLock} className="text-xs text-zinc-500">
          это не я / выйти
        </button>
      </div>
      {ask && <ConfirmSheet ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}

// Полоска в шапке во время смены: перерыв, сменить флориста, закончить.
export function ShiftBar({ who, onState, onLock, onEnded }: { who: Who; onState: (s: ShiftState) => void; onLock: () => void; onEnded: () => void }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const b = "rounded-full border border-zinc-300 dark:border-zinc-600 px-2.5 py-1";
  return (
    <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-zinc-500">
      <span>
        👩‍🌾 <b className="text-zinc-800 dark:text-zinc-100">{who.name}</b> · смена с {who.shift_started_at ? hhmm(who.shift_started_at) : "—"}
        {who.break_minutes > 0 ? ` · перерывы ${dur(who.break_minutes)}` : ""}
      </span>
      <button
        className={`${b} hover:text-accent`}
        onClick={() =>
          setAsk({
            title: "Уйти на перерыв?",
            text: `Перерыв начнётся в ${hhmm(new Date())} и не войдёт в рабочие часы.`,
            yes: "Да, на перерыв",
            run: async () => onState(await call("staff_break", { p_staff: who.id, p_on: true })),
          })
        }
      >
        ☕ Перерыв
      </button>
      <button className={`${b} hover:text-accent`} onClick={onLock}>
        Сменить флориста
      </button>
      <button
        className={`${b} hover:text-rose-600`}
        onClick={() => {
          const total = who.shift_started_at ? minsSince(who.shift_started_at) : 0;
          setAsk({
            title: `${who.name}, закончить смену?`,
            text: `Смена с ${who.shift_started_at ? hhmm(who.shift_started_at) : "—"} до ${hhmm(new Date())}: ${dur(total)}\nПерерывы: ${dur(who.break_minutes)}\nК оплате: ${dur(total - who.break_minutes)}`,
            yes: "Да, заканчиваю смену",
            danger: true,
            run: async () => {
              await call("staff_end_shift", { p_staff: who.id });
              onEnded();
            },
          });
        }}
      >
        Закончить смену
      </button>
      {ask && <ConfirmSheet ask={ask} onClose={() => setAsk(null)} />}
    </span>
  );
}
