INSERT IGNORE INTO approval_menus (group_id, code, name, sort_order)
SELECT g.id, 'general-request-approval', 'General Request Approval', 3
FROM approval_menu_groups g
WHERE g.name = 'Purchasing'
