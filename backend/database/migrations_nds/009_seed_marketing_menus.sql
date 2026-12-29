INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Marketing' AS group_name, 'costing-approval' AS code, 'Costing Approval' AS name, 1 AS sort_order
  UNION ALL SELECT 'Marketing', 'bom-approval', 'BOM Approval', 2
) m
JOIN approval_menu_groups g ON g.name = m.group_name
