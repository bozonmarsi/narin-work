"use client";

// Оплата продажи с прилавка. По умолчанию "забирает сейчас" - одно нажатие
// на способ оплаты, и всё: продажа записана, заказ с кассы создан.
// Клиент по карте (баллы) и "позже / курьер" - по желанию, свёрнуты.

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { COURIER_FEE, composition, createKassaOrder, type Customer, type When } from "./kassa";
import { kc, rpcError, type Sale, type SaleItem } from "./shared";

export type CheckoutTarget =
  | { mode: "new"; kind: "client" | "stems"; items: { name: string; qty: number }[]; preview: SaleItem[]; price: number; photo: File | null }
  | { mode: "existing"; sale: Sale };

const PAY = [
  { key: "card", label: "Картой", icon: "💳" },
  { key: "cash", label: "Наличными", icon: "💵" },
  { key: "transfer", label: "Переводом", icon: "🏦" },
] as const;

function inHours(h: number) {
  const d = new Date(Date.now() + h * 3600000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function Checkout({
  target,
  data,
  onClose,
  onDone,
  uploadPhoto,
}: {
  target: CheckoutTarget;
  data: CounterData;
  onClose: () => void;
  onDone: (warning?: string) => void;
  uploadPhoto: (f: File) => Promise<string>;
}) {
  const [when, setWhen] = useState<When>("now");
  const [at, setAt] = useState(inHours(2));
  const [address, setAddress] = useState("");
  const [showClient, setShowClient] = useState(false);
  const [code, setCode] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const items = target.mode === "new" ? target.preview : target.sale.items;
  const price = target.mode === "new" ? target.price : target.sale.price;
  const total = price + (when === "courier" ? COURIER_FEE : 0);
  const ready = when === "now" || (when === "later" && at) || (when === "courier" && at && address.trim());

  async function lookup() {
    if (!code.trim()) return;
    const { data: c } = await createClient().rpc("lookup_customer_by_code", { p_code: code.trim() }).maybeSingle();
    if (!c) return setErr("Клиент с таким кодом не найден");
    setErr(null);
    const cu = c as Customer;
    setCustomer(cu);
    setName(cu.customer_name ?? "");
    setPhone(cu.customer_phone ?? "");
    setCode("");
  }

  async function pay(payment: "cash" | "card" | "transfer") {
    if (!ready || busy) return;
    setBusy(true);
    setErr(null);
    try {
      let sale: Sale;
      if (target.mode === "new") {
        const photoUrl = target.photo ? await uploadPhoto(target.photo) : null;
        const { data: s, error } = await createClient().rpc("shop_sell", {
          p_kind: target.kind,
          p_items: target.items,
          p_photo: photoUrl,
          p_staff: data.who?.name ?? null,
          p_note: null,
        });
        if (error || !s) throw new Error(rpcError(error?.message));
        sale = s as Sale;
      } else sale = target.sale;
      const r = await createKassaOrder({ sale, payment, when, at, address, name, phone, customer, staff: data.who });
      await data.reload();
      onDone(r.warning);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ошибка");
      setBusy(false);
    }
  }

  const field = "w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-transparent px-2.5 py-2 text-sm";
  const chip = (on: boolean) =>
    `flex-1 rounded-full px-3 py-2 text-sm font-medium ${on ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white dark:bg-zinc-900 p-5 sm:rounded-3xl">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-4xl font-bold">{kc(total)}</div>
            <div className="mt-1 text-xs text-zinc-500">{composition(items)}</div>
          </div>
          <button onClick={onClose} className="text-zinc-400">✕</button>
        </div>

        <div className="flex gap-1.5">
          <button onClick={() => setWhen("now")} className={chip(when === "now")}>Забирает сейчас</button>
          <button onClick={() => setWhen("later")} className={chip(when === "later")}>Позже</button>
          <button onClick={() => setWhen("courier")} className={chip(when === "courier")}>Курьер</button>
        </div>
        {when !== "now" && (
          <div className="space-y-2">
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={field} />
            {when === "courier" && <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Адрес доставки" className={field} />}
            {when === "courier" && <p className="text-xs text-zinc-500">Доставка +{COURIER_FEE} Kč уже в сумме.</p>}
          </div>
        )}

        {!showClient && !customer ? (
          <button onClick={() => setShowClient(true)} className="text-xs text-zinc-500 hover:text-accent">
            ＋ клиент по карте или телефон (баллы, связь)
          </button>
        ) : (
          <div className="space-y-2 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 p-3">
            {customer ? (
              <div className="flex items-center justify-between text-sm">
                <span>
                  {customer.customer_name || customer.email} · {customer.balance} б.
                </span>
                <button onClick={() => setCustomer(null)} className="text-xs text-zinc-500">убрать</button>
              </div>
            ) : (
              <input
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && lookup()}
                placeholder="Сканируй карту клиента (или введи код) + Enter"
                className={field}
              />
            )}
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Имя" className={field} />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Телефон" inputMode="tel" className={field} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {PAY.map((p) => (
            <button
              key={p.key}
              disabled={!ready || busy}
              onClick={() => pay(p.key)}
              className="flex flex-col items-center gap-1 rounded-2xl bg-accent py-4 text-sm font-semibold text-white active:scale-95 disabled:opacity-40"
            >
              <span className="text-2xl">{p.icon}</span>
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-center text-[11px] text-zinc-500">
          {busy ? "Записываю…" : "Нажми, как клиент заплатил — продажа и заказ запишутся сразу."}
        </p>
        {err && <p className="text-center text-xs text-rose-600">{err}</p>}
      </div>
    </div>
  );
}
