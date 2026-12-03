"use client";

// Собрать букет: флорист тапает цветы, цена считается сразу
// (сумма цен стеблей, округлённая красиво; работа и упаковка уже в цене стебля).
// Исходы: на витрину (с фото) или продать сейчас (букетом / стеблями) - оплата
// одним нажатием, продажа сразу становится заказом с кассы.

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterData } from "./page";
import { btn, card, ghost, kc, nicePrice, rpcError, type SaleItem } from "./shared";
import { Checkout, type CheckoutTarget } from "./Checkout";

export async function uploadShopPhoto(file: File) {
  const supabase = createClient();
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `counter/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("warehouse-photos").upload(path, file, { contentType: file.type });
  if (error) throw error;
  return supabase.storage.from("warehouse-photos").getPublicUrl(path).data.publicUrl;
}

export function Build({ data, onDone }: { data: CounterData; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState<CheckoutTarget | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const byName = useMemo(() => new Map(data.stock.map((f) => [f.name, f])), [data.stock]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.stock
      .filter((f) => f.left > 0 || cart[f.name])
      .filter((f) => !s || f.display_name.toLowerCase().includes(s) || f.name.toLowerCase().includes(s))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "ru"));
  }, [data.stock, q, cart]);

  const lines = Object.entries(cart)
    .filter(([, n]) => n > 0)
    .map(([name, n]) => ({ f: byName.get(name)!, n }))
    .filter((x) => x.f);
  const sum = lines.reduce((a, x) => a + x.f.price * x.n, 0);
  const stems = lines.reduce((a, x) => a + x.n, 0);
  const bouquetPrice = nicePrice(sum);

  const add = (name: string, d: number) =>
    setCart((c) => {
      const n = Math.max(0, (c[name] ?? 0) + d);
      const next = { ...c, [name]: n };
      if (n === 0) delete next[name];
      return next;
    });

  async function toVitrina() {
    setBusy(true);
    setMsg(null);
    try {
      const photoUrl = photo ? await uploadShopPhoto(photo) : null;
      const { error } = await createClient().rpc("shop_sell", {
        p_kind: "vitrina",
        p_items: lines.map((x) => ({ name: x.f.name, qty: x.n })),
        p_photo: photoUrl,
        p_staff: data.who?.name ?? null,
        p_note: null,
      });
      if (error) throw new Error(rpcError(error.message));
      setCart({});
      setPhoto(null);
      await data.reload();
      onDone();
    } catch (e) {
      setMsg(`Не получилось: ${e instanceof Error ? e.message : "ошибка"}`);
    } finally {
      setBusy(false);
    }
  }

  function sell(kind: "client" | "stems") {
    const preview: SaleItem[] = lines.map((x) => ({ name: x.f.name, display_name: x.f.display_name, qty: x.n, price: x.f.price }));
    setCheckout({ mode: "new", kind, items: lines.map((x) => ({ name: x.f.name, qty: x.n })), preview, price: kind === "stems" ? sum : bouquetPrice, photo });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Найти цветок…"
          className="w-full rounded-full border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-4 py-2 text-sm"
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {list.map((f) => {
            const n = cart[f.name] ?? 0;
            return (
              <button
                key={f.name}
                onClick={() => add(f.name, 1)}
                className={`${card} relative flex items-center gap-2 p-2 text-left active:scale-[0.98] ${n ? "ring-2 ring-accent" : ""}`}
              >
                {f.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.photo} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">🌸</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-tight">{f.display_name}</span>
                  <span className="text-sm font-semibold">{f.price} Kč</span>
                  <span className="ml-1 text-[10px] text-zinc-500">есть {f.left}</span>
                </span>
                {n > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-white">
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {list.length === 0 && <p className="text-sm text-zinc-500">В холодильнике пусто — сначала прими накладную.</p>}
      </div>

      <div className={`${card} h-fit space-y-3 p-4 lg:sticky lg:top-4`}>
        <div className="text-sm font-semibold">Букет</div>
        {lines.length === 0 ? (
          <p className="text-xs text-zinc-500">Нажимай на цветы слева — каждый тап +1 стебель.</p>
        ) : (
          <ul className="space-y-1.5">
            {lines.map(({ f, n }) => (
              <li key={f.name} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 leading-tight">
                  {f.display_name}
                  {n > f.left && <span className="block text-[10px] text-amber-600">в учёте только {f.left} шт</span>}
                </span>
                <button onClick={() => add(f.name, -1)} className="h-7 w-7 rounded-full border border-zinc-300 dark:border-zinc-600">−</button>
                <span className="w-6 text-center font-medium">{n}</span>
                <button onClick={() => add(f.name, 1)} className="h-7 w-7 rounded-full border border-zinc-300 dark:border-zinc-600">+</button>
                <span className="w-16 text-right text-xs text-zinc-500">{kc(f.price * n)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-zinc-500">{stems} стеблей</span>
            <span className="text-3xl font-bold">{kc(bouquetPrice)}</span>
          </div>
          {sum > 0 && sum !== bouquetPrice && <div className="text-right text-[11px] text-zinc-500">стебли {kc(sum)} → округлено</div>}
        </div>

        <label className="block text-xs text-zinc-500">
          Фото букета (для витрины и сайта)
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" />
        </label>

        <div className="grid gap-1.5">
          <button disabled={busy || !lines.length} onClick={() => sell("client")} className={`${btn} bg-accent py-3 text-base text-white`}>
            Продать сейчас · {kc(bouquetPrice)}
          </button>
          <button disabled={busy || !lines.length} onClick={toVitrina} className={`${btn} ${ghost} py-2`}>
            {busy ? "Сохраняю…" : `🪟 Поставить на витрину · ${kc(bouquetPrice)}`}
          </button>
          <button disabled={busy || !lines.length} onClick={() => sell("stems")} className="text-xs text-zinc-500 hover:text-accent disabled:opacity-40">
            продать стеблями, без букета · {kc(sum)}
          </button>
          {lines.length > 0 && (
            <button onClick={() => setCart({})} className="text-xs text-zinc-500 hover:text-rose-600">
              очистить
            </button>
          )}
        </div>
        {msg && <p className="text-xs text-rose-600">{msg}</p>}
      </div>
      {checkout && (
        <Checkout
          target={checkout}
          data={data}
          uploadPhoto={uploadShopPhoto}
          onClose={() => setCheckout(null)}
          onDone={(warning) => {
            setCheckout(null);
            setCart({});
            setPhoto(null);
            if (warning) setMsg(warning);
            else onDone();
          }}
        />
      )}
    </div>
  );
}
