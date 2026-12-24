// Package database keeps the tables of the approval database (the primary connection) up to date.
//
// Each file in migrations/ is one SQL statement, applied once in file name order and then recorded in the
// schema_migrations table. To change the tables, add a new file with the next number, for example
// 003_add_column_x.sql. Never edit a file that has already been applied somewhere: it will not run again.
package database

import (
	"embed"
	"fmt"
	"io/fs"
	"log"
	"strings"

	"gorm.io/gorm"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// Migrate applies the migrations that have not been applied to db yet.
func Migrate(db *gorm.DB) error {
	if err := db.Exec(`
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version VARCHAR(255) NOT NULL,
			applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (version)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).Error; err != nil {
		return fmt.Errorf("creating schema_migrations: %w", err)
	}

	var appliedVersions []string
	if err := db.Raw(`SELECT version FROM schema_migrations`).Scan(&appliedVersions).Error; err != nil {
		return fmt.Errorf("reading schema_migrations: %w", err)
	}
	isApplied := map[string]bool{}
	for _, version := range appliedVersions {
		isApplied[version] = true
	}

	// ReadDir returns the files sorted by name, so 001_... runs before 002_...
	files, err := fs.ReadDir(migrationFiles, "migrations")
	if err != nil {
		return err
	}
	for _, file := range files {
		version := strings.TrimSuffix(file.Name(), ".sql")
		if isApplied[version] {
			continue
		}
		statement, err := migrationFiles.ReadFile("migrations/" + file.Name())
		if err != nil {
			return err
		}
		if err := db.Exec(string(statement)).Error; err != nil {
			return fmt.Errorf("applying migration %s: %w", version, err)
		}
		if err := db.Exec(`INSERT INTO schema_migrations (version) VALUES (?)`, version).Error; err != nil {
			return fmt.Errorf("recording migration %s: %w", version, err)
		}
		log.Printf("applied database migration %s", version)
	}
	return nil
}
