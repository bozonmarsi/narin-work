"use client";

// Пришла / ушла: флорист вводит свой PIN на общем компьютере магазина.
// Первый ввод за день открывает смену, следующий - закрывает.

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { card, rpcError } from "./shared";

function hm(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
}
const time = (s: string) => new Date(s).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export function Clock({ data }: { data: CounterData }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(p = pin) {
    if (p.length < 4 || busy) return;
    setBusy(true);
    const { data: r, error } = await createClient().rpc("staff_clock", { p_pin: p });
    setBusy(false);
    setPin("");
    if (error) return setMsg({ ok: false, text: rpcError(error.message) });
    const res = r as { name: string; action: "in" | "out"; at: string; started_at?: string };
    setMsg({
      ok: true,
      text:
        res.action === "in"
          ? `${res.name}, смена началась в ${time(res.at)}. Хорошего дня!`
          : `${res.name}, смена закончена в ${time(res.at)}: ${hm(new Date(res.at).getTime() - new Date(res.started_at!).getTime())}. До завтра!`,
    });
    await data.reload();
  }

  const press = (d: string) => {
    setMsg(null);
    setPin((p) => (p.length >= 6 ? p : p + d));
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
      <div className={`${card} space-y-3 p-5`}>
        <div className="text-center text-sm text-zinc-500">Введи свой PIN — отметит приход или уход</div>
        <div className="flex h-12 items-center justify-center gap-2 text-3xl tracking-[0.4em]">{pin.replace(/./g, "●") || <span className="text-base tracking-normal text-zinc-400">PIN</span>}</div>
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} onClick={() => press(d)} className="h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-xl font-medium active:scale-95">
              {d}
            </button>
          ))}
          <button onClick={() => setPin("")} className="h-14 rounded-2xl text-sm text-zinc-500">
            стереть
          </button>
          <button onClick={() => press("0")} className="h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-xl font-medium active:scale-95">
            0
          </button>
          <button onClick={() => submit()} disabled={pin.length < 4 || busy} className="h-14 rounded-2xl bg-accent text-lg font-semibold text-white disabled:opacity-40">
            OK
          </button>
        </div>
        <input
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          inputMode="numeric"
          type="password"
          autoFocus
          className="sr-only"
          aria-label="PIN"
        />
        {msg && <p className={`rounded-xl p-3 text-center text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"}`}>{msg.text}</p>}
      </div>

      <div className={`${card} p-5`}>
        <div className="mb-2 text-sm font-semibold">Сейчас</div>
        {data.board.length === 0 ? (
          <p className="text-sm text-zinc-500">Флористов ещё нет — менеджер добавляет их в «Цены и флористы».</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {data.board.map((b) => (
              <li key={b.name} className="flex items-center justify-between">
                <span>{b.name}</span>
                {b.on_shift_since ? (
                  <span className="text-emerald-600">на смене с {time(b.on_shift_since)}</span>
                ) : (
                  <span className="text-zinc-400">не на смене</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
