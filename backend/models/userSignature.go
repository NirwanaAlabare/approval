package models

import "gorm.io/gorm"

// UserSignature is one digital signature drawn by a user (table user_signatures in the approval database).
// Drawing a new one adds a row, so the newest row is the user's current signature and older ones stay
// for documents signed before.
type UserSignature struct {
	ID        uint64 `gorm:"primaryKey"`
	UserID    uint64
	Username  string
	Image     []byte // PNG
	CreatedAt string `gorm:"column:created_at"` // "YYYY-MM-DD HH:MM:SS", Asia/Jakarta
}

func (UserSignature) TableName() string { return "user_signatures" }

// CurrentSignature returns the user's newest signature, or nil when the user has none.
func CurrentSignature(db *gorm.DB, userID uint64) (*UserSignature, error) {
	var signatures []UserSignature
	err := db.Raw(`
		SELECT id, user_id, username, image, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
		FROM user_signatures
		WHERE user_id = ?
		ORDER BY id DESC
		LIMIT 1`, userID).Scan(&signatures).Error
	if err != nil || len(signatures) == 0 {
		return nil, err
	}
	return &signatures[0], nil
}

// SaveSignature adds signature as the user's newest one.
func SaveSignature(db *gorm.DB, signature *UserSignature) error {
	return db.Create(signature).Error
}
