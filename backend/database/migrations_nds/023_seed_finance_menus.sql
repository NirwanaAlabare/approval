INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, m.code, m.name, m.sort_order
FROM (
  SELECT 'Finance' AS group_name, 'payment-regular' AS code, 'Payment Regular' AS name, 1 AS sort_order
  UNION ALL SELECT 'Finance', 'payment-voucher-ap-first', 'Payment Voucher AP (First Approval)', 2
  UNION ALL SELECT 'Finance', 'payment-voucher-ap-second', 'Payment Voucher AP (Second Approval)', 3
  UNION ALL SELECT 'Finance', 'payment-voucher-expense', 'Payment Voucher Expense', 4
  UNION ALL SELECT 'Finance', 'payment-list-first', 'Payment List (First Approval)', 6
  UNION ALL SELECT 'Finance', 'incoming-bank', 'Incoming Bank', 8
  UNION ALL SELECT 'Finance', 'outgoing-bank', 'Outgoing Bank', 9
  UNION ALL SELECT 'Finance', 'petty-cash-in', 'Petty Cash In', 10
  UNION ALL SELECT 'Finance', 'petty-cash-out', 'Petty Cash Out', 11
) m
JOIN approval_menu_groups g ON g.name = m.group_name
