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

type PaymentVoucherListActionInput struct {
	PlNumbers []string `json:"pl_numbers" binding:"required,min=1,max=200,dive,required" example:"PVL-PV/0926/00005"`
}

type PaymentVoucherListActionResult struct {
	PlNumber string `json:"pl_number"`
	Success  bool   `json:"success"`
	Message  string `json:"message"`
}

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
	db := c.MustGet("db_signalbit").(*gorm.DB)

	lists, err := models.ListPaymentVoucherListsWaitingForApproval(db)
	if err != nil {
		log.Printf("listing payment voucher lists failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load Payment Voucher Lists"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "success", "data": lists})
}

// GetApprovalOverview godoc
// @Summary What is waiting for the signed-in user's approval.
// @Description For the navbar badge and the dashboard. Any signed-in user may call it: without the "Approval Payment Voucher List" menu it answers has_access false instead of 403, so pages do not log errors.
// @Tags Approval Payment Voucher List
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

	hasAccess, err := models.HasSignalBitMenuAccess(signalBitDB, user.Username, models.PaymentVoucherListApprovalMenu)
	if err != nil {
		log.Printf("checking SignalBit access of %q failed: %v", user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to check access rights"})
		return
	}
	if !hasAccess {
		c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{"has_access": false}})
		return
	}

	overview, err := models.GetPaymentVoucherListOverview(signalBitDB)
	if err != nil {
		log.Printf("reading the approval overview failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the approval overview"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data":    gin.H{"has_access": true, "payment_voucher_lists": overview},
	})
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
	db := c.MustGet("db_signalbit").(*gorm.DB)

	plNumber := strings.TrimSpace(c.Query("pl_number"))
	if plNumber == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "pl_number is required"})
		return
	}

	vouchers, err := models.GetPaymentVouchersInList(db, plNumber)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusNotFound, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("reading payment vouchers of %q failed: %v", plNumber, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the Payment Voucher List details"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data":    gin.H{"pl_number": plNumber, "payment_vouchers": vouchers},
	})
}

// ApprovePaymentVoucherLists godoc
// @Summary Approve Payment Voucher Lists.
// @Description Approves each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be approved.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body PaymentVoucherListActionInput true "PVL numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/approve [post]
func ApprovePaymentVoucherLists(c *gin.Context) {
	runForEachPaymentVoucherList(c, models.ApprovePaymentVoucherList, "Approved")
}

// CancelPaymentVoucherLists godoc
// @Summary Cancel Payment Voucher Lists.
// @Description Cancels each PVL on its own (one transaction each) and returns a result per PVL. Only Draft PVLs can be cancelled; their payment vouchers become available for a new PVL.
// @Tags Approval Payment Voucher List
// @Security BearerToken
// @Param Body body PaymentVoucherListActionInput true "PVL numbers to cancel (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/payment-voucher-lists/cancel [post]
func CancelPaymentVoucherLists(c *gin.Context) {
	runForEachPaymentVoucherList(c, models.CancelPaymentVoucherList, "Cancelled")
}

type paymentVoucherListAction func(db *gorm.DB, plNumber, username, at string) error

// runForEachPaymentVoucherList processes each PVL separately, so one failure does not stop the
// others, and answers 200 with a result per PVL (like the PHP page did with one request per PVL).
func runForEachPaymentVoucherList(c *gin.Context, action paymentVoucherListAction, successMessage string) {
	db := c.MustGet("db_signalbit").(*gorm.DB)
	username := c.GetString("username") // set by RequireSignalBitMenuAccess

	var input PaymentVoucherListActionInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []PaymentVoucherListActionResult{}
	successCount := 0
	alreadyProcessed := map[string]bool{}

	for _, plNumber := range input.PlNumbers {
		plNumber = strings.TrimSpace(plNumber)
		if plNumber == "" || alreadyProcessed[plNumber] {
			continue
		}
		alreadyProcessed[plNumber] = true

		result := PaymentVoucherListActionResult{PlNumber: plNumber, Success: true, Message: successMessage}
		if err := action(db, plNumber, username, at); err != nil {
			result.Success = false
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("processing payment voucher list %q by %q failed: %v", plNumber, username, err)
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
