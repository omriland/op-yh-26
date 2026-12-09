-- Car types: "משא 2 סרנים מעל 15" comes right after "משא מעל 7.5 טון ועד 15 טון".
-- The deploy re-runs this file, so it keeps these 16 rows in this order.
-- Matches by name, so a renamed row is simply skipped; rows already in place are not touched.
update public.vehicle_kinds vk
set sort_order = v.sort_order
from (
  values
    ('פרטי ומסחרי עד 4 טון', 1),
    ('משא עד 7.5 טון ללא מערכת אוויר', 2),
    ('משא מעל 7.5 טון ועד 15 טון', 3),
    ('משא 2 סרנים מעל 15', 4),
    ('סמיטריילר או פולטריילר', 5),
    ('אוטובוס', 6),
    ('אופנוע', 7),
    ('הפוך', 8),
    ('אחר', 9),
    ('שרוף', 10),
    ('רכב על מעקה', 11),
    ('משא 3 סרנים ומעלה', 12),
    ('רכב אחר - גולפית, מכונה ניידת וכו''', 13),
    ('קראוון', 14),
    ('עגלת נגרר', 15),
    ('מיניבוס', 16)
) as v(name, sort_order)
where vk.name = v.name
  and vk.sort_order is distinct from v.sort_order;
