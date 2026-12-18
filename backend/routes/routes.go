package routes

import (
	"github.com/gin-gonic/gin"

	"approval-app/backend/config"
	"approval-app/backend/controllers"
	"approval-app/backend/middlewares"

	swaggerFiles "github.com/swaggo/files"     // swagger embed files
	ginSwagger "github.com/swaggo/gin-swagger" // gin-swagger middleware
)

func SetupRouter(dbs config.Connections) *gin.Engine {
	r := gin.Default()

	// Set both databases in Gin context
	r.Use(func(c *gin.Context) {
		c.Set("db", dbs.Primary) // Keeps existing controllers working
		c.Set("db_nds", dbs.NDS) // Auth (users, roles) lives here
		c.Next()
	})

	// Auth uses NDS accounts. Users are created in NDS, so there is no /register.
	r.POST("/login", controllers.Login)

	auth := r.Group("/")
	auth.Use(middlewares.JwtAuthMiddleware())
	auth.GET("/me", controllers.CurrentUser)
	auth.PATCH("/change-password", controllers.ChangePassword)

	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))

	return r
}
