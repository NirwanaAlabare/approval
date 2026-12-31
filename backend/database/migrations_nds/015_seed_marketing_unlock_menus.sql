INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Marketing' AS group_name, 'costing-unlock' AS code, 'Costing Unlock' AS name, 3 AS sort_order
  UNION ALL SELECT 'Marketing', 'bom-unlock', 'BOM Unlock', 4
) m
JOIN approval_menu_groups g ON g.name = m.group_name
