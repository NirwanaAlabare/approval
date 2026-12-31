package controllers

import (
	"approval-app/backend/models"
	"approval-app/backend/utils/token"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"
	_ "time/tzdata" // Asia/Jakarta must load even where the OS has no time zone database

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Approve and cancel times are written in Asia/Jakarta, like the PHP app (date.timezone).
var jakartaLocation = mustLoadLocation("Asia/Jakarta")

func mustLoadLocation(name string) *time.Location {
	location, err := time.LoadLocation(name)
	if err != nil {
		log.Fatalf("cannot load time zone %s: %v", name, err)
	}
	return location
}

type ListActionInput struct {
	PlNumbers []string `json:"pl_numbers" binding:"required,min=1,max=200,dive,required" example:"PL-PV/0926/00021"`
}

type ListCancelInput struct {
	PlNumbers []string `json:"pl_numbers" binding:"required,min=1,max=200,dive,required" example:"PL-PV/0926/00021"`
	// Optional, saved in the approval history with every list cancelled in this request.
	Reason string `json:"reason" binding:"max=500" example:"Wrong supplier, will be made again"`
}

type ListActionResult struct {
	PlNumber string `json:"pl_number"`
	Success  bool   `json:"success"`
	Message  string `json:"message"`
}

// ---------------------------------------------------------------------------
// Payment Voucher List (PVL): one approval, Draft -> APPROVED.
// ---------------------------------------------------------------------------

// ListPaymentVoucherListsForApproval godoc
// @Summary List Payment Voucher Lists waiting for approval.
// @Description SignalBit Payment Voucher Lists with status Draft, oldest first. Needs the payment-voucher-list menu turned on in User Role.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists [get]
func ListPaymentVoucherListsForApproval(c *gin.Context) {
	listWaitingForApproval(c, models.PaymentVoucherListApproval)
}

// GetPaymentVouchersOfPaymentVoucherList godoc
// @Summary Payment vouchers inside one Payment Voucher List.
// @Description The rows of a PVL that are not cancelled. pl_number is a query parameter because it contains slashes.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param pl_number query string true "Payment Voucher List number" example(PVL-PV/0926/00005)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/details [get]
func GetPaymentVouchersOfPaymentVoucherList(c *gin.Context) {
	getPaymentVouchersInList(c, models.PaymentVoucherListApproval)
}

// ApprovePaymentVoucherLists godoc
// @Summary Approve Payment Voucher Lists.
// @Description Approves each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be approved. Each approved PVL is added to the approval history (approval database).
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body ListActionInput true "PVL numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/approve [post]
func ApprovePaymentVoucherLists(c *gin.Context) {
	runForEachList(c, models.PaymentVoucherListApproval, models.HistoryActionApprove)
}

// CancelPaymentVoucherLists godoc
// @Summary Cancel Payment Voucher Lists.
// @Description Cancels each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be cancelled; their payment vouchers become available for a new PVL. Each cancelled PVL is added to the approval history with the optional reason.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body ListCancelInput true "PVL numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/cancel [post]
func CancelPaymentVoucherLists(c *gin.Context) {
	runForEachList(c, models.PaymentVoucherListApproval, models.HistoryActionCancel)
}

// ---------------------------------------------------------------------------
// Payment List (PL), first approval: Draft -> FIRST APPROVED.
// ---------------------------------------------------------------------------

// ListPaymentListsForFirstApproval godoc
// @Summary List Payment Lists waiting for first approval.
// @Description SignalBit Payment Lists with status Draft, oldest first, with the account they are paid from. A payment voucher split over several rows (per profit center) counts once. Needs the payment-list-first menu turned on in User Role.
// @Tags Approval Payment List First
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/payment-lists/first [get]
func ListPaymentListsForFirstApproval(c *gin.Context) {
	listWaitingForApproval(c, models.PaymentListFirstApproval)
}

// GetPaymentVouchersOfPaymentListForFirstApproval godoc
// @Summary Payment vouchers inside one Payment List (first approval).
// @Description The payment vouchers of a Payment List that are not cancelled, one row per payment voucher (split rows added up). pl_number is a query parameter because it contains slashes.
// @Tags Approval Payment List First
// @Security BearerToken
// @Param pl_number query string true "Payment List number" example(PL-PV/0926/00021)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/payment-lists/first/details [get]
func GetPaymentVouchersOfPaymentListForFirstApproval(c *gin.Context) {
	getPaymentVouchersInList(c, models.PaymentListFirstApproval)
}

// FirstApprovePaymentLists godoc
// @Summary First approve Payment Lists.
// @Description First approves each Payment List on its own (one transaction each) and returns a result per list. Only Draft lists can be approved; status_pl of their payment vouchers becomes FIRST APPROVED. Each approved list is added to the approval history (approval database).
// @Tags Approval Payment List First
// @Security BearerToken
// @Param Body body ListActionInput true "Payment List numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/first/approve [post]
func FirstApprovePaymentLists(c *gin.Context) {
	runForEachList(c, models.PaymentListFirstApproval, models.HistoryActionApprove)
}

// CancelPaymentListsInFirstApproval godoc
// @Summary Cancel Payment Lists (first approval).
// @Description Cancels each Payment List on its own (one transaction each) and returns a result per list. Draft and FIRST APPROVED lists can be cancelled; their payment vouchers become available for a new Payment List. Each cancelled list is added to the approval history with the optional reason.
// @Tags Approval Payment List First
// @Security BearerToken
// @Param Body body ListCancelInput true "Payment List numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/first/cancel [post]
func CancelPaymentListsInFirstApproval(c *gin.Context) {
	runForEachList(c, models.PaymentListFirstApproval, models.HistoryActionCancel)
}

// ---------------------------------------------------------------------------
// Payment List (PL), second approval: FIRST APPROVED -> SECOND APPROVED.
// ---------------------------------------------------------------------------

// ListPaymentListsForSecondApproval godoc
// @Summary List Payment Lists waiting for second approval.
// @Description SignalBit Payment Lists with status FIRST APPROVED, the one first approved longest ago first, with the account they are paid from. Needs the payment-list-second menu turned on in User Role.
// @Tags Approval Payment List Second
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/payment-lists/second [get]
func ListPaymentListsForSecondApproval(c *gin.Context) {
	listWaitingForApproval(c, models.PaymentListSecondApproval)
}

// GetPaymentVouchersOfPaymentList godoc
// @Summary Payment vouchers inside one Payment List.
// @Description The payment vouchers of a Payment List that are not cancelled, one row per payment voucher (split rows added up). pl_number is a query parameter because it contains slashes.
// @Tags Approval Payment List Second
// @Security BearerToken
// @Param pl_number query string true "Payment List number" example(PL-PV/0926/00021)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/payment-lists/second/details [get]
func GetPaymentVouchersOfPaymentList(c *gin.Context) {
	getPaymentVouchersInList(c, models.PaymentListSecondApproval)
}

// SecondApprovePaymentLists godoc
// @Summary Second approve Payment Lists.
// @Description Second approves each Payment List on its own (one transaction each) and returns a result per list. Only FIRST APPROVED lists can be approved. The list's from_account is copied to its payment vouchers. Each approved list is added to the approval history (approval database).
// @Tags Approval Payment List Second
// @Security BearerToken
// @Param Body body ListActionInput true "Payment List numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/second/approve [post]
func SecondApprovePaymentLists(c *gin.Context) {
	runForEachList(c, models.PaymentListSecondApproval, models.HistoryActionApprove)
}

// CancelPaymentListsInSecondApproval godoc
// @Summary Cancel Payment Lists.
// @Description Cancels each Payment List on its own (one transaction each) and returns a result per list. Draft and FIRST APPROVED lists can be cancelled; their payment vouchers become available for a new Payment List. Each cancelled list is added to the approval history with the optional reason.
// @Tags Approval Payment List Second
// @Security BearerToken
// @Param Body body ListCancelInput true "Payment List numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/second/cancel [post]
func CancelPaymentListsInSecondApproval(c *gin.Context) {
	runForEachList(c, models.PaymentListSecondApproval, models.HistoryActionCancel)
}

// ---------------------------------------------------------------------------
// All approvals
// ---------------------------------------------------------------------------

// GetApprovalOverview godoc
// @Summary What is waiting for the signed-in user's approval.
// @Description For the side menu counts. Any signed-in user may call it: per approval queue it answers has_access false instead of 403 when the user does not have that menu, so pages do not log errors.
// @Tags Approvals
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/overview [get]
func GetApprovalOverview(c *gin.Context) {
	ndsDB := c.MustGet("db_nds").(*gorm.DB)
	signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)
	marketingDB := c.MustGet("db_marketing").(*gorm.DB)

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}
	user, err := models.GetUserByID(ndsDB, userID)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	menus, err := models.UserMenus(ndsDB, user.ID)
	if err != nil {
		log.Printf("reading the menus of %q failed: %v", user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to check access rights"})
		return
	}

	queues := gin.H{}
	for _, kind := range models.ListApprovalKinds {
		if !slices.Contains(menus, kind.ID) {
			queues[kind.ID] = gin.H{"has_access": false}
			continue
		}

		overview, err := kind.Overview(signalBitDB)
		if err != nil {
			log.Printf("reading the %s overview failed: %v", kind.ID, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[kind.ID] = gin.H{"has_access": true, "summary": overview}
	}
	// The other Finance approvals: the documents waiting and since when each waits.
	for _, kind := range models.FinanceApprovalKinds {
		if !slices.Contains(menus, kind.MenuCode) {
			queues[kind.MenuCode] = gin.H{"has_access": false}
			continue
		}
		since, err := kind.WaitingSinceDates(signalBitDB)
		if err != nil {
			log.Printf("reading the %s overview failed: %v", kind.MenuCode, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[kind.MenuCode] = gin.H{"has_access": true, "summary": gin.H{
			"waiting_count": len(since), "payment_voucher_count": 0, "waiting_since_dates": since,
		}}
	}
	// FTR CBD and FTR DP (Purchasing): the number of FTRs waiting and since when each waits (created).
	for _, kind := range models.FtrApprovalKinds {
		if !slices.Contains(menus, kind.MenuCode) {
			queues[kind.MenuCode] = gin.H{"has_access": false}
			continue
		}

		overview, err := kind.Overview(signalBitDB)
		if err != nil {
			log.Printf("reading the %s overview failed: %v", kind.Name, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[kind.MenuCode] = gin.H{"has_access": true, "summary": overview}
	}
	// General Request (NDS Purchasing): the requests waiting for this user's decision and since when each waits
	// (last change, set when the request was submitted).
	if !slices.Contains(menus, models.GeneralRequestApprovalMenuCode) {
		queues[models.GeneralRequestApprovalMenuCode] = gin.H{"has_access": false}
	} else {
		since, err := models.GeneralRequestsWaitingSince(marketingDB, user.Username)
		if err != nil {
			log.Printf("counting the General Requests waiting for %q failed: %v", user.Username, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[models.GeneralRequestApprovalMenuCode] = gin.H{"has_access": true, "summary": gin.H{
			"waiting_count": len(since), "payment_voucher_count": 0, "waiting_since_dates": since,
		}}
	}
	// PO General Manager and Director (NDS Purchase Order): the POs waiting for the stage and since when each waits
	// (last change: submitted or approved by the Manager).
	for _, stage := range models.PoGeneralStages {
		if !slices.Contains(menus, stage.MenuCode) {
			queues[stage.MenuCode] = gin.H{"has_access": false}
			continue
		}
		since, err := models.PoGeneralWaitingSince(marketingDB, stage)
		if err != nil {
			log.Printf("counting the PO Generals waiting for the %s failed: %v", stage.Name, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[stage.MenuCode] = gin.H{"has_access": true, "summary": gin.H{
			"waiting_count": len(since), "payment_voucher_count": 0, "waiting_since_dates": since,
		}}
	}
	// PO Non General Manager and Director (NDS Purchasing): the POs waiting for the stage and, at the Manager, the
	// waiting Request Unlock, with since when each waits.
	for _, stage := range models.PoNonGeneralStages {
		if !slices.Contains(menus, stage.MenuCode) {
			queues[stage.MenuCode] = gin.H{"has_access": false}
			continue
		}
		since, err := models.PoNonGeneralWaitingSince(marketingDB, stage)
		if err != nil {
			log.Printf("counting the PO Non General waiting for the %s failed: %v", stage.Name, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[stage.MenuCode] = gin.H{"has_access": true, "summary": gin.H{
			"waiting_count": len(since), "payment_voucher_count": 0, "waiting_since_dates": since,
		}}
	}
	// Costing and BOM (NDS Approval Center): the number waiting for approval and since when each waits
	// (last saved), for the late and new counts.
	for _, kind := range models.MarketingApprovalKinds {
		if !slices.Contains(menus, kind.MenuCode) {
			queues[kind.MenuCode] = gin.H{"has_access": false}
			continue
		}
		waiting, err := kind.CountAwaiting(marketingDB)
		if err == nil {
			var since []string
			since, err = kind.AwaitingSince(marketingDB)
			queues[kind.MenuCode] = gin.H{"has_access": true, "summary": gin.H{
				"waiting_count": waiting, "payment_voucher_count": 0, "waiting_since_dates": since,
			}}
		}
		if err != nil {
			log.Printf("counting the awaiting %s failed: %v", kind, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
	}
	// Costing Unlock and BOM Unlock: the number of waiting unlock requests and since when each waits (requested).
	for _, kind := range models.MarketingApprovalKinds {
		if !slices.Contains(menus, kind.UnlockMenuCode) {
			queues[kind.UnlockMenuCode] = gin.H{"has_access": false}
			continue
		}
		since, err := kind.UnlockRequestedSince(marketingDB)
		if err != nil {
			log.Printf("counting the unlock requests of %s failed: %v", kind, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
			return
		}
		queues[kind.UnlockMenuCode] = gin.H{"has_access": true, "summary": gin.H{
			"waiting_count": len(since), "payment_voucher_count": 0, "waiting_since_dates": since,
		}}
	}

	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{"queues": queues}})
}

func listWaitingForApproval(c *gin.Context, kind models.ListApprovalKind) {
	db := c.MustGet("db_signalbit").(*gorm.DB)

	lists, err := kind.ListWaiting(db)
	if err != nil {
		log.Printf("listing %s failed: %v", kind.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load " + kind.PluralName})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "success", "data": lists})
}

func getPaymentVouchersInList(c *gin.Context, kind models.ListApprovalKind) {
	db := c.MustGet("db_signalbit").(*gorm.DB)

	plNumber := strings.TrimSpace(c.Query("pl_number"))
	if plNumber == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "pl_number is required"})
		return
	}

	vouchers, err := kind.GetPaymentVouchers(db, plNumber)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusNotFound, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("reading payment vouchers of %s %q failed: %v", kind.ID, plNumber, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the " + kind.Name + " details"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data":    gin.H{"pl_number": plNumber, "payment_vouchers": vouchers},
	})
}

// runForEachList approves or cancels (action) each list separately, so one failure does not stop the
// others, and answers 200 with a result per list (like the PHP pages did with one request per list).
// Every list that succeeds is added to the approval history.
func runForEachList(c *gin.Context, kind models.ListApprovalKind, action string) {
	db := c.MustGet("db_signalbit").(*gorm.DB)
	username := c.GetString("username") // set by RequireSignalBitMenuAccess

	// Approve sends no reason; the cancel input is the same plus the optional reason.
	var input ListCancelInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	run, successMessage, reason := kind.Approve, "Approved", ""
	if action == models.HistoryActionCancel {
		run, successMessage, reason = kind.Cancel, "Cancelled", input.Reason
	}

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []ListActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[string]bool{}
	for _, plNumber := range input.PlNumbers {
		plNumber = strings.TrimSpace(plNumber)
		if plNumber == "" || alreadyProcessed[plNumber] {
			continue
		}
		alreadyProcessed[plNumber] = true

		result := ListActionResult{PlNumber: plNumber, Success: true, Message: successMessage}
		if err := run(db, plNumber, username, at); err != nil {
			result.Success = false
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("processing list %q by %q failed: %v", plNumber, username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			succeeded = append(succeeded, plNumber)
		}
		results = append(results, result)
	}
	saveApprovalHistory(c, kind.ID, action, succeeded, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
