package controllers

import (
	"approval-app/backend/models"
	"approval-app/backend/utils/token"
	"log"
	"net/http"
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
// @Description SignalBit Payment Voucher Lists with status Draft, oldest first. Needs the "Approval Payment Voucher List" menu in SignalBit useraccess for the NDS username.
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
// @Description Approves each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be approved.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body ListActionInput true "PVL numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/approve [post]
func ApprovePaymentVoucherLists(c *gin.Context) {
	runForEachList(c, models.PaymentVoucherListApproval.Approve, "Approved")
}

// CancelPaymentVoucherLists godoc
// @Summary Cancel Payment Voucher Lists.
// @Description Cancels each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be cancelled; their payment vouchers become available for a new PVL.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body ListActionInput true "PVL numbers to cancel (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/cancel [post]
func CancelPaymentVoucherLists(c *gin.Context) {
	runForEachList(c, models.PaymentVoucherListApproval.Cancel, "Cancelled")
}

// ---------------------------------------------------------------------------
// Payment List (PL), second approval: FIRST APPROVED -> SECOND APPROVED.
// ---------------------------------------------------------------------------

// ListPaymentListsForSecondApproval godoc
// @Summary List Payment Lists waiting for second approval.
// @Description SignalBit Payment Lists with status FIRST APPROVED, the one first approved longest ago first, with the account they are paid from. Needs the "Approval Payment List Second" menu in SignalBit useraccess for the NDS username.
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
// @Description The rows of a Payment List that are not cancelled. pl_number is a query parameter because it contains slashes.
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
// @Description Second approves each Payment List on its own (one transaction each) and returns a result per list. Only FIRST APPROVED lists can be approved. The list's from_account is copied to its payment vouchers.
// @Tags Approval Payment List Second
// @Security BearerToken
// @Param Body body ListActionInput true "Payment List numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/second/approve [post]
func SecondApprovePaymentLists(c *gin.Context) {
	runForEachList(c, models.PaymentListSecondApproval.Approve, "Approved")
}

// CancelPaymentListsInSecondApproval godoc
// @Summary Cancel Payment Lists.
// @Description Cancels each Payment List on its own (one transaction each) and returns a result per list. Draft and FIRST APPROVED lists can be cancelled; their payment vouchers become available for a new Payment List.
// @Tags Approval Payment List Second
// @Security BearerToken
// @Param Body body ListActionInput true "Payment List numbers to cancel (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-lists/second/cancel [post]
func CancelPaymentListsInSecondApproval(c *gin.Context) {
	runForEachList(c, models.PaymentListSecondApproval.Cancel, "Cancelled")
}

// ---------------------------------------------------------------------------
// All approvals
// ---------------------------------------------------------------------------

// GetApprovalOverview godoc
// @Summary What is waiting for the signed-in user's approval.
// @Description For the side menu counts. Any signed-in user may call it: per approval queue it answers has_access false instead of 403 when the user lacks that SignalBit menu, so pages do not log errors.
// @Tags Approvals
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/overview [get]
func GetApprovalOverview(c *gin.Context) {
	ndsDB := c.MustGet("db_nds").(*gorm.DB)
	signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)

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

	queues := gin.H{}
	for _, kind := range models.ListApprovalKinds {
		hasAccess, err := models.HasSignalBitMenuAccess(signalBitDB, user.Username, kind.AccessMenu)
		if err != nil {
			log.Printf("checking SignalBit access of %q to %q failed: %v", user.Username, kind.AccessMenu, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to check access rights"})
			return
		}
		if !hasAccess {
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

type listAction func(db *gorm.DB, plNumber, username, at string) error

// runForEachList processes each list separately, so one failure does not stop the others, and
// answers 200 with a result per list (like the PHP pages did with one request per list).
func runForEachList(c *gin.Context, action listAction, successMessage string) {
	db := c.MustGet("db_signalbit").(*gorm.DB)
	username := c.GetString("username") // set by RequireSignalBitMenuAccess

	var input ListActionInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []ListActionResult{}
	successCount := 0
	alreadyProcessed := map[string]bool{}

	for _, plNumber := range input.PlNumbers {
		plNumber = strings.TrimSpace(plNumber)
		if plNumber == "" || alreadyProcessed[plNumber] {
			continue
		}
		alreadyProcessed[plNumber] = true

		result := ListActionResult{PlNumber: plNumber, Success: true, Message: successMessage}
		if err := action(db, plNumber, username, at); err != nil {
			result.Success = false
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("processing list %q by %q failed: %v", plNumber, username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			successCount++
		}
		results = append(results, result)
	}

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": successCount,
		"failed_count":  len(results) - successCount,
		"data":          results,
	})
}
