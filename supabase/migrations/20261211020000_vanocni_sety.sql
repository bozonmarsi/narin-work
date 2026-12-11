-- Vanocni sety Velky 899 a Maly 499 (Tilda produkty uz zapnute s cenou). Vaza neni soucasti setu, krabice ano.
insert into product_stickers (product_name, image_url, tilda_uid, tilda_url, category, price, quantity, order_unit_size, added_to_tilda, manually_hidden, special_order)
select v.name, v.img, v.uid, 'https://vezminarin.cz/tproduct/' || v.uid, 'vanoce', v.price, 5, 1, true, false, false
from (values
  ('Vánoční set Velký', 'https://static.tildacdn.com/tila3632-6166-4431-a262-353736363465/zimni-set-velky.webp', '264858879384', 899),
  ('Vánoční set Malý',  'https://static.tildacdn.com/tila6466-6533-4761-a539-656438336432/zimni-set-maly.webp',  '394575786024', 499)
) as v(name, img, uid, price)
where not exists (select 1 from product_stickers ps where ps.tilda_uid = v.uid);

insert into product_cards (product_id, status, images, description, highlights, care_steps)
select ps.id, 'ready', jsonb_build_array(ps.image_url), c.descr, c.hl::jsonb, c.care::jsonb
from (values
  ('264858879384',
   'Velký zimní set: 9–10 větví borovice vejmutovky (Pinus strobus), 2 větve ilexu s červenými bobulemi, 1 větev bavlny a saténové stuhy. Předáváme v dárkové krabici NARIN. Váza není součástí setu.',
   '[{"title": "Hotový dárek", "text": "v dárkové krabici NARIN"}, {"title": "Stačí váza", "text": "váza není součástí setu"}, {"title": "Vydrží svátky", "text": "borovice i ilex drží dlouho"}]',
   '["Větve seřízněte šikmo a dejte do vázy s vodou", "Vodu doplňujte, borovice hodně pije", "Postavte set stranou od topení"]'),
  ('394575786024',
   'Menší zimní set: 4–5 větví borovice vejmutovky (Pinus strobus), 1 větev ilexu s červenými bobulemi, 1 větev bavlny a saténové stuhy. Předáváme v dárkové krabici NARIN. Váza není součástí setu.',
   '[{"title": "Hotový dárek", "text": "v dárkové krabici NARIN"}, {"title": "Stačí váza", "text": "váza není součástí setu"}, {"title": "Vydrží svátky", "text": "borovice i ilex drží dlouho"}]',
   '["Větve seřízněte šikmo a dejte do vázy s vodou", "Vodu doplňujte, borovice hodně pije", "Postavte set stranou od topení"]')
) as c(uid, descr, hl, care)
join product_stickers ps on ps.tilda_uid = c.uid
on conflict (product_id) do nothing;
