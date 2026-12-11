package routes

import (
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"approval-app/backend/controllers"
	"approval-app/backend/middlewares"

	swaggerFiles "github.com/swaggo/files"     // swagger embed files
	ginSwagger "github.com/swaggo/gin-swagger" // gin-swagger middleware
)

func SetupRouter(db *gorm.DB) *gin.Engine {
	r := gin.Default()

	// set db to gin context
	r.Use(func(c *gin.Context) {
		c.Set("db", db)
	})

	r.POST("/register", controllers.Register)
	r.POST("/login", controllers.Login)

	changePasswordMiddlewareRoute := r.Group("/change-password")
	changePasswordMiddlewareRoute.Use(middlewares.JwtAuthMiddleware())
	changePasswordMiddlewareRoute.PATCH("/", controllers.ChangePassword)

	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))

	return r
}
