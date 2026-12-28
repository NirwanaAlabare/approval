INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Finance' AS group_name, 'payment-voucher-list' AS code, 'Payment Voucher List' AS name, 1 AS sort_order
  UNION ALL SELECT 'Finance', 'payment-list-second', 'Payment List (Second Approval)', 2
  UNION ALL SELECT 'Settings', 'user-role', 'User Role', 1
) m
JOIN approval_menu_groups g ON g.name = m.group_name
