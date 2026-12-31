INSERT IGNORE INTO approval_user_menus (user_id, menu_id)
SELECT u.id, m.id
FROM users u
JOIN approval_menus m ON m.code IN ('costing-unlock', 'bom-unlock')
WHERE u.username = 'nirwana_it'
