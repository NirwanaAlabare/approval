INSERT IGNORE INTO approval_user_menus (user_id, menu_id)
SELECT u.id, m.id
FROM users u
JOIN approval_menus m ON m.code IN ('payment-regular', 'payment-voucher-ap-first', 'payment-voucher-ap-second',
  'payment-voucher-expense', 'payment-list-first', 'incoming-bank', 'outgoing-bank', 'petty-cash-in', 'petty-cash-out')
WHERE u.username = 'nirwana_it'
