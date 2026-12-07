-- 7 new one-size bouquets (Tilda part Kytice) + Kovka 1 back with a new photo. Safe to run again.
-- Prices are not set yet: the owner enters them in Tilda (price 0, not buyable until then).
insert into public.product_stickers (product_name, image_url, category, tilda_uid, tilda_url, quantity, added_to_tilda)
select v.name, v.img, 'buket', v.uid, 'https://vezminarin.cz/tproduct/' || v.uid, 0, true
from (values
  ($j$Emma Woodhouse$j$,     $j$https://static.tildacdn.com/tila6434-3432-4238-a532-366636653637/kytice-emma.webp$j$,      '503972712614'),
  ($j$Scarlett O’Hara$j$,    $j$https://static.tildacdn.com/tila6563-3166-4537-b963-393538353130/kytice-scarlett.webp$j$,  '287033433074'),
  ($j$Pollyanna$j$,          $j$https://static.tildacdn.com/tila3032-3033-4565-b162-376639626361/kytice-pollyanna.webp$j$, '628307720814'),
  ($j$Juliet Capulet$j$,     $j$https://static.tildacdn.com/tila3331-3634-4239-a562-323961326633/kytice-juliet.webp$j$,    '915582521484'),
  ($j$Catherine Earnshaw$j$, $j$https://static.tildacdn.com/tila3231-3937-4664-b664-343330336261/kytice-catherine.webp$j$, '275038651144'),
  ($j$Wendy Darling$j$,      $j$https://static.tildacdn.com/tila6138-3835-4461-b833-386533613164/kytice-wendy.webp$j$,     '755843448924'),
  ($j$Dorothy Gale$j$,       $j$https://static.tildacdn.com/tila3530-3964-4163-b264-653566363733/kytice-dorothy.webp$j$,   '562702781814')
) as v(name, img, uid)
where not exists (select 1 from public.product_stickers s where s.tilda_uid = v.uid or s.product_name = v.name);

-- Kovka 1: new composition (can with water), visible again next to Kovka 2
update public.product_stickers
   set image_url = 'https://static.tildacdn.com/tila3332-3664-4639-b232-383130396431/kovka-1-2026-12.webp',
       archived = false, manually_hidden = false, quantity = greatest(quantity, 1)
 where product_name = 'Kovka 1' and category = 'banky';
