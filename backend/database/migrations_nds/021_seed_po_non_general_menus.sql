INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Purchasing' AS group_name, 'po-non-general-approval-manager' AS code, 'PO Non General Approval - Manager' AS name, 6 AS sort_order
  UNION ALL SELECT 'Purchasing', 'po-non-general-approval-director', 'PO Non General Approval - Director', 7
) m
JOIN approval_menu_groups g ON g.name = m.group_name
