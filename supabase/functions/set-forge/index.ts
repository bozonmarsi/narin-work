// Кузница сетов (Магазин -> Кузница сетов в narin-work). Сеты собираются из пражского склада Van Vliet (vv_catalog, в наличии) и прайса Голландии на равных.
//
//   { action: "import", file_name, file_b64 }
//       -> разбирает Excel прайса Голландии Van Vliet ("Pricelists_DD-MM-YYYY.xlsx",
//          колонки Zbozi / Objednat po / Barva / Kvalita / Pestitel / Puvod / Tags /
//          delka / Baleni / Bunch / Bucket) в forge_pricelists + forge_pricelist_items.
//   { action: "generate", pricelist_id, count?, hint? }
//       -> Claude придумывает сеты из 2-9 позиций по Праге + этому прайсу, каждое название
//          цветка проверяется по прайсу (точно как в каталоге Van Vliet), количество
//          округляется до упаковки, себестоимость = Bunch x 1,21 DPH x штук.
//          Пишет в forge_candidates (status pending).
//   { action: "vase_prompt", candidate_id }
//       -> Claude пишет подробный английский промт для генератора картинок: все цветы сета
//          одной композицией в красивой китайской вазе на белом фоне.
//          Сохраняет в forge_candidates.vase_prompt, возвращает { prompt }.
//
// Только менеджер (его сессия Supabase). Секреты: ANTHROPIC_API_KEY.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.12.0'
import * as XLSX from 'npm:xlsx@0.18.5'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const DPH = 1.21
const MAX_PACK = 25

type Item = {
  src?: 'praha' | 'nl'
  stock?: number | null
  photo?: string | null
  name: string
  order_per: number | null
  color: string | null
  quality: string | null
  grower: string | null
  origin: string | null
  tags: string | null
  length_cm: number | null
  packing: string | null
  price_bunch: number | null
  price_bucket: number | null
}

function norm(s: unknown) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}
function num(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
function txt(v: unknown): string | null {
  const s = String(v ?? '').trim()
  return s && s !== '.' ? s : null
}

function parseWorkbook(bytes: Uint8Array): Item[] {
  const wb = XLSX.read(bytes, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) as unknown[][]
  const head = (rows[0] ?? []).map(norm)
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const c = {
    name: col('zbozi'),
    per: col('objednat po'),
    color: col('barva'),
    quality: col('kvalita'),
    grower: col('pestitel'),
    origin: col('puvod'),
    tags: col('tags'),
    length: col('delka'),
    packing: col('baleni'),
    bunch: col('bunch'),
    bucket: col('bucket'),
  }
  if (c.name < 0) throw new Error('no_zbozi_column')
  const out: Item[] = []
  for (const r of rows.slice(1)) {
    const name = txt(r[c.name])
    if (!name) continue
    const g = (i: number) => (i >= 0 ? r[i] : null)
    out.push({
      name,
      order_per: num(g(c.per)),
      color: txt(g(c.color)),
      quality: txt(g(c.quality)),
      grower: txt(g(c.grower)),
      origin: txt(g(c.origin)),
      tags: txt(g(c.tags)),
      length_cm: num(g(c.length)),
      packing: txt(g(c.packing)),
      price_bunch: num(g(c.bunch)),
      price_bucket: num(g(c.bucket)),
    })
  }
  return out
}

function arrivalFromName(fileName: string): string | null {
  const m = fileName.match(/(\d{1,2})-(\d{1,2})-(\d{4})/)
  if (!m) return null
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

const SET_SCHEMA = {
  type: 'object',
  properties: {
    sets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Название-образ по-чешски, формат "SET DŮM U JEZERA" (2-4 слова, заглавными).' },
          description_cs: { type: 'string', description: 'Popis pro web v cestine, 1-2 vety, bez patosu.' },
          idea_ru: { type: 'string', description: 'По-русски, 1-2 строки: какая сцена/образ и что в сете неожиданного.' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                catalog_name: { type: 'string', description: 'ТОЧНО как в прайсе, символ в символ.' },
                common_ru: { type: 'string', description: 'Обычное название по-русски: вид + цвет + форма, напр. "Эустома зелёная махровая".' },
                label_cs: { type: 'string', description: 'Radek slozeni v cestine: "EUSTOMA ZELENA (PLNE KVETY)".' },
                role: { type: 'string', enum: ['akcent', 'objem', 'faktura'] },
                qty: { type: 'integer', description: 'Сколько стеблей/веток этой позиции в сете: целая упаковка (pack); в большом сете можно часть упаковки: 1, 3, 5.' },
              },
              required: ['catalog_name', 'common_ru', 'label_cs', 'role', 'qty'],
              additionalProperties: false,
            },
          },
        },
        required: ['name', 'description_cs', 'idea_ru', 'items'],
        additionalProperties: false,
      },
    },
  },
  required: ['sets'],
  additionalProperties: false,
}

const SIZE_RULE = {
  small: 'Все сеты маленькие: 3-4 позиции, qty только целыми упаковками.',
  big: 'Все сеты БОЛЬШИЕ: 6-9 позиций.',
  mix: 'Примерно половина маленьких (3-4 позиции, только целые упаковки) и половина больших (6-9 позиций).',
}

const SYSTEM = `Ты арт-директор и флорист магазина NARIN (Прага). Ты придумываешь СЕТЫ: несколько отдельных охапок (каждая - один сорт, обычно целая упаковка поставщика), которые покупатель расставляет по разным вазам или собирает в один большой массив. Цветы - из двух списков Van Vliet ниже: ПРАГА (склад в Праге) и ГОЛЛАНДИЯ (под заказ к дате прихода). Оба списка РАВНОПРАВНЫ: выбирай самую сильную комбинацию, неважно, откуда цветы и в какой пропорции.

ГЛАВНОЕ: владельцу НЕ нужны базовые сеты ("розовое к розовому", "розы + эустома + зелень"). Каждый сет - это ОБРАЗ: место, сцена, время, настроение, фактура материала. Сначала придумай образ, потом подбери под него цветы так, чтобы по составу этот образ угадывался. Примеры образов: дом у озера (зелёная гортензия + тёмно-бордовые каллы + тёмно-красный антуриум + декоративная зелень); степь (сухой хлопок + алые розы + белая эустома + Green Trick); холодный кобальт без пафоса (синий дельфиниум + оксипеталум + персиковый диантус + ветки); глянцевая архитектура против мягкой массы (зелёные антуриумы + персиковая пионовидная кустовая роза + диантус лайм); дикая экзотика (протея + розовые пионы + молюцелла + орнитогалум).

Как собирать:
- В каждом сете есть НЕОЖИДАННЫЙ элемент: необычная фактура (антуриум, протея, леукоспермум, анигозантос, целозия, эрингиум, молюцелла, скабиоза-коробочки, хлопок, ветки, злаки, суккулентная зелень), непривычный цвет (зелёная гортензия, тёмно-бордовая калла, чёрно-фиолетовая эустома, терракота, лайм) или смелый контраст. Обычные розы/эустома/хризантемы допустимы только как фон для такого элемента.
- Роли охапок: akcent (крупная выразительная форма), objem (мягкая масса), faktura (линия, текстура, зелень, ветки). Минимум один akcent или яркая faktura.
- Палитра продуманная: тон в тон с одним глубоким акцентом, или один смелый контраст. Тёмные, глубокие, "взрослые" сочетания приветствуются. В маленьком сете не больше трёх цветов.
- МАЛЕНЬКИЙ сет, 3-4 позиции: каждая - целая упаковка (qty = pack), лишних стеблей нет.
- БОЛЬШОЙ сет, 6-9 позиций, - щедрая палитра для большой композиции, а не куча всего подряд. Обязательно: 1-2 главных акцента (экзотика, 1-5 стеблей), 2-3 объёма, 2-3 фактуры/линии, веточка или зелень для силуэта. Один ведущий тон, один поддерживающий и одна искра контраста; до пяти оттенков, если читается один образ. Примеры владельца: "антуриум 3 + орнитогалум 10 + эустома 10 + подсолнухи 5 + хризантема бигуди 10 + леукоспермум 5 + сафари 5 + онцидиум 5 + 3 ветки корилуса"; "хризантема спайдер 10 + гвоздика 20 + гиперикум 10 + сафари 5 + эустома 10 + каллы 5 + кустовые розы 10 + 1 стебель протеи". В большом сете можно брать часть упаковки (1, 3 или 5 стеблей) для акцента, линии и веток.
- Длины охапок в сете близкие (разница до ~20 см), кроме высоких свечей и веток.
- Не брать окрашенные (Painted & Dyed); зелень Dec.: не больше одной позиции в маленьком сете и двух в большом.
- Учитывай сезон по дате прихода (ноябрь-декабрь: можно зимние образы, но не только Рождество).
- Сеты разные между собой по образу и палитре, не повторяют уже предложенные (список ниже).
- catalog_name копируй из прайса СИМВОЛ В СИМВОЛ - по нему владелец ищет цветок в каталоге поставщика.

Название: образ по-чешски, 2-4 слова, заглавными, формат "SET DŮM U JEZERA", "SET STEP", "SET STUDENÝ KOBALT". Свои, не из примеров, без имён художников. label_cs - строка состава в духе "ANTURIUM TMAVĚ ČERVENÝ (LESKLÁ SRDCE)": вид, цвет, а в скобках - фактура/форма. Popis - по-чешски, 1-2 короткие фразы про образ и фактуру, без пафоса и без слов "krásný", "nádherný".`

const VASE_SYSTEM = `You write prompts for an image generator (Midjourney / GPT image / Gemini). The florist wants to SEE what a single arrangement made from ALL flowers of a set looks like, to judge whether the combination is beautiful.

Write ONE detailed English prompt, 150-250 words, plain text, no headings, no markdown, no quotes around it.

Rules:
- ONE arrangement in ONE vase, made from ALL listed flowers together, exactly as it would really look at home: stems are NOT cut shorter, they stand in the vase at their real length. The heights above the rim are calculated for you in the input - put them into the prompt as fractions of the vase height ("the spider chrysanthemum heads reach about 1.3 vase-heights above the rim") because image models ignore centimetres; also give the overall height of the whole arrangement relative to the vase.
- Real scale: give each flower head's real diameter and compare it to the vase ("each head is about as wide as the vase neck", "a third of the vase height"). Never enlarge heads.
- Honest volume: the stem counts are small and must look small - 10 stems look like 10 stems, do not make it fuller, denser or more lush than that count really is. Natural, slightly imperfect placement like a person put the bunch in a vase at home; three-dimensional (some heads turned sideways or away), not a flat fan facing the camera, not a showy florist display.
- Use ONLY the flowers listed, in the listed quantities (say the exact number of stems for each: "7 stems of ..."). No filler greenery, no extra flowers, no ribbons, no wrapping.
- Catalogue names are cryptic Dutch trade names: translate each into what it really looks like - botanical name + concrete visual features (head size and shape, petal form, colour with nuance, stem/branch habit, leaves). E.g. "Eust (dbl) alissa champag" -> double lisianthus (Eustoma) with ruffled champagne-beige rose-like blooms.
- The vase: a beautiful Chinese vase - choose the one that suits the palette of the flowers (e.g. Ming-style blue-and-white porcelain, celadon green glaze, ox-blood red glaze, white porcelain meiping, crackle-glaze ceramic); describe its shape, glaze and colour; its height is given in the input - use exactly that.
- Background: pure seamless white studio background, nothing else in the frame, no props, no table edge, no people, no text.
- Photography: studio product photo, soft diffused light, gentle natural shadow under the vase, true-to-life colours, 50-85 mm lens, eye-level, whole vase and arrangement in frame, like a real catalogue photo of an actual arrangement, not an idealised render.
- End with: "Photorealistic, not illustrated, no text, no watermark." and an aspect ratio "--ar 4:5".`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: userData } = token ? await supabase.auth.getUser(token) : { data: { user: null } }
    const user = userData?.user
    if (!user) return json({ ok: false, error: 'unauthorized' }, 401)
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
    if (profile?.role !== 'manager') return json({ ok: false, error: 'forbidden' }, 403)

    const body = await req.json().catch(() => ({}))

    if (body?.action === 'import') {
      const fileName = String(body?.file_name ?? 'pricelist.xlsx')
      const b64 = String(body?.file_b64 ?? '')
      if (!b64) return json({ ok: false, error: 'no_file' }, 400)
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
      const items = parseWorkbook(bytes)
      if (!items.length) return json({ ok: false, error: 'empty_pricelist' }, 400)
      const { data: pl, error } = await supabase
        .from('forge_pricelists')
        .insert({ uploaded_by: user.id, file_name: fileName, arrival_date: arrivalFromName(fileName), row_count: items.length })
        .select('id, uploaded_at, file_name, arrival_date, row_count')
        .single()
      if (error || !pl) return json({ ok: false, error: error?.message ?? 'insert_failed' }, 500)
      for (let i = 0; i < items.length; i += 500) {
        const { error: e2 } = await supabase.from('forge_pricelist_items').insert(items.slice(i, i + 500).map((it) => ({ ...it, pricelist_id: pl.id })))
        if (e2) return json({ ok: false, error: e2.message }, 500)
      }
      return json({ ok: true, pricelist: pl })
    }

    if (body?.action === 'generate') {
      const pricelistId = String(body?.pricelist_id ?? '')
      const count = Math.min(Math.max(Number(body?.count) || 6, 1), 10)
      const size: 'small' | 'big' | 'mix' = body?.size === 'small' || body?.size === 'big' ? body.size : 'mix'
      const hint = String(body?.hint ?? '').trim().slice(0, 300)

      // Прайс Голландии необязателен: без него сеты собираются только из пражского склада.
      const { data: pl } = pricelistId
        ? await supabase.from('forge_pricelists').select('id, arrival_date').eq('id', pricelistId).maybeSingle()
        : { data: null }
      if (pricelistId && !pl) return json({ ok: false, error: 'pricelist_not_found' }, 404)
      const { data: rows } = pl
        ? await supabase.from('forge_pricelist_items').select('*').eq('pricelist_id', pricelistId).limit(20000)
        : { data: [] }

      // Пражский склад Van Vliet (сканер, 4 раза в день): то, что есть в наличии
      // прямо сейчас. Оба источника равноправны, ничего не склеиваем: похожие названия
      // часто оказываются разными цветами (Kalimba / Kalimba orange).
      const { data: praha } = await supabase
        .from('vv_catalog')
        .select('product, color, quality, grower, order_per, price, stock, photo, last_seen')
        .gt('stock', 0)
        .gt('price', 0)
        // Сорт, которого сканер давно не видел, уже распродан (stock там остаётся старый).
        .gte('last_seen', new Date(Date.now() - 36 * 3600 * 1000).toISOString())
        .limit(5000)
      const prahaItems: Item[] = (praha ?? [])
        .filter((r) => (r.order_per ?? 1) <= MAX_PACK && r.stock >= (r.order_per ?? 1))
        // Крашеное, металлизированное, ёлки/венки/мешки - не цветы для сета.
        .filter((r) => !/\bdyed\b|^metal\b|^venec|^stromecek|^sob [sml]\b|^nobilis|^wax apple|birch (white|gold|platinum)|^(dec|cinerea).*\b(gold|platinum)\b/i.test(r.product))
        .map((r) => ({
          src: 'praha' as const,
          stock: r.stock,
          photo: r.photo,
          name: r.product,
          order_per: r.order_per,
          color: r.color && r.color !== 'N.A.' && r.color !== 'Misc' ? r.color : null,
          quality: r.quality,
          grower: r.grower,
          origin: null,
          tags: null,
          length_cm: Number(r.product.match(/(\d+)\s*cm/i)?.[1]) || null,
          packing: null,
          price_bunch: Number(r.price),
          price_bucket: null,
        }))

      // Один сорт = одна строка: самая дешёвая по Bunch, без окрашенных и огромных упаковок.
      const byName = new Map<string, Item>()
      for (const r of (rows ?? []) as Item[]) {
        if (r.price_bunch == null || r.price_bunch <= 0) continue
        if (r.order_per != null && r.order_per > MAX_PACK) continue
        if ((r.tags ?? '').toLowerCase().includes('painted')) continue
        const prev = byName.get(r.name)
        if (!prev || (prev.price_bunch ?? Infinity) > r.price_bunch) byName.set(r.name, { ...r, src: 'nl' })
      }
      const byPraha = new Map<string, Item>()
      for (const r of prahaItems) {
        const prev = byPraha.get(r.name)
        if (!prev || (prev.price_bunch ?? Infinity) > (r.price_bunch ?? Infinity)) byPraha.set(r.name, r)
      }
      const offer = [...byName.values(), ...byPraha.values()].sort((a, b) => a.name.localeCompare(b.name))
      if (offer.length < 10) return json({ ok: false, error: 'too_few_items' }, 400)
      const line = (r: Item) => `${r.name} | ${r.color ?? '-'} | pack ${r.order_per ?? 1} | ${r.length_cm ?? '-'}cm | ${r.price_bunch} Kc${r.src === 'praha' ? ` | na sklade ${r.stock}` : ''}`
      const prahaLines = offer.filter((r) => r.src === 'praha').map(line)
      const nlLines = offer.filter((r) => r.src === 'nl').map(line)

      const { data: past } = await supabase
        .from('forge_candidates')
        .select('name, status, reject_note, items')
        .order('created_at', { ascending: false })
        .limit(80)
      const describe = (c: { name: string; items: { common_ru?: string }[] }) => `${c.name}: ${(c.items ?? []).map((i) => i.common_ru).join(' + ')}`
      const taken = (past ?? []).filter((c) => c.status === 'taken').slice(0, 15).map(describe)
      const rejected = (past ?? []).filter((c) => c.status === 'rejected').slice(0, 20).map((c) => `${describe(c)}${c.reject_note ? ` - причина: ${c.reject_note}` : ''}`)
      const already = (past ?? []).filter((c) => c.status === 'pending').map(describe)

      const user_msg = [
        pl ? `Дата прихода из Голландии: ${pl.arrival_date ?? 'неизвестна'}.` : 'Прайса Голландии нет - только пражский склад.',
        `Собери ${count} разных сетов. ${SIZE_RULE[size]}`,
        hint ? `Пожелание владельца: ${hint}` : '',
        taken.length ? `Владелец ВЗЯЛ такие сеты (делай в этом духе, но не повторяй):\n${taken.join('\n')}` : '',
        rejected.length ? `Владелец ОТКЛОНИЛ (не повторяй эти ошибки):\n${rejected.join('\n')}` : '',
        already.length ? `Уже предложены и ждут решения (не повторяй):\n${already.join('\n')}` : '',
        'Формат строк: название | цвет | упаковка | длина | цена за стебель без DPH | наличие (только Прага). pack 1 = продаётся поштучно (антуриум, цимбидиум) или пучком (Dec. ... gram).',
        'Если один и тот же сорт того же цвета есть в обоих списках, бери пражский: его не надо ждать. Не бери из Праги больше, чем есть на складе.',
        `ПРАГА - склад Van Vliet в Праге (цвет тут часто не указан - определяй по названию сорта):\n${prahaLines.join('\n') || '-'}`,
        nlLines.length ? `ГОЛЛАНДИЯ - под заказ к дате прихода:\n${nlLines.join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')

      const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-5',
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SET_SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: user_msg }],
      } as never)
      const msg = (await stream.finalMessage()) as unknown as { stop_reason: string; content: { type: string; text?: string }[] }
      if (msg.stop_reason === 'refusal') return json({ ok: false, error: 'model_refused' }, 502)
      const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
      let parsed: { sets: { name: string; description_cs: string; idea_ru: string; items: { catalog_name: string; common_ru: string; label_cs: string; role: string; qty: number }[] }[] }
      try {
        parsed = JSON.parse(text)
      } catch {
        return json({ ok: false, error: 'bad_model_output', stop_reason: msg.stop_reason }, 502)
      }

      // Проверка: каждое название ровно из прайса, количество кратно упаковке.
      const exact = new Map(offer.map((r) => [r.name, r]))
      const loose = new Map(offer.map((r) => [norm(r.name), r]))
      const inserts = []
      let dropped = 0
      for (const s of parsed.sets ?? []) {
        const items = []
        let ok = true
        const n = (s.items ?? []).length
        const big = n >= 6
        const used = new Set<string>()
        const sizeOk = big ? n <= 9 && size !== 'small' : n >= 2 && n <= 4 && size !== 'big'
        for (const it of s.items ?? []) {
          const row = exact.get(it.catalog_name) ?? loose.get(norm(it.catalog_name))
          if (!row) {
            ok = false
            break
          }
          const pack = Math.max(1, row.order_per ?? 1)
          const want = Math.max(1, Math.round(Number(it.qty) || pack))
          // Часть упаковки - только в большом сете; закупить всё равно придётся целую.
          const qty = big && want < pack ? want : Math.ceil(want / pack) * pack
          const buyQty = Math.ceil(qty / pack) * pack
          if (row.src === 'praha' && buyQty > (row.stock ?? 0)) {
            ok = false
            break
          }
          if (used.has(row.name)) {
            ok = false
            break
          }
          used.add(row.name)
          items.push({
            catalog_name: row.name,
            common_ru: it.common_ru,
            label_cs: it.label_cs,
            role: it.role,
            qty,
            pack,
            color: row.color,
            length_cm: row.length_cm,
            origin: row.origin,
            src: row.src ?? 'nl',
            stock: row.stock ?? null,
            photo: row.photo ?? null,
            price: row.price_bunch,
            cost: Math.round((row.price_bunch ?? 0) * DPH * qty),
            buy_qty: buyQty,
            buy_cost: Math.round((row.price_bunch ?? 0) * DPH * buyQty),
          })
        }
        if (!ok || !sizeOk) {
          dropped++
          continue
        }
        inserts.push({
          pricelist_id: pl ? pricelistId : null,
          name: s.name,
          description_cs: s.description_cs,
          idea_ru: s.idea_ru,
          items,
          stems: items.reduce((a, i) => a + i.qty, 0),
          cost: items.reduce((a, i) => a + i.cost, 0),
          hint: hint || null,
        })
      }
      if (inserts.length) {
        const { error } = await supabase.from('forge_candidates').insert(inserts)
        if (error) return json({ ok: false, error: error.message }, 500)
      }
      return json({ ok: true, created: inserts.length, dropped })
    }

    if (body?.action === 'vase_prompt') {
      const { data: c } = await supabase.from('forge_candidates').select('*').eq('id', String(body?.candidate_id ?? '')).maybeSingle()
      if (!c) return json({ ok: false, error: 'candidate_not_found' }, 404)
      const items = (c.items ?? []) as { catalog_name: string; common_ru: string; role: string; qty: number; pack: number; color: string | null; length_cm: number | null }[]
      // Реальные высоты: ваза ~45 % самого длинного стебля (так её и выбирают),
      // стебель уходит в вазу на ~85 % её высоты, остальное торчит над горлом.
      const lenOf = (it: { length_cm: number | null }) => it.length_cm || 60
      const vaseH = Math.min(40, Math.max(22, Math.round(Math.max(...items.map(lenOf)) * 0.45)))
      const lines = items.map((it) => {
        const above = Math.max(5, Math.round(lenOf(it) - vaseH * 0.85))
        return `- ${it.catalog_name} | ${it.common_ru} | colour: ${it.color ?? 'by variety'} | stem ${it.length_cm ? `${it.length_cm} cm` : '~60 cm (estimate)'} | ${it.qty} stems/pcs | role: ${it.role} | top reaches ~${above} cm above the rim = ${(above / vaseH).toFixed(1)} x vase height`
      })
      const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-5',
        max_tokens: 8000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low' },
        system: VASE_SYSTEM,
        messages: [
          {
            role: 'user',
            content: [
              `Set: ${c.name}`,
              `Concept (Russian): ${c.idea_ru ?? '-'}`,
              `Description (Czech): ${c.description_cs ?? '-'}`,
              `Vase height: ${vaseH} cm.`,
              'Flowers (Van Vliet catalogue name | Russian name | colour | stem length | quantity | role):',
              ...lines,
            ].join('\n'),
          },
        ],
      } as never)
      const msg = (await stream.finalMessage()) as unknown as { content: { type: string; text?: string }[] }
      const prompt = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim()
      if (!prompt) return json({ ok: false, error: 'empty_prompt' }, 502)
      // Колонка vase_prompt может быть ещё не добавлена - промт всё равно отдаём.
      await supabase.from('forge_candidates').update({ vase_prompt: prompt }).eq('id', c.id)
      return json({ ok: true, prompt })
    }

    return json({ ok: false, error: 'bad_action' }, 400)
  } catch (e) {
    return json({ ok: false, error: String(e) }, 500)
  }
})
