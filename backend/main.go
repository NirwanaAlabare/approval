package main

import (
	"approval-app/backend/config"
	"approval-app/backend/database"
	"approval-app/backend/docs"
	"approval-app/backend/routes"
	"approval-app/backend/utils"
	"log"

	"github.com/joho/godotenv"
)

// @contact.name API Support
// @contact.url http://www.swagger.io/support
// @contact.email support@swagger.io

// @license.name Apache 2.0
// @license.url http://www.apache.org/licenses/LICENSE-2.0.html

// @termsOfService http://swagger.io/terms/

// @securityDefinitions.apikey BearerToken
// @in header
// @name Authorization
// @description Type: Bearer <token> (a bare token without "Bearer " also works)

func main() {
	// Load .env in development
	environment := utils.Getenv("ENVIRONMENT", "development")
	if environment == "development" {
		if err := godotenv.Load(); err != nil {
			log.Fatal("Error loading .env file")
		}
	}

	// Programmatically set Swagger info
	docs.SwaggerInfo.Title = "Swagger Example API"
	docs.SwaggerInfo.Description = "Starter API."
	docs.SwaggerInfo.Version = "1.0"
	// Empty host = Swagger UI calls the same host the page was opened from
	// (localhost, 127.0.0.1 or LAN IP all work). Set SWAGGER_HOST only to force one.
	docs.SwaggerInfo.Host = utils.Getenv("SWAGGER_HOST", "")
	docs.SwaggerInfo.Schemes = []string{"http", "https"}

	// Connect all databases (primary, NDS, SignalBit)
	dbs := config.ConnectDatabases()
	defer dbs.Close()

	// Create or update the tables of the approval database (approval history, signatures).
	if err := database.Migrate(dbs.Primary); err != nil {
		log.Fatalf("Updating the approval database failed: %v", err)
	}
	// Create or update this app's approval_ tables in NDS (menu access).
	if err := database.MigrateNDS(dbs.NDS); err != nil {
		log.Fatalf("Updating the approval_ tables in NDS failed: %v", err)
	}

	// Router
	r := routes.SetupRouter(dbs)
	if err := r.Run(); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}
