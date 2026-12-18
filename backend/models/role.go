package models

import (
	"time"
)

// Role maps the `roles` table in the NDS database.
// Users are linked to roles through the `user_role` pivot table.
type Role struct {
	ID        uint      `json:"id" gorm:"primaryKey"`
	Name      string    `json:"name" gorm:"column:nama_role"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
