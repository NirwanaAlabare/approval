UPDATE approval_menus
SET sort_order = CASE code WHEN 'payment-voucher-list' THEN 5 WHEN 'payment-list-second' THEN 7 END
WHERE code IN ('payment-voucher-list', 'payment-list-second')
