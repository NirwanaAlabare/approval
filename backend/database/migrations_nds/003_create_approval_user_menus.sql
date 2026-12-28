CREATE TABLE IF NOT EXISTS approval_user_menus (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  menu_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_approval_user_menus (user_id, menu_id),
  KEY idx_approval_user_menus_menu (menu_id),
  CONSTRAINT fk_approval_user_menus_menu FOREIGN KEY (menu_id) REFERENCES approval_menus (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
