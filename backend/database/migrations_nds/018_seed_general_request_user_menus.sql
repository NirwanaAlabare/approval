INSERT IGNORE INTO approval_user_menus (user_id, menu_id)
SELECT u.id, m.id
FROM users u
JOIN approval_menus m ON m.code = 'general-request-approval'
WHERE u.username = 'nirwana_it'
