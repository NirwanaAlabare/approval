CREATE TABLE IF NOT EXISTS approval_histories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  approval_type VARCHAR(50) NOT NULL,
  document_number VARCHAR(100) NOT NULL,
  action VARCHAR(20) NOT NULL,
  reason TEXT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  username VARCHAR(100) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_approval_histories_document (approval_type, document_number),
  KEY idx_approval_histories_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
