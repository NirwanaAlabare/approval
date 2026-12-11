package config

import (
	"approval-app/backend/utils"
	"fmt"
	"os"

	"gorm.io/driver/mysql"
	"gorm.io/gorm"
)

func ConnectDatabase() *gorm.DB {
	environment := utils.Getenv("ENVIRONMENT", "development")

	if environment == "production" {
		username := os.Getenv("DATABASE_USERNAME")
		password := os.Getenv("DATABASE_PASSWORD")
		host := os.Getenv("DATABASE_HOST")
		port := os.Getenv("DATABASE_PORT")
		database := os.Getenv("DATABASE_NAME")
		// production
		dsn := "host=" + host + " user=" + username + " password=" + password + " dbname=" + database + " port=" + port + " sslmode=require"
		db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{})
		if err != nil {
			panic(err.Error())
		}

		return db
	} else {
		// development
		username := utils.Getenv("DATABASE_USERNAME", "root")
		password := utils.Getenv("DATABASE_PASSWORD", "")
		host := "tcp(" + utils.Getenv("DATABASE_HOST", "127.0.0.1") + ":" + utils.Getenv("DATABASE_PORT", "3306") + ")"
		database := utils.Getenv("DATABASE_NAME", "laravel_nds")

		dsn := fmt.Sprintf("%v:%v@%v/%v?charset=utf8mb4&parseTime=True&loc=Local", username, password, host, database)
		db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{})

		if err != nil {
			panic(err.Error())
		}

		return db
	}
}
