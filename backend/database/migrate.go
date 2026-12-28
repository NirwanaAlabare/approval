// Package database keeps the tables this app owns up to date:
//   - migrations/: the approval database (approval history, signatures), recorded in schema_migrations;
//   - migrations_nds/: the approval_ tables in the NDS database (menu access), recorded in
//     approval_migrations so they never mix with the NDS (Laravel) migrations table.
//
// Each file is one SQL statement, applied once in file name order and then recorded. To change the tables, add a
// new file with the next number, for example 003_add_column_x.sql. Never edit a file that has already been applied
// somewhere: it will not run again.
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
var approvalMigrationFiles embed.FS

//go:embed migrations_nds/*.sql
var ndsMigrationFiles embed.FS

// Migrate applies the migrations of the approval database that have not been applied to db yet.
func Migrate(db *gorm.DB) error {
	return migrate(db, approvalMigrationFiles, "migrations", "schema_migrations")
}

// MigrateNDS applies the migrations of this app's approval_ tables in the NDS database.
func MigrateNDS(db *gorm.DB) error {
	return migrate(db, ndsMigrationFiles, "migrations_nds", "approval_migrations")
}

func migrate(db *gorm.DB, files fs.FS, folder, recordTable string) error {
	if err := db.Exec(`
		CREATE TABLE IF NOT EXISTS ` + recordTable + ` (
			version VARCHAR(255) NOT NULL,
			applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (version)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).Error; err != nil {
		return fmt.Errorf("creating %s: %w", recordTable, err)
	}

	var appliedVersions []string
	if err := db.Raw(`SELECT version FROM ` + recordTable).Scan(&appliedVersions).Error; err != nil {
		return fmt.Errorf("reading %s: %w", recordTable, err)
	}
	isApplied := map[string]bool{}
	for _, version := range appliedVersions {
		isApplied[version] = true
	}

	// ReadDir returns the files sorted by name, so 001_... runs before 002_...
	entries, err := fs.ReadDir(files, folder)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		version := strings.TrimSuffix(entry.Name(), ".sql")
		if isApplied[version] {
			continue
		}
		statement, err := fs.ReadFile(files, folder+"/"+entry.Name())
		if err != nil {
			return err
		}
		if err := db.Exec(string(statement)).Error; err != nil {
			return fmt.Errorf("applying migration %s/%s: %w", folder, version, err)
		}
		if err := db.Exec(`INSERT INTO `+recordTable+` (version) VALUES (?)`, version).Error; err != nil {
			return fmt.Errorf("recording migration %s/%s: %w", folder, version, err)
		}
		log.Printf("applied database migration %s/%s", folder, version)
	}
	return nil
}
