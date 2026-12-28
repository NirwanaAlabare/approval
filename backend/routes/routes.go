package routes

import (
	"github.com/gin-gonic/gin"

	"approval-app/backend/config"
	"approval-app/backend/controllers"
	"approval-app/backend/middlewares"
	"approval-app/backend/models"

	swaggerFiles "github.com/swaggo/files"     // swagger embed files
	ginSwagger "github.com/swaggo/gin-swagger" // gin-swagger middleware
)

func SetupRouter(dbs config.Connections) *gin.Engine {
	r := gin.Default()

	// Set all databases in Gin context
	r.Use(func(c *gin.Context) {
		c.Set("db", dbs.Primary)             // Keeps existing controllers working
		c.Set("db_nds", dbs.NDS)             // Auth (users, roles) lives here
		c.Set("db_signalbit", dbs.SignalBit) // SignalBit data
		c.Next()
	})

	// Auth uses NDS accounts. Users are created in NDS, so there is no /register.
	r.POST("/login", controllers.Login)

	auth := r.Group("/")
	auth.Use(middlewares.JwtAuthMiddleware())
	auth.GET("/me", controllers.CurrentUser)
	auth.PATCH("/change-password", controllers.ChangePassword)

	// Digital signature of the logged in user (approval database). Kept for documents that need a
	// signature; approvals do not use it.
	auth.GET("/signature", controllers.GetMySignature)
	auth.POST("/signature", controllers.SaveMySignature)

	// Approval Payment Voucher List (data in SignalBit). Access: this menu turned on in User Role.
	paymentVoucherListApproval := auth.Group("/approval/payment-voucher-lists")
	paymentVoucherListApproval.Use(middlewares.RequireMenuAccess(models.PaymentVoucherListApproval.ID))
	paymentVoucherListApproval.GET("", controllers.ListPaymentVoucherListsForApproval)
	paymentVoucherListApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentVoucherList)
	paymentVoucherListApproval.POST("/approve", controllers.ApprovePaymentVoucherLists)
	paymentVoucherListApproval.POST("/cancel", controllers.CancelPaymentVoucherLists)

	// Second approval of Payment Lists (data in SignalBit). Access: this menu turned on in User Role.
	paymentListSecondApproval := auth.Group("/approval/payment-lists/second")
	paymentListSecondApproval.Use(middlewares.RequireMenuAccess(models.PaymentListSecondApproval.ID))
	paymentListSecondApproval.GET("", controllers.ListPaymentListsForSecondApproval)
	paymentListSecondApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentList)
	paymentListSecondApproval.POST("/approve", controllers.SecondApprovePaymentLists)
	paymentListSecondApproval.POST("/cancel", controllers.CancelPaymentListsInSecondApproval)

	// Side menu counts: open to every signed-in user, answers has_access false per approval
	// instead of 403 for users without that menu.
	auth.GET("/approval/overview", controllers.GetApprovalOverview)

	// Menu access (approval_menus and approval_user_menus in NDS). Every signed-in user may read their own menus.
	auth.GET("/access/my-menus", controllers.GetMyMenus)

	userRole := auth.Group("/access/users")
	userRole.Use(middlewares.RequireMenuAccess(models.MenuUserRole))
	userRole.GET("", controllers.ListAccessUsers)
	userRole.PUT("/:id/menus", controllers.SaveUserMenus)

	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))

	return r
}
