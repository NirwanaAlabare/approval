package config

import (
	"approval-app/backend/utils"
	"fmt"
	"log"
	"os"
	"time"

	mysqldriver "github.com/go-sql-driver/mysql"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type Connections struct {
	Primary   *gorm.DB
	NDS       *gorm.DB
	SignalBit *gorm.DB
	// Marketing is the database of the NDS Marketing module (costings, bom, process_logs), named nds. The NDS
	// Purchasing General Request tables are in it too.
	Marketing *gorm.DB
	// HRIS has the departments and sub departments (department_all) that General Requests point to.
	HRIS *gorm.DB
}

func ConnectDatabases() Connections {
	env := utils.Getenv("ENVIRONMENT", "development")

	// Env keys: DATABASE_HOST, ... for primary; DATABASE_HOST_NDS, ... for NDS;
	// DATABASE_HOST_SIGNALBIT, ... for SignalBit; DATABASE_HOST_MARKETING, ... for Marketing; DATABASE_HOST_HRIS, ...
	// for HRIS
	primary := openMySQLConnection(env, "", "root", "", "127.0.0.1", "3306", "approval")
	nds := openMySQLConnection(env, "_NDS", "root", "", "127.0.0.1", "3306", "laravel_nds")
	signalBit := openMySQLConnection(env, "_SIGNALBIT", "root", "", "127.0.0.1", "3306", "signalbit_bk_sep26")
	marketing := openMySQLConnection(env, "_MARKETING", "root", "", "127.0.0.1", "3306", "nds")
	hris := openMySQLConnection(env, "_HRIS", "root", "", "127.0.0.1", "3306", "hris_nag")

	return Connections{
		Primary:   primary,
		NDS:       nds,
		SignalBit: signalBit,
		Marketing: marketing,
		HRIS:      hris,
	}
}

func (c Connections) Close() {
	for name, db := range map[string]*gorm.DB{
		"primary": c.Primary, "NDS": c.NDS, "SignalBit": c.SignalBit, "Marketing": c.Marketing, "HRIS": c.HRIS,
	} {
		if db == nil {
			continue
		}
		if sqlDB, err := db.DB(); err == nil {
			if err := sqlDB.Close(); err != nil {
				log.Printf("error closing %s database: %v", name, err)
			}
		}
	}
}

func openMySQLConnection(
	env, suffix, defaultUser, defaultPass, defaultHost, defaultPort, defaultName string,
) *gorm.DB {
	var username, password, host, port, database, tlsConfig string
	key := func(field string) string { return "DATABASE_" + field + suffix }
	name := "DATABASE" + suffix

	if env == "production" {
		username = mustEnv(key("USERNAME"))
		password = mustEnv(key("PASSWORD"))
		host = mustEnv(key("HOST"))
		port = mustEnv(key("PORT"))
		database = mustEnv(key("NAME"))
		tlsConfig = "true"
	} else {
		username = utils.Getenv(key("USERNAME"), defaultUser)
		password = utils.Getenv(key("PASSWORD"), defaultPass)
		host = utils.Getenv(key("HOST"), defaultHost)
		port = utils.Getenv(key("PORT"), defaultPort)
		database = utils.Getenv(key("NAME"), defaultName)
		tlsConfig = "preferred"
	}

	cfg := mysqldriver.NewConfig()
	cfg.User = username
	cfg.Passwd = password
	cfg.Net = "tcp"
	cfg.Addr = fmt.Sprintf("%s:%s", host, port)
	cfg.DBName = database
	cfg.ParseTime = true
	cfg.Loc = time.Local
	cfg.TLSConfig = tlsConfig
	cfg.Params = map[string]string{"charset": "utf8mb4"}

	logLevel := logger.Info
	if env == "production" {
		logLevel = logger.Warn
	}

	db, err := gorm.Open(mysql.Open(cfg.FormatDSN()), &gorm.Config{
		Logger: logger.Default.LogMode(logLevel),
	})
	if err != nil {
		log.Fatalf("failed to connect to %s MySQL database: %v", name, err)
	}

	sqlDB, err := db.DB()
	if err != nil {
		log.Fatalf("failed to get sql.DB for %s: %v", name, err)
	}

	sqlDB.SetMaxIdleConns(10)
	sqlDB.SetMaxOpenConns(50)
	sqlDB.SetConnMaxLifetime(time.Hour)
	sqlDB.SetConnMaxIdleTime(10 * time.Minute)

	if err := sqlDB.Ping(); err != nil {
		log.Fatalf("failed to ping %s MySQL database: %v", name, err)
	}

	return db
}

func mustEnv(key string) string {
	val := os.Getenv(key)
	if val == "" {
		log.Fatalf("missing required environment variable: %s", key)
	}
	return val
}
