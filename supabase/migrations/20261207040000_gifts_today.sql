-- Postcards, sweets and toys (Dárky: prani, sladkosti, hracky) are delivered TODAY (owner, 2026-12-07):
-- they join the 'available' list of get_catalog_page_data, so the catalog, the product popup and the cart say "Doručíme dnes".
-- Only that UNION is new, the rest is the live function unchanged.
CREATE OR REPLACE FUNCTION public.get_catalog_page_data()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH res AS (
    SELECT product_sticker_id, reserved FROM get_reserved_stock()
  )
  SELECT json_build_object(
    'tags', (
      SELECT coalesce(json_agg(json_build_object(
        'product_name', product_name,
        'category', category,
        'flower_type', flower_type,
        'color', color,
        'height', height,
        'fragrant', fragrant,
        'image_url', image_url,
        'price', price,
        'tilda_uid', tilda_uid,
        'tilda_url', tilda_url
      )), '[]'::json)
      FROM product_stickers WHERE archived = false
    ),
    'unsourceable', (
      SELECT coalesce(json_agg(ps.product_name), '[]'::json)
      FROM product_stickers ps
      LEFT JOIN res r ON r.product_sticker_id = ps.id
      WHERE ps.archived = false AND (
        ps.manually_hidden = true OR (ps.arrival_pending AND ps.arrival_qty IS NOT NULL AND COALESCE(r.reserved, 0) >= ps.arrival_qty)
        OR (
          ps.category = 'ohapka'
          AND ps.special_order = false
          AND COALESCE(ps.quantity, 0) + public.incoming_stock(ps.id, ps.product_name) - COALESCE(r.reserved, 0) <= 0
          AND COALESCE(ps.vanvliet_in_stock, false) = false
        )
        OR (
          ps.category = 'stabilizovane'
          AND ps.special_order = false
          AND COALESCE(ps.quantity, 0) - COALESCE(r.reserved, 0) <= 0
        )
      )
    ),
    'available', (
      SELECT coalesce(json_agg(n), '[]'::json) FROM (
        SELECT ps.product_name AS n
        FROM product_stickers ps
        LEFT JOIN res r ON r.product_sticker_id = ps.id
        WHERE ps.category IN ('ohapka', 'stabilizovane')
          AND ps.archived = false
          AND ps.force_tomorrow = false
          AND COALESCE(ps.quantity, 0) - COALESCE(r.reserved, 0) > 0
        UNION ALL
        SELECT ps.product_name
        FROM product_stickers ps
        WHERE ps.category IN ('banky', 'buket', 'vanoce')
          AND ps.archived = false
          AND ps.force_tomorrow = false
          AND COALESCE(ps.quantity, 0) > 0
        UNION ALL
        -- owner 2026-12-07: postcards, sweets and toys are delivered the same day
        SELECT ps.product_name
        FROM product_stickers ps
        WHERE ps.category = 'darky'
          AND ps.gift_subcategory IN ('prani', 'sladkosti', 'hracky')
          AND ps.archived = false
          AND ps.force_tomorrow = false
        UNION ALL
        SELECT pa.product_name
        FROM product_availability pa
        WHERE NOT EXISTS (
            SELECT 1 FROM product_stickers ps
            WHERE ps.category IN ('ohapka', 'stabilizovane') AND ps.archived = false
              AND pa.product_name IN (
                ps.product_name,
                replace(replace(replace(replace(ps.product_name, '&aacute;', 'á'), '&yacute;', 'ý'), '&iacute;', 'í'), '&eacute;', 'é')
              )
          )
          AND NOT EXISTS (
            SELECT 1 FROM product_stickers ps
            WHERE ps.force_tomorrow = true AND ps.archived = false
              AND pa.product_name IN (
                ps.product_name,
                replace(replace(replace(replace(ps.product_name, '&aacute;', 'á'), '&yacute;', 'ý'), '&iacute;', 'í'), '&eacute;', 'é')
              )
          )
          AND NOT EXISTS (
            SELECT 1 FROM product_stickers ps
            WHERE ps.category IN ('banky', 'buket', 'vanoce') AND ps.quantity IS NOT NULL AND ps.archived = false
              AND pa.product_name IN (
                ps.product_name,
                replace(replace(replace(replace(ps.product_name, '&aacute;', 'á'), '&yacute;', 'ý'), '&iacute;', 'í'), '&eacute;', 'é')
              )
          )
      ) x
    ),
    'special', (
      SELECT coalesce(json_agg(product_name), '[]'::json)
      FROM product_stickers WHERE special_order = true AND force_tomorrow = false AND archived = false
        AND NOT (category = 'ohapka' AND vanvliet_in_stock IS TRUE AND NOT COALESCE(arrival_pending, false))
    ),
    'badges', (
      SELECT coalesce(json_agg(json_build_object(
        'product_name', ps.product_name,
        'badge_text', ps.badge_text,
        'badge_color', ps.badge_color,
        'quantity', CASE
          WHEN ps.category IN ('ohapka', 'stabilizovane') AND ps.quantity IS NOT NULL
          THEN greatest(ps.quantity - COALESCE(r.reserved, 0), 0)
          ELSE ps.quantity
        END
      )), '[]'::json)
      FROM product_stickers ps
      LEFT JOIN res r ON r.product_sticker_id = ps.id
      WHERE ps.archived = false
        AND ((ps.badge_text IS NOT NULL AND ps.badge_text <> '') OR ps.quantity IS NOT NULL)
    ),
    'closed_weekdays', (
      SELECT coalesce(json_agg(weekday), '[]'::json) FROM shop_weekly_closed_days
    ),
    'closed_dates', (
      SELECT coalesce(json_agg(closed_date), '[]'::json) FROM shop_closed_dates
    )
  );
$function$;
