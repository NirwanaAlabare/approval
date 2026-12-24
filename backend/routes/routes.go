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

	// Approval Payment Voucher List (data in SignalBit). Access is the SignalBit menu
	// "Approval Payment Voucher List" in useraccess, matched by NDS username.
	paymentVoucherListApproval := auth.Group("/approval/payment-voucher-lists")
	paymentVoucherListApproval.Use(middlewares.RequireSignalBitMenuAccess(models.PaymentVoucherListApproval.AccessMenu))
	paymentVoucherListApproval.GET("", controllers.ListPaymentVoucherListsForApproval)
	paymentVoucherListApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentVoucherList)
	paymentVoucherListApproval.POST("/approve", controllers.ApprovePaymentVoucherLists)
	paymentVoucherListApproval.POST("/cancel", controllers.CancelPaymentVoucherLists)

	// Second approval of Payment Lists (data in SignalBit). Access is the SignalBit menu
	// "Approval Payment List Second" in useraccess, matched by NDS username.
	paymentListSecondApproval := auth.Group("/approval/payment-lists/second")
	paymentListSecondApproval.Use(middlewares.RequireSignalBitMenuAccess(models.PaymentListSecondApproval.AccessMenu))
	paymentListSecondApproval.GET("", controllers.ListPaymentListsForSecondApproval)
	paymentListSecondApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentList)
	paymentListSecondApproval.POST("/approve", controllers.SecondApprovePaymentLists)
	paymentListSecondApproval.POST("/cancel", controllers.CancelPaymentListsInSecondApproval)

	// Side menu counts: open to every signed-in user, answers has_access false per approval
	// instead of 403 for users without that menu.
	auth.GET("/approval/overview", controllers.GetApprovalOverview)

	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))

	return r
}
