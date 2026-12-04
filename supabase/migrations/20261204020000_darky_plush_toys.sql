-- Plush toys (Dárky -> Plyšáci): manager records and popup cards. Safe to run again.
with v(name, img, uid, price, descr) as (values
  ($j$Zamračený králík 25 cm$j$, $j$https://static.tildacdn.com/tila6337-6565-4432-b538-623565326466/zamraceny.jpg$j$, $j$886194042184$j$, 430, $j$Hnědý plyšový králík s dlouhýma ušima a výrazem „dneska ne“. Měkký a huňatý, vtipný dárek ke kytici. Výška vsedě 25 cm.$j$),
  ($j$Pejsek s šátkem 25 cm$j$, $j$https://static.tildacdn.com/tila6239-3638-4665-b763-323835316231/pejsek.jpg$j$, $j$250343102684$j$, 420, $j$Bílý huňatý pejsek s černým čumáčkem, růžovými tvářičkami a kostkovaným šátkem. Výška 25 cm.$j$),
  ($j$Bílý králíček 22 cm$j$, $j$https://static.tildacdn.com/tila3235-3965-4130-a637-353366613438/kralicek.jpg$j$, $j$216756163454$j$, 440, $j$Jemný bílý králíček s dlouhýma růžovýma ušima a medailonkem na krku. Něžný dárek pro maminku i miminko. Výška 22 cm.$j$),
  ($j$Ovečka 25 cm$j$, $j$https://static.tildacdn.com/tila3963-3133-4363-b535-386564636534/ovecka.jpg$j$, $j$406953394294$j$, 510, $j$Kudrnatá bílá ovečka s velkýma lesklýma očima. Na dotek jako obláček. Výška 25 cm.$j$),
  ($j$Modrý mazlík se srdcem 34 cm$j$, $j$https://static.tildacdn.com/tila3834-3634-4466-b564-623363616365/stitch.jpg$j$, $j$551340549544$j$, 880, $j$Modrý plyšový mazlík s velkýma ušima, který drží červené srdce. Jasná volba, když chcete říct „mám tě rád“. Výška 34 cm.$j$),
  ($j$Kachnička$j$, $j$https://static.tildacdn.com/tila3131-3931-4838-b161-653865656634/kachna.jpg$j$, $j$403506004994$j$, 400, $j$Světle žlutá plyšová kachnička s dlouhým krkem a oranžovým zobáčkem. Jemná, měkká a veselá.$j$)
), ins as (
  insert into public.product_stickers (product_name, image_url, category, gift_subcategory, tilda_uid, price, added_to_tilda)
  select v.name, v.img, 'darky', 'hracky', v.uid, v.price, true from v
   where not exists (select 1 from public.product_stickers s where s.product_name = v.name)
  returning id, product_name
)
insert into public.product_cards (product_id, status, description, source, updated_at)
select i.id, 'ready', v.descr, 'owner', now() from ins i join v on v.name = i.product_name
on conflict (product_id) do nothing;
