INSERT IGNORE INTO approval_user_menus (user_id, menu_id)
SELECT u.id, m.id
FROM users u
JOIN approval_menus m ON m.code IN ('po-non-general-approval-manager', 'po-non-general-approval-director')
WHERE u.username = 'nirwana_it'
