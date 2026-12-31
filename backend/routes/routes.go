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
		c.Set("db_marketing", dbs.Marketing) // NDS Marketing data (costings, bom, process_logs) and General Requests
		c.Set("db_hris", dbs.HRIS)           // HRIS departments, for General Requests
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

	// First approval of Payment Lists (data in SignalBit). Access: this menu turned on in User Role.
	paymentListFirstApproval := auth.Group("/approval/payment-lists/first")
	paymentListFirstApproval.Use(middlewares.RequireMenuAccess(models.PaymentListFirstApproval.ID))
	paymentListFirstApproval.GET("", controllers.ListPaymentListsForFirstApproval)
	paymentListFirstApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentListForFirstApproval)
	paymentListFirstApproval.POST("/approve", controllers.FirstApprovePaymentLists)
	paymentListFirstApproval.POST("/cancel", controllers.CancelPaymentListsInFirstApproval)

	// Second approval of Payment Lists (data in SignalBit). Access: this menu turned on in User Role.
	paymentListSecondApproval := auth.Group("/approval/payment-lists/second")
	paymentListSecondApproval.Use(middlewares.RequireMenuAccess(models.PaymentListSecondApproval.ID))
	paymentListSecondApproval.GET("", controllers.ListPaymentListsForSecondApproval)
	paymentListSecondApproval.GET("/details", controllers.GetPaymentVouchersOfPaymentList)
	paymentListSecondApproval.POST("/approve", controllers.SecondApprovePaymentLists)
	paymentListSecondApproval.POST("/cancel", controllers.CancelPaymentListsInSecondApproval)

	// The other Finance approvals of the AP module (data in SignalBit): one set of endpoints, {kind} = the menu code.
	// Access: that menu turned on in User Role.
	financeApproval := auth.Group("/approval/finance/:kind")
	financeApproval.Use(controllers.RequireFinanceMenuAccess)
	financeApproval.GET("", controllers.ListFinanceDocumentsForApproval)
	financeApproval.GET("/detail", controllers.GetFinanceDocumentDetail)
	financeApproval.POST("/approve", controllers.ApproveFinanceDocuments)
	financeApproval.POST("/cancel", controllers.CancelFinanceDocuments)

	// Approval Costing and Approval BOM of the NDS Approval Center (database nds). Access: these menus turned on in
	// User Role.
	costingApproval := auth.Group("/approval/costings")
	costingApproval.Use(middlewares.RequireMenuAccess(models.CostingApproval.MenuCode))
	costingApproval.GET("", controllers.ListCostingsForApproval)
	costingApproval.POST("/decide", controllers.DecideCostings)
	costingApproval.GET("/:id/timeline", controllers.GetCostingTimeline)
	costingApproval.GET("/:id/detail", controllers.GetCostingDetail)
	costingApproval.GET("/:id/images/:index", controllers.GetCostingImage)

	bomApproval := auth.Group("/approval/boms")
	bomApproval.Use(middlewares.RequireMenuAccess(models.BomApproval.MenuCode))
	bomApproval.GET("", controllers.ListBomsForApproval)
	bomApproval.POST("/decide", controllers.DecideBoms)
	bomApproval.GET("/:id/timeline", controllers.GetBomTimeline)
	bomApproval.GET("/:id/detail", controllers.GetBomDetail)
	bomApproval.GET("/:id/images/:index", controllers.GetBomImage)

	// Request Unlock of the NDS Approval Center (approved Costings / BOMs the staff asked to unlock). Access: these
	// menus turned on in User Role; the detail, timeline and images are the same as in the approval menus.
	costingUnlock := auth.Group("/approval/costing-unlocks")
	costingUnlock.Use(middlewares.RequireMenuAccess(models.CostingApproval.UnlockMenuCode))
	costingUnlock.GET("", controllers.ListCostingUnlockRequests)
	costingUnlock.POST("/unlock", controllers.UnlockCostings)
	costingUnlock.GET("/:id/timeline", controllers.GetCostingTimeline)
	costingUnlock.GET("/:id/detail", controllers.GetCostingDetail)
	costingUnlock.GET("/:id/images/:index", controllers.GetCostingImage)

	bomUnlock := auth.Group("/approval/bom-unlocks")
	bomUnlock.Use(middlewares.RequireMenuAccess(models.BomApproval.UnlockMenuCode))
	bomUnlock.GET("", controllers.ListBomUnlockRequests)
	bomUnlock.POST("/unlock", controllers.UnlockBoms)
	bomUnlock.GET("/:id/timeline", controllers.GetBomTimeline)
	bomUnlock.GET("/:id/detail", controllers.GetBomDetail)
	bomUnlock.GET("/:id/images/:index", controllers.GetBomImage)

	// Approval FTR CBD and FTR DP of the AP module (data in SignalBit). Access: these menus turned on in User Role.
	ftrCbdApproval := auth.Group("/approval/ftr-cbds")
	ftrCbdApproval.Use(middlewares.RequireMenuAccess(models.FtrCbdApproval.MenuCode))
	ftrCbdApproval.GET("", controllers.ListFtrCbdsForApproval)
	ftrCbdApproval.GET("/detail", controllers.GetFtrCbdDetail)
	ftrCbdApproval.POST("/approve", controllers.ApproveFtrCbds)
	ftrCbdApproval.POST("/cancel", controllers.CancelFtrCbds)

	ftrDpApproval := auth.Group("/approval/ftr-dps")
	ftrDpApproval.Use(middlewares.RequireMenuAccess(models.FtrDpApproval.MenuCode))
	ftrDpApproval.GET("", controllers.ListFtrDpsForApproval)
	ftrDpApproval.GET("/detail", controllers.GetFtrDpDetail)
	ftrDpApproval.POST("/approve", controllers.ApproveFtrDps)
	ftrDpApproval.POST("/cancel", controllers.CancelFtrDps)

	// Approval General Request (NDS Purchasing, data in nds). The requester picks the approvers, so each user sees
	// only their own requests. Access: this menu turned on in User Role.
	generalRequestApproval := auth.Group("/approval/general-requests")
	generalRequestApproval.Use(middlewares.RequireMenuAccess(models.GeneralRequestApprovalMenuCode))
	generalRequestApproval.GET("", controllers.ListGeneralRequestsForApproval)
	generalRequestApproval.POST("/approve", controllers.ApproveGeneralRequests)
	generalRequestApproval.POST("/reject", controllers.RejectGeneralRequest)

	// PO General (NDS Purchase Order): one page per stage, each with its own menu.
	poGeneralManager := auth.Group("/approval/po-general/manager")
	poGeneralManager.Use(middlewares.RequireMenuAccess(models.PoGeneralManagerStage.MenuCode))
	poGeneralManager.GET("", controllers.ListPoGeneralManagerApprovals)
	poGeneralManager.POST("/approve", controllers.ApprovePoGeneralsAsManager)
	poGeneralManager.POST("/return", controllers.ReturnPoGeneralAsManager)

	poGeneralDirector := auth.Group("/approval/po-general/director")
	poGeneralDirector.Use(middlewares.RequireMenuAccess(models.PoGeneralDirectorStage.MenuCode))
	poGeneralDirector.GET("", controllers.ListPoGeneralDirectorApprovals)
	poGeneralDirector.POST("/approve", controllers.ApprovePoGeneralsAsDirector)
	poGeneralDirector.POST("/return", controllers.ReturnPoGeneralAsDirector)

	// PO Non General (NDS Purchasing > PO Non General > Approval Manager / Director).
	poNonGeneralManager := auth.Group("/approval/po-non-general/manager")
	poNonGeneralManager.Use(middlewares.RequireMenuAccess(models.PoNonGeneralManagerStage.MenuCode))
	poNonGeneralManager.GET("", controllers.ListPoNonGeneralManagerApprovals)
	poNonGeneralManager.POST("/approve", controllers.ApprovePoNonGeneralsAsManager)
	poNonGeneralManager.POST("/cancel", controllers.CancelPoNonGeneralsAsManager)
	poNonGeneralManager.POST("/unlock", controllers.UnlockPoNonGeneralsAsManager)

	poNonGeneralDirector := auth.Group("/approval/po-non-general/director")
	poNonGeneralDirector.Use(middlewares.RequireMenuAccess(models.PoNonGeneralDirectorStage.MenuCode))
	poNonGeneralDirector.GET("", controllers.ListPoNonGeneralDirectorApprovals)
	poNonGeneralDirector.POST("/approve", controllers.ApprovePoNonGeneralsAsDirector)
	poNonGeneralDirector.POST("/cancel", controllers.CancelPoNonGeneralsAsDirector)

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
