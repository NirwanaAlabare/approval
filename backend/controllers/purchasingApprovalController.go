package controllers

import (
	"approval-app/backend/models"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type FtrActionInput struct {
	Numbers []string `json:"numbers" binding:"required,min=1,max=200,dive,required" example:"FTR/C/NAG/1026/00687"`
}

type FtrCancelInput struct {
	Numbers []string `json:"numbers" binding:"required,min=1,max=200,dive,required" example:"FTR/C/NAG/1026/00687"`
	// Optional, saved in the approval history with every FTR cancelled in this request (SignalBit has no column
	// for it).
	Reason string `json:"reason" binding:"max=500" example:"Wrong PO, will be made again"`
}

type FtrActionResult struct {
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
}

// ---------------------------------------------------------------------------
// FTR CBD
// ---------------------------------------------------------------------------

// ListFtrCbdsForApproval godoc
// @Summary List FTR CBDs waiting for approval.
// @Description SignalBit FTR CBDs with draft rows, the one created longest ago first, with their PO numbers and totals per currency (draft rows only, like approve_ftrcbd.php). Needs the ftr-cbd-approval menu turned on in User Role.
// @Tags Approval FTR CBD
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/ftr-cbds [get]
func ListFtrCbdsForApproval(c *gin.Context) {
	listFtrsWaitingForApproval(c, models.FtrCbdApproval)
}

// GetFtrCbdDetail godoc
// @Summary One FTR CBD with its PO lines.
// @Description Header and the rows per PO (subtotal, tax, total), like get_detail_ftrcbd.php. number is a query parameter because it contains slashes.
// @Tags Approval FTR CBD
// @Security BearerToken
// @Param number query string true "FTR CBD number" example(FTR/C/NAG/1026/00687)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/ftr-cbds/detail [get]
func GetFtrCbdDetail(c *gin.Context) {
	getFtrDetail(c, models.FtrCbdApproval)
}

// ApproveFtrCbds godoc
// @Summary Approve FTR CBDs.
// @Description Approves each FTR CBD on its own (one transaction each) and returns a result per FTR: its draft rows become Approved with confirm_user and confirm_date, and the activity is written to tbl_log_ftr (proses_approve_ftrcbd.php). Each approved FTR is added to the approval history.
// @Tags Approval FTR CBD
// @Security BearerToken
// @Param Body body FtrActionInput true "FTR CBD numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/ftr-cbds/approve [post]
func ApproveFtrCbds(c *gin.Context) {
	decideEachFtr(c, models.FtrCbdApproval, models.HistoryActionApprove)
}

// CancelFtrCbds godoc
// @Summary Cancel FTR CBDs.
// @Description Cancels each FTR CBD on its own (one transaction each) and returns a result per FTR: its draft rows become Cancel with cancel_user and cancel_date, and the activity is written to tbl_log_ftr. Each cancelled FTR is added to the approval history with the optional reason.
// @Tags Approval FTR CBD
// @Security BearerToken
// @Param Body body FtrCancelInput true "FTR CBD numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/ftr-cbds/cancel [post]
func CancelFtrCbds(c *gin.Context) {
	decideEachFtr(c, models.FtrCbdApproval, models.HistoryActionCancel)
}

// ---------------------------------------------------------------------------
// FTR DP
// ---------------------------------------------------------------------------

// ListFtrDpsForApproval godoc
// @Summary List FTR DPs waiting for approval.
// @Description SignalBit FTR DPs with draft rows, the one created longest ago first, with their PO numbers, PO totals and down payments per currency (draft rows only, like approve_ftrdp.php). Needs the ftr-dp-approval menu turned on in User Role.
// @Tags Approval FTR DP
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/ftr-dps [get]
func ListFtrDpsForApproval(c *gin.Context) {
	listFtrsWaitingForApproval(c, models.FtrDpApproval)
}

// GetFtrDpDetail godoc
// @Summary One FTR DP with its PO lines.
// @Description Header and the rows per PO (PO total, DP percent, DP amount, balance), like the DP list page (ajaxm_ftrdp.php). number is a query parameter because it contains slashes.
// @Tags Approval FTR DP
// @Security BearerToken
// @Param number query string true "FTR DP number" example(FTR/D/NAG/1026/00027)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/ftr-dps/detail [get]
func GetFtrDpDetail(c *gin.Context) {
	getFtrDetail(c, models.FtrDpApproval)
}

// ApproveFtrDps godoc
// @Summary Approve FTR DPs.
// @Description Approves each FTR DP on its own (one transaction each) and returns a result per FTR: its draft rows become Approved with confirm_user and confirm_date, and the activity is written to tbl_log_ftr (proses_approve_ftrdp.php). Each approved FTR is added to the approval history.
// @Tags Approval FTR DP
// @Security BearerToken
// @Param Body body FtrActionInput true "FTR DP numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/ftr-dps/approve [post]
func ApproveFtrDps(c *gin.Context) {
	decideEachFtr(c, models.FtrDpApproval, models.HistoryActionApprove)
}

// CancelFtrDps godoc
// @Summary Cancel FTR DPs.
// @Description Cancels each FTR DP on its own (one transaction each) and returns a result per FTR: its draft rows become Cancel with cancel_user and cancel_date, and the activity is written to tbl_log_ftr. Each cancelled FTR is added to the approval history with the optional reason.
// @Tags Approval FTR DP
// @Security BearerToken
// @Param Body body FtrCancelInput true "FTR DP numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/ftr-dps/cancel [post]
func CancelFtrDps(c *gin.Context) {
	decideEachFtr(c, models.FtrDpApproval, models.HistoryActionCancel)
}

// ---------------------------------------------------------------------------

func listFtrsWaitingForApproval(c *gin.Context, kind models.FtrApprovalKind) {
	db := c.MustGet("db_signalbit").(*gorm.DB)

	ftrs, err := kind.ListWaiting(db)
	if err != nil {
		log.Printf("listing %s waiting for approval failed: %v", kind.Name, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the " + kind.Name + "s"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": ftrs})
}

func getFtrDetail(c *gin.Context, kind models.FtrApprovalKind) {
	db := c.MustGet("db_signalbit").(*gorm.DB)

	number := strings.TrimSpace(c.Query("number"))
	if number == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "number is required"})
		return
	}

	detail, err := kind.GetDetail(db, number)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusNotFound, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("reading %s %q failed: %v", kind.Name, number, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the " + kind.Name + " details"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": detail})
}

// decideEachFtr approves or cancels (action) each FTR separately, so one failure does not stop the others, and
// answers 200 with a result per FTR (like proses_approve_ftrcbd.php). Every FTR that succeeds is added to the
// approval history.
func decideEachFtr(c *gin.Context, kind models.FtrApprovalKind, action string) {
	db := c.MustGet("db_signalbit").(*gorm.DB)
	username := c.GetString("username") // set by RequireMenuAccess

	// Approve sends no reason; the cancel input is the same plus the optional reason.
	var input FtrCancelInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	isCancel := action == models.HistoryActionCancel
	successMessage, reason := "Approved", ""
	if isCancel {
		successMessage, reason = "Cancelled", input.Reason
	}

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []FtrActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[string]bool{}
	for _, number := range input.Numbers {
		number = strings.TrimSpace(number)
		if number == "" || alreadyProcessed[number] {
			continue
		}
		alreadyProcessed[number] = true

		result := FtrActionResult{Number: number, Success: true, Message: successMessage}
		err := kind.Decide(db, models.FtrDecision{
			Number: number, Username: username, At: at, FromPC: c.ClientIP(), Cancel: isCancel,
		})
		if err != nil {
			result.Success = false
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("processing %s %q by %q failed: %v", kind.Name, number, username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			succeeded = append(succeeded, number)
		}
		results = append(results, result)
	}
	saveApprovalHistory(c, kind.MenuCode, action, succeeded, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
