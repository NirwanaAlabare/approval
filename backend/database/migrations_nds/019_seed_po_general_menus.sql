INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Purchasing' AS group_name, 'po-general-approval-manager' AS code, 'PO General Approval - Manager' AS name, 4 AS sort_order
  UNION ALL SELECT 'Purchasing', 'po-general-approval-director', 'PO General Approval - Director', 5
) m
JOIN approval_menu_groups g ON g.name = m.group_name
