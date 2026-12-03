// Продажа с прилавка = обычный заказ с кассы (tilda_orders, KASSA-…), как в
// "Новый заказ с кассы" на складе: тот же список заказов, курьеры, баллы клиента.

import { createClient } from "@/lib/supabase/client";
import { getCashbackPercent } from "@/lib/loyalty";
import type { Sale, SaleItem } from "./shared";

export const COURIER_FEE = 159;
export type When = "now" | "later" | "courier";
export type Customer = { email: string; balance: number; customer_name: string | null; customer_phone: string | null };

export type KassaInput = {
  sale: Sale;
  payment: "cash" | "card" | "transfer";
  when: When;
  at: string | null; // datetime-local для "позже" / "курьер"
  address: string;
  name: string;
  phone: string;
  customer: Customer | null;
  staff: { id: string; name: string } | null;
};

export function composition(items: SaleItem[]) {
  return items.map((i) => `${i.display_name} ×${i.qty}`).join(", ");
}

export async function createKassaOrder(x: KassaInput): Promise<{ warning?: string }> {
  const supabase = createClient();
  const now = new Date().toISOString();
  const fee = x.when === "courier" ? COURIER_FEE : 0;
  const total = x.sale.price + fee;
  const title = x.sale.kind === "stems" ? "Květiny z prodejny (na kusy)" : "Kytice z prodejny";
  const orderId = "KASSA-" + crypto.randomUUID().split("-")[0].toUpperCase();
  const name = x.name.trim() || x.customer?.customer_name || "Клиент с прилавка";

  const { data: order, error } = await supabase
    .from("tilda_orders")
    .insert({
      order_id: orderId,
      customer_name: name,
      recipient_name: name,
      customer_phone: x.phone.trim() || x.customer?.customer_phone || null,
      customer_email: x.customer?.email ?? null,
      delivery_date: x.when === "now" || !x.at ? now : new Date(x.at).toISOString(),
      delivery_type: x.when === "courier" ? `Doručení kurýrem = ${COURIER_FEE}` : "Osobní odběr = 0",
      address: x.when === "courier" ? x.address.trim() : null,
      payment_method: x.payment,
      payment_status: "🟢 Оплачено",
      // Забрал сразу - заказ закрыт; позже / курьер - букет уже собран и ждёт.
      status: x.when === "now" ? "delivered" : "assembled",
      order_total: total,
      goods_total: x.sale.price,
      confirmed_at: now,
      checkout_source: "prodejna",
      products_text: `${title}: ${composition(x.sale.items)}`,
      florist_comment: `Прилавок: ${composition(x.sale.items)}${x.staff ? ` · ${x.staff.name}` : ""}`,
      raw_payload: {
        payment: { products: [{ name: title, price: String(x.sale.price), quantity: 1 }], amount: String(total), subtotal: String(x.sale.price) },
        prodejna: { sale_id: x.sale.id, items: x.sale.items },
      },
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(error?.message ?? "заказ не создан");

  await supabase.rpc("shop_sale_link", { p_id: x.sale.id, p_order: order.id, p_payment: x.payment, p_staff: x.staff?.id ?? null });

  // Баллы - отдельно: продажа уже состоялась, ошибку только показываем.
  if (x.customer) {
    try {
      const { data: earnedRows } = await supabase.from("points_transactions").select("amount").ilike("user_email", x.customer.email).gt("amount", 0);
      const earnedSoFar = (earnedRows ?? []).reduce((a, r) => a + r.amount, 0);
      const points = Math.floor((total * getCashbackPercent(earnedSoFar)) / 100);
      if (points > 0) {
        const { error: e } = await supabase.from("points_transactions").insert({
          user_email: x.customer.email,
          amount: points,
          type: "accrual",
          order_id: orderId,
          description: "Начисление за покупку в магазине",
        });
        if (e) throw e;
        await supabase.from("tilda_orders").update({ earned_points: points }).eq("id", order.id);
      }
    } catch (e) {
      return { warning: `Продажа записана, но баллы не начислились: ${e instanceof Error ? e.message : "ошибка"}` };
    }
  }
  return {};
}
