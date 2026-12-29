INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Purchasing' AS group_name, 'ftr-cbd-approval' AS code, 'FTR CBD Approval' AS name, 1 AS sort_order
  UNION ALL SELECT 'Purchasing', 'ftr-dp-approval', 'FTR DP Approval', 2
) m
JOIN approval_menu_groups g ON g.name = m.group_name
