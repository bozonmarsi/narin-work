-- Owner 2026-12-07: each bouquet is 1 in stock (Tilda quantity set to 1 too). Scarlett O'Hara stays off (no price yet).
update public.product_stickers set quantity = 1
 where category = 'buket'
   and tilda_uid in ('503972712614','628307720814','915582521484','275038651144','755843448924','562702781814');
