-- Sweets (Dárky -> Sladké): manager records and popup cards. Safe to run again.
with v(name, img, uid, price, descr) as (values
  ($j$Raffaello 80 g$j$, $j$https://static.tildacdn.com/tila6338-6438-4031-b264-663064316335/raffaello80.jpg$j$, $j$287641135774$j$, 79, $j$Kokosovo-mandlové pralinky ve štíhlé bílé krabičce, 8 ks. Sladká tečka ke kytici.$j$),
  ($j$Raffaello 150 g$j$, $j$https://static.tildacdn.com/tila6465-3133-4431-b531-663638666132/raffaello150.jpg$j$, $j$332611412444$j$, 119, $j$Klasické Raffaello ve velké krabici, 15 ks. Křupavá oplatka, krém, mandle a kokos.$j$),
  ($j$Ferrero Rocher 100 g$j$, $j$https://static.tildacdn.com/tila3537-3839-4961-a136-353337613062/rocher100.jpg$j$, $j$332279456484$j$, 120, $j$Zlaté pralinky s celým lískovým oříškem, 8 ks. Slavnostní i bez mašle.$j$),
  ($j$Kinder Joy$j$, $j$https://static.tildacdn.com/tila3865-3162-4139-b935-666238666263/kinderjoy.jpg$j$, $j$356977819144$j$, 39, $j$Čokoládové vajíčko s krémem a malou hračkou. Motiv se může lišit.$j$),
  ($j$merci Winter Chocolate 250 g$j$, $j$https://static.tildacdn.com/tila6132-6332-4062-a662-326435353063/merciwinter.jpg$j$, $j$116652333184$j$, 179, $j$Zimní limitovaná edice merci: jablko se skořicí, mandle, pomeranč a pralinkový krém. 250 g.$j$)
), ins as (
  insert into public.product_stickers (product_name, image_url, category, gift_subcategory, tilda_uid, price, added_to_tilda)
  select v.name, v.img, 'darky', 'sladkosti', v.uid, v.price, true from v
   where not exists (select 1 from public.product_stickers s where s.product_name = v.name)
  returning id, product_name
)
insert into public.product_cards (product_id, status, description, source, updated_at)
select i.id, 'ready', v.descr, 'owner', now() from ins i join v on v.name = i.product_name
on conflict (product_id) do nothing;
