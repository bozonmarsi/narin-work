-- NARIN postcards (Dárky -> Přání): 22 designs at 20 Kč + the 0 Kč "Pohlednice zdarma" used from 900 Kč.
-- The bundle gives them kind 'postcard' by the name (accessory_kind), the warehouse shows the image by the name.
-- Safe to run again.
insert into public.product_stickers (product_name, image_url, category, gift_subcategory, tilda_uid, price, added_to_tilda)
select v.name, v.img, 'darky', 'prani', v.uid, 20, true
from (values
  ($j$Pohlednice Krása jsi ty$j$, $j$https://static.tildacdn.com/tila6533-3933-4330-b534-303137343835/pohlednice-01.jpg$j$, '831974466624'),
  ($j$Pohlednice Svět je s tebou barevnější$j$, $j$https://static.tildacdn.com/tila3237-3832-4465-b537-623833383163/pohlednice-02.jpg$j$, '228102075464'),
  ($j$Pohlednice Miluj. Tvoř. Sni.$j$, $j$https://static.tildacdn.com/tila3933-6465-4433-b133-643938643966/pohlednice-03.jpg$j$, '296915933294'),
  ($j$Pohlednice To nejlepší teprve přijde$j$, $j$https://static.tildacdn.com/tila6639-6331-4761-b438-656236316365/pohlednice-04.jpg$j$, '943893932194'),
  ($j$Pohlednice Úsměv ti sluší$j$, $j$https://static.tildacdn.com/tila6563-3462-4337-b763-663163343364/pohlednice-05.jpg$j$, '424102869514'),
  ($j$Pohlednice Ať se tvoje sny stanou skutečností$j$, $j$https://static.tildacdn.com/tila6333-6634-4136-a166-366133396437/pohlednice-06.jpg$j$, '539951385844'),
  ($j$Pohlednice Láska k sobě nepotřebuje důvod$j$, $j$https://static.tildacdn.com/tila3235-6430-4365-b630-376131666539/pohlednice-07.jpg$j$, '825590929184'),
  ($j$Pohlednice Jsi jedinečná$j$, $j$https://static.tildacdn.com/tila3564-3630-4166-a136-643237313438/pohlednice-08.jpg$j$, '920212564284'),
  ($j$Pohlednice Tvé sny se splní$j$, $j$https://static.tildacdn.com/tila3032-3564-4132-b036-646336623333/pohlednice-09.jpg$j$, '792444146804'),
  ($j$Pohlednice Letadlo vzlétá proti větru$j$, $j$https://static.tildacdn.com/tila3262-3564-4533-a432-396265626563/pohlednice-10.jpg$j$, '303938094574'),
  ($j$Pohlednice Všechno dobře dopadne$j$, $j$https://static.tildacdn.com/tila6232-6366-4337-a631-383834356537/pohlednice-11.jpg$j$, '218800230624'),
  ($j$Pohlednice Ty to zvládneš$j$, $j$https://static.tildacdn.com/tila6132-6530-4532-a364-363737653363/pohlednice-12.jpg$j$, '913909005794'),
  ($j$Pohlednice Přeju ti všechno, co je fajn$j$, $j$https://static.tildacdn.com/tila6136-3835-4662-b239-313932666263/pohlednice-13.jpg$j$, '108483251834'),
  ($j$Pohlednice Všechno nejlepší$j$, $j$https://static.tildacdn.com/tila6331-6164-4336-a634-393466653036/pohlednice-14.jpg$j$, '315147864604'),
  ($j$Pohlednice To je pro tebe$j$, $j$https://static.tildacdn.com/tila3834-6335-4432-a365-623562313739/pohlednice-15.jpg$j$, '747728979144'),
  ($j$Pohlednice Jaké štěstí, že tě mám$j$, $j$https://static.tildacdn.com/tila6130-3535-4563-b764-656463616437/pohlednice-16.jpg$j$, '739261530534'),
  ($j$Pohlednice Láska$j$, $j$https://static.tildacdn.com/tila3661-3165-4039-b332-386563356662/pohlednice-17.jpg$j$, '876270597394'),
  ($j$Pohlednice S tebou jsem doma$j$, $j$https://static.tildacdn.com/tila6636-3966-4432-b539-666635646430/pohlednice-18.jpg$j$, '613178721264'),
  ($j$Pohlednice Zlato, poslouchej svoje srdce$j$, $j$https://static.tildacdn.com/tila6130-3362-4030-b230-623039323234/pohlednice-19.jpg$j$, '914806272174'),
  ($j$Pohlednice S tebou mi v duši svítí slunce$j$, $j$https://static.tildacdn.com/tila3465-3162-4766-b863-393332643065/pohlednice-20.jpg$j$, '416292319164'),
  ($j$Pohlednice Miluju tě moc$j$, $j$https://static.tildacdn.com/tila3436-6638-4830-b439-373561383763/pohlednice-21.jpg$j$, '224366372614'),
  ($j$Pohlednice Zař tak, jak to umíš jen ty$j$, $j$https://static.tildacdn.com/tila6131-6130-4536-b234-646234643635/pohlednice-22.jpg$j$, '991930551074')
) as v(name, img, uid)
where not exists (select 1 from public.product_stickers s where s.tilda_uid = v.uid or s.product_name = v.name);

-- the free one: hidden from every rail; only the cart swaps it in (the warehouse takes the image of the paid design)
insert into public.product_stickers (product_name, image_url, category, gift_subcategory, tilda_uid, price, added_to_tilda, manually_hidden)
select 'Pohlednice zdarma', 'https://static.tildacdn.com/tila6533-3933-4330-b534-303137343835/pohlednice-01.jpg', 'darky', 'prani', '856055323644', 0, true, true
where not exists (select 1 from public.product_stickers where tilda_uid = '856055323644');

-- old designs and the generic placeholder are gone (switched off in Tilda)
update public.product_stickers set archived = true, manually_hidden = true
 where product_name in ('Pohlednice Modrá', 'Pohlednice Růžová', 'Pohlednice') and category = 'darky';
