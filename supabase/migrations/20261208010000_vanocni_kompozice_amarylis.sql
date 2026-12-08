-- Vanocni kompozice s amarylisem: kategorie Vanoce, 810 Kc (cena majitele), 1 ks hotovy (jako na fotce).
-- Bez tohoto radku ji katalog nezobrazi; quantity > 0 = web pise Dorucime dnes.
insert into product_stickers (product_name, image_url, tilda_uid, tilda_url, category, price, quantity, order_unit_size, added_to_tilda, manually_hidden, special_order)
select 'Vánoční kompozice s amarylisem', 'https://static.tildacdn.com/tila6631-3638-4039-b761-366664623065/vanocni-kompozice-am.webp', '425909610984',
       'https://vezminarin.cz/tproduct/425909610984', 'vanoce', 810, 1, 1, true, false, false
where not exists (select 1 from product_stickers where tilda_uid = '425909610984');

-- Karta pro okno zbozi: vlastni popis a pece (jinak by se natahly rady k rezanym kvetinam).
insert into product_cards (product_id, status, images, description, highlights, care_steps)
select ps.id, 'ready',
       '["https://static.tildacdn.com/tila6631-3638-4039-b761-366664623065/vanocni-kompozice-am.webp"]'::jsonb,
       'Něžná vánoční kompozice ve skleněné misce: amarylis ve vosku, světle růžové a bílé chryzantémy, túje, eukalyptus, zlaté koule a mech.',
       '[{"title": "Hotová ozdoba", "text": "na stůl i jako dárek, bez vázy"},
         {"title": "Amarylis vykvete", "text": "cibule ve vosku postupně vyraší"},
         {"title": "Na světlo", "text": "stranou od topení vydrží déle"}]'::jsonb,
       '["Postavte ji na světlé místo, ale ne na přímé slunce", "Amarylis ve vosku nezalévejte", "Chryzantémy a zeleň jednou za pár dní lehce orosíte vodou", "Držte ji stranou od topení"]'::jsonb
from product_stickers ps
where ps.tilda_uid = '425909610984'
on conflict (product_id) do nothing;
