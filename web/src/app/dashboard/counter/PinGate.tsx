"use client";

// Вход флориста по PIN на компьютере магазина. Сам компьютер уже вошёл под
// общим аккаунтом склада (пароль) - PIN только говорит, КТО работает.
// Смена, перерыв и конец смены - отдельные кнопки с подтверждением (Shift.tsx). Набирать можно прямо с клавиатуры. 5 неверных PIN за
// 10 минут - пауза 5 минут (проверяет база). Без действий 20 минут - экран
// снова закрывается (смена при этом идёт).

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { card, rpcError } from "./shared";

export type ShiftState = { shift_started_at: string | null; break_started_at: string | null; break_minutes: number };
export type Who = { id: string; name: string } & ShiftState;
type BoardRow = { id: string; name: string; on_shift_since: string | null; has_pin: boolean };

const KEY = "narin_counter_who";
export const IDLE_MS = 20 * 60000;

export function loadWho(): Who | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const w = JSON.parse(raw) as Who & { at: number };
    if (Date.now() - w.at > IDLE_MS) return null;
    return { id: w.id, name: w.name, shift_started_at: w.shift_started_at ?? null, break_started_at: w.break_started_at ?? null, break_minutes: w.break_minutes ?? 0 };
  } catch {
    return null;
  }
}
export function saveWho(w: Who | null) {
  try {
    if (w) localStorage.setItem(KEY, JSON.stringify({ ...w, at: Date.now() }));
    else localStorage.removeItem(KEY);
  } catch {
    /* приватное окно - просто без запоминания */
  }
}

function PinPad({ pin, setPin, onSubmit, busy }: { pin: string; setPin: (f: (p: string) => string) => void; onSubmit: () => void; busy: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex h-12 items-center justify-center text-3xl tracking-[0.4em]">
        {pin.replace(/./g, "●") || <span className="text-base tracking-normal text-zinc-400">PIN</span>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} onClick={() => setPin((p) => (p.length >= 6 ? p : p + d))} className="h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-xl font-medium active:scale-95">
            {d}
          </button>
        ))}
        <button onClick={() => setPin(() => "")} className="h-14 rounded-2xl text-sm text-zinc-500">
          стереть
        </button>
        <button onClick={() => setPin((p) => (p.length >= 6 ? p : p + "0"))} className="h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-xl font-medium active:scale-95">
          0
        </button>
        <button onClick={onSubmit} disabled={pin.length < 4 || busy} className="h-14 rounded-2xl bg-accent text-lg font-semibold text-white disabled:opacity-40">
          OK
        </button>
      </div>
    </div>
  );
}

export function PinGate({ onIn }: { onIn: (w: Who) => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardRow[]>([]);
  // Новенькая: выбрать себя -> придумать PIN -> повторить.
  const [newbie, setNewbie] = useState<BoardRow | null>(null);
  const [first, setFirst] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .rpc("staff_board")
      .then(({ data }) => setBoard((data ?? []) as BoardRow[]));
  }, []);

  const submit = useCallback(async () => {
    if (pin.length < 4 || busy) return;
    const supabase = createClient();
    if (newbie) {
      if (!first) {
        setFirst(pin);
        setPin("");
        setMsg("Повтори PIN ещё раз");
        return;
      }
      if (first !== pin) {
        setFirst(null);
        setPin("");
        setMsg("PIN не совпал, придумай заново");
        return;
      }
      setBusy(true);
      const { error } = await supabase.rpc("staff_set_own_pin", { p_staff: newbie.id, p_pin: pin });
      if (error) {
        setBusy(false);
        setFirst(null);
        setPin("");
        setMsg(error.message.includes("pin_already_set") ? "У тебя PIN уже есть — попроси менеджера сбросить" : rpcError(error.message));
        return;
      }
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("staff_identify", { p_pin: pin });
    setBusy(false);
    setPin("");
    const r = data as (Who & { error?: string }) | null;
    if (error || !r) return setMsg(rpcError(error?.message));
    if (r.error === "wrong_pin") return setMsg("Неверный PIN");
    if (r.error === "pin_locked") return setMsg("Слишком много неверных PIN — подожди 5 минут");
    setNewbie(null);
    setFirst(null);
    onIn({ id: r.id, name: r.name, shift_started_at: r.shift_started_at, break_started_at: r.break_started_at, break_minutes: r.break_minutes ?? 0 });
  }, [pin, busy, newbie, first, onIn]);

  // Набор с клавиатуры без клика в поле.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^\d$/.test(e.key)) {
        setMsg(null);
        setPin((p) => (p.length >= 6 ? p : p + e.key));
      } else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter") submit();
      else if (e.key === "Escape") setPin("");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [submit]);

  const noPin = board.filter((b) => !b.has_pin);

  return (
    <div className="mx-auto max-w-sm space-y-4 py-6">
      <div className={`${card} space-y-4 p-6`}>
        <div className="text-center">
          <div className="text-3xl">🌷</div>
          <div className="mt-1 font-semibold">{newbie ? `${newbie.name}, придумай PIN` : "Кто работает?"}</div>
          <div className="text-xs text-zinc-500">
            {newbie ? "4–6 цифр, который знаешь только ты" : "Введи свой PIN — можно прямо с клавиатуры."}
          </div>
        </div>
        <PinPad pin={pin} setPin={setPin} onSubmit={submit} busy={busy} />
        {msg && <p className="text-center text-sm text-rose-600">{msg}</p>}
        {newbie && (
          <button
            onClick={() => {
              setNewbie(null);
              setFirst(null);
              setPin("");
              setMsg(null);
            }}
            className="w-full text-xs text-zinc-500"
          >
            назад
          </button>
        )}
      </div>

      {!newbie && noPin.length > 0 && (
        <div className="text-center text-xs text-zinc-500">
          Первый раз? Нажми на своё имя и придумай PIN:
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {noPin.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setNewbie(b);
                  setPin("");
                  setMsg(null);
                }}
                className="rounded-full border border-zinc-300 dark:border-zinc-600 px-3 py-1.5 text-sm text-zinc-700 dark:text-zinc-200"
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {board.length === 0 && <p className="text-center text-xs text-zinc-500">Флористов ещё нет — их добавляет менеджер (Прилавок → Флористы и зарплаты).</p>}
    </div>
  );
}
