-- Vanoce: Venec Konfety, Smrcek v latce, Stromek Konfety (Tilda produkty skryte, dokud majitel nenastavi cenu).
-- Cena zatim null: po zadani ceny v Tilde a zapnuti produktu ji synchronizace dopise sama. 1 ks hotovy jako na fotce.
insert into product_stickers (product_name, image_url, tilda_uid, tilda_url, category, price, quantity, order_unit_size, added_to_tilda, manually_hidden, special_order)
select v.name, v.img, v.uid, 'https://vezminarin.cz/tproduct/' || v.uid, 'vanoce', null, 1, 1, true, false, false
from (values
  ('Věnec Konfety',   'https://static.tildacdn.com/tila3532-6130-4436-b664-633933323537/venec-stuhy.webp',     '491815641984'),
  ('Smrček v látce',  'https://static.tildacdn.com/tila6163-3437-4265-b361-323066643662/smrcek-v-latce.webp',  '545606114984'),
  ('Stromek Konfety', 'https://static.tildacdn.com/tila6634-6334-4531-b363-373630626563/stromek-konfety.webp', '623500847224')
) as v(name, img, uid)
where not exists (select 1 from product_stickers ps where ps.tilda_uid = v.uid);

-- Karty pro okno zbozi (vlastni popis a pece misto rad k rezanym kvetinam).
insert into product_cards (product_id, status, images, description, highlights, care_steps)
select ps.id, 'ready', jsonb_build_array(ps.image_url), c.descr, c.hl::jsonb, c.care::jsonb
from (values
  ('491815641984',
   'Veselý věnec z čerstvé jedle s barevnými spirálkami, perleťovými koulemi, hvězdičkami a záplavou saténových stuh. Rozmístění ozdob se může mírně lišit od fotografie.',
   '[{"title": "Na dveře i na zeď", "text": "zavěšuje se na mašli"}, {"title": "Ručně skládaný", "text": "ozdoby se mohou mírně lišit od fotky"}, {"title": "Čerstvá jedle", "text": "voní a vydrží celé svátky"}]',
   '["Pověste ho v chladu, nejlépe na venkovní dveře", "Držte ho stranou od topení", "Jedli můžete občas lehce orosit vodou"]'),
  ('545606114984',
   'Malý živý smrček v květináči, zabalený do červené vánoční látky a převázaný modrou sametovou mašlí. Po svátcích ho můžete přesadit ven.',
   '[{"title": "Živý stromek", "text": "po svátcích ho přesadíte ven"}, {"title": "Hotový dárek", "text": "v látce se sametovou mašlí"}, {"title": "Na stůl i parapet", "text": "malý a skladný"}]',
   '["Zalévejte, když je zemina na povrchu suchá", "Postavte ho na světlo, stranou od topení", "Na jaře ho můžete zasadit ven"]'),
  ('623500847224',
   'Ozdobený stromeček ze živé jedle ve zlatém květináči: pastelové stuhy, papírové hvězdy, barevné spirálky a koule. Rozmístění ozdob se může mírně lišit od fotografie.',
   '[{"title": "Hned připravený", "text": "stačí ho postavit na stůl"}, {"title": "Ručně zdobený", "text": "ozdoby se mohou mírně lišit od fotky"}, {"title": "Radostné barvy", "text": "do kanceláře i dětského pokoje"}]',
   '["Postavte ho stranou od topení", "V chladu vydrží jedle déle", "Jehličí můžete občas lehce orosit vodou"]')
) as c(uid, descr, hl, care)
join product_stickers ps on ps.tilda_uid = c.uid
on conflict (product_id) do nothing;
