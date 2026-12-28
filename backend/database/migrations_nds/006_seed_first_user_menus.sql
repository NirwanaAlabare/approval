INSERT IGNORE INTO approval_user_menus (user_id, menu_id)
SELECT u.id, m.id
FROM users u
CROSS JOIN approval_menus m
WHERE u.username = 'nirwana_it'
