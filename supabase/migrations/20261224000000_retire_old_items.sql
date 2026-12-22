-- TOÑOPOLY · retiro de objetos viejos de la tienda
-- Se retiran los colores de ficha de pago (el color del jugador se elige gratis en la sala y la ficha jugable es la pieza 3D) y los emotes sueltos de pago
-- (los paquetes de emoticones con arte los reemplazan). A quien ya los había comprado se le DEVUELVEN las monedas que gastó y se limpia lo que tenía equipado.
-- Es idempotente: la segunda vez ya no quedan filas que devolver.

with retired(id, coins) as (values
  ('tc_gold', 500), ('tc_chrome', 500), ('tc_neon', 220),
  ('em_fire', 220), ('em_money', 220), ('em_crown', 500)
), gone as (
  delete from public.inventory i using retired r where i.item_id = r.id returning i.user_id, r.coins
), refund as (
  select user_id, sum(coins)::integer as coins from gone group by user_id
)
update public.profiles p set coins = p.coins + refund.coins from refund where p.id = refund.user_id;

-- Lo equipado que apuntaba a un objeto retirado vuelve al valor por defecto (la clave se quita y el cliente usa el predeterminado).
update public.profiles set equipped = equipped - 'tokenColor' where jsonb_exists(equipped, 'tokenColor');
update public.profiles set equipped = equipped - 'emote' where equipped ->> 'emote' in ('em_fire', 'em_money', 'em_crown');
