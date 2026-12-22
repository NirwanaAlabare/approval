package models

import (
	"errors"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

// User maps the `users` table in the NDS (Laravel) database.
// Accounts are managed by NDS; this app only reads them for authentication.
type User struct {
	ID         uint           `json:"id" gorm:"primaryKey"`
	Name       string         `json:"name"`
	Username   string         `json:"username"`
	Email      string         `json:"email"`
	Department *string        `json:"department"`
	Password   string         `json:"-"`
	Type       *string        `json:"type"` // NDS access level: admin, superadmin, hr, dc, ...
	RoleID     *uint          `json:"role_id"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  gorm.DeletedAt `json:"-" gorm:"index"` // Laravel SoftDeletes: deleted users cannot log in
	Roles      []Role         `json:"roles,omitempty" gorm:"many2many:user_role;"`
}

// IsAdmin mirrors the NDS IsAdmin middleware (type admin or superadmin).
func (u User) IsAdmin() bool {
	return u.Type != nil && (*u.Type == "admin" || *u.Type == "superadmin")
}

// VerifyPassword checks a plain password against a Laravel bcrypt hash ($2y$ is accepted).
func VerifyPassword(password, hashedPassword string) error {
	return bcrypt.CompareHashAndPassword([]byte(hashedPassword), []byte(password))
}

// LoginCheck returns the user when username and password are correct.
func LoginCheck(username, password string, db *gorm.DB) (User, error) {
	var u User

	if err := db.Where("username = ?", strings.TrimSpace(username)).Take(&u).Error; err != nil {
		return u, err
	}

	if err := VerifyPassword(password, u.Password); err != nil {
		return u, err
	}

	return u, nil
}

func GetUserByID(db *gorm.DB, uid uint) (User, error) {
	var u User
	if err := db.Preload("Roles").First(&u, uid).Error; err != nil {
		return u, errors.New("user not found")
	}
	return u, nil
}
