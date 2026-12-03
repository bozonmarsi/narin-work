"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { uploadShopPhoto } from "./Build";
import { Checkout } from "./Checkout";
import { ageLabel, btn, card, daysSince, ghost, kc, rpcError, type Sale } from "./shared";

const KIND: Record<Sale["kind"], string> = { vitrina: "букет с витрины", client: "букет клиенту", stems: "стебли" };

function sameDay(a: string, b: Date) {
  const d = new Date(a);
  return d.getFullYear() === b.getFullYear() && d.getMonth() === b.getMonth() && d.getDate() === b.getDate();
}

export function Vitrina({ data }: { data: CounterData }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [selling, setSelling] = useState<Sale | null>(null);
  const vitrina = data.sales.filter((s) => s.status === "vitrina");
  const today = new Date();
  const soldToday = data.sales.filter((s) => s.status === "sold" && sameDay(s.closed_at ?? s.created_at, today));
  const lostToday = data.sales.filter((s) => s.status === "written_off" && sameDay(s.closed_at ?? s.created_at, today));
  const recent = data.sales.filter((s) => s.status !== "vitrina").slice(0, 40);

  async function setStatus(s: Sale, status: "written_off", photo?: string) {
    setBusy(s.id);
    setMsg(null);
    const { error } = await createClient().rpc("shop_sale_status", { p_id: s.id, p_status: status, p_photo: photo ?? null });
    setBusy(null);
    if (error) return setMsg(rpcError(error.message));
    await data.reload();
  }
  async function addPhoto(s: Sale, file: File) {
    setBusy(s.id);
    try {
      const url = await uploadShopPhoto(file);
      await createClient().rpc("shop_sale_status", { p_id: s.id, p_status: "vitrina", p_photo: url });
      await data.reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "фото не загрузилось");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} p-3`}>
          <div className="text-xs text-zinc-500">Продано сегодня</div>
          <div className="text-xl font-semibold">{kc(soldToday.reduce((a, s) => a + s.price, 0))}</div>
          <div className="text-[11px] text-zinc-500">{soldToday.length} продаж</div>
        </div>
        <div className={`${card} p-3`}>
          <div className="text-xs text-zinc-500">На витрине</div>
          <div className="text-xl font-semibold">{vitrina.length}</div>
          <div className="text-[11px] text-zinc-500">на {kc(vitrina.reduce((a, s) => a + s.price, 0))}</div>
        </div>
        <div className={`${card} p-3`}>
          <div className="text-xs text-zinc-500">Списано букетов сегодня</div>
          <div className="text-xl font-semibold">{lostToday.length}</div>
        </div>
      </div>

      {msg && <p className="text-xs text-rose-600">{msg}</p>}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Витрина</h2>
        {vitrina.length === 0 && <div className={`${card} p-5 text-center text-sm text-zinc-500`}>На витрине пусто. Собери букет на вкладке «Собрать».</div>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {vitrina.map((s) => {
            const days = daysSince(s.created_at);
            return (
              <div key={s.id} className={`${card} overflow-hidden`}>
                {s.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.photo_url} alt="" className="aspect-[4/5] w-full object-cover" />
                ) : (
                  <label className="flex aspect-[4/5] w-full cursor-pointer flex-col items-center justify-center gap-1 bg-zinc-50 dark:bg-zinc-800/50 text-sm text-zinc-500">
                    📷 добавить фото
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && addPhoto(s, e.target.files[0])} />
                  </label>
                )}
                <div className="space-y-2 p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold">{kc(s.price)}</span>
                    <span className={`text-xs ${days >= 3 ? "text-amber-600" : "text-zinc-500"}`}>
                      {ageLabel(days)}
                      {s.staff_name ? ` · ${s.staff_name}` : ""}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">{s.items.map((i) => `${i.display_name} ×${i.qty}`).join(", ")}</p>
                  <div className="flex gap-1.5">
                    <button disabled={busy === s.id} onClick={() => setSelling(s)} className={`${btn} flex-1 bg-accent text-white`}>
                      Продать · {kc(s.price)}
                    </button>
                    <button
                      disabled={busy === s.id}
                      onClick={() => confirm("Букет завял — списать?") && setStatus(s, "written_off")}
                      className={`${btn} ${ghost}`}
                    >
                      Списать
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-1.5">
        <h2 className="text-sm font-semibold">Последние продажи</h2>
        {recent.length === 0 && <p className="text-xs text-zinc-500">Пока ничего.</p>}
        {recent.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800 py-1.5 text-sm">
            <span className="w-28 shrink-0 text-xs text-zinc-500">
              {new Date(s.closed_at ?? s.created_at).toLocaleString("ru-RU", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs">
              <span className={s.status === "written_off" ? "text-rose-600" : "text-zinc-500"}>{s.status === "written_off" ? "списан" : KIND[s.kind]}</span>
              {" · "}
              {s.items.map((i) => `${i.display_name} ×${i.qty}`).join(", ")}
            </span>
            <span className={`shrink-0 font-medium ${s.status === "written_off" ? "text-zinc-400 line-through" : ""}`}>{kc(s.price)}</span>
          </div>
        ))}
      </section>
      {selling && (
        <Checkout
          target={{ mode: "existing", sale: selling }}
          data={data}
          uploadPhoto={uploadShopPhoto}
          onClose={() => setSelling(null)}
          onDone={(warning) => {
            setSelling(null);
            if (warning) setMsg(warning);
          }}
        />
      )}
    </div>
  );
}
