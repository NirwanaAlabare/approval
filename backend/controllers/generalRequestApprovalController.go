package controllers

import (
	"approval-app/backend/models"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// generalRequestHistoryDays is how far back the approval page shows requests that no longer wait (NDS: the last
// 30 days unless another period is chosen). Requests that wait are always shown.
const generalRequestHistoryDays = 30

type GeneralRequestApproveInput struct {
	IDs []uint64 `json:"ids" binding:"required,min=1,max=200,dive,required" example:"12"`
}

type GeneralRequestRejectInput struct {
	ID uint64 `json:"id" binding:"required" example:"12"`
	// Optional, saved only in the approval history (NDS has no column for it).
	Reason string `json:"reason" binding:"max=500" example:"Not needed this month"`
}

type GeneralRequestActionResult struct {
	ID      uint64 `json:"id"`
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
}

// ListGeneralRequestsForApproval godoc
// @Summary List the General Requests of the signed-in approver.
// @Description Like the NDS General Request approval page: the requests where the signed-in user is approver 1 or 2, every one that waits for approval and the others (not Draft) with a request date in the period, with their items, approvers and the tab they belong to (waiting, approved, rejected, cancelled). Needs the general-request-approval menu turned on in User Role.
// @Tags Approval General Request
// @Security BearerToken
// @Param from query string false "First request date of the period, YYYY-MM-DD (default 30 days ago)" example(2026-12-01)
// @Param to query string false "Last request date of the period, YYYY-MM-DD (default today)" example(2026-12-30)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/general-requests [get]
func ListGeneralRequestsForApproval(c *gin.Context) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	usersDB := c.MustGet("db_nds").(*gorm.DB)
	hrisDB := c.MustGet("db_hris").(*gorm.DB)
	username := c.GetString("username") // set by RequireMenuAccess

	today := time.Now().In(jakartaLocation)
	fromDate, ok := dateParameter(c, "from", today.AddDate(0, 0, -generalRequestHistoryDays))
	if !ok {
		return
	}
	toDate, ok := dateParameter(c, "to", today)
	if !ok {
		return
	}

	requests, err := models.ListGeneralRequestsForApprover(ndsDB, usersDB, hrisDB, username, fromDate, toDate)
	if err != nil {
		log.Printf("listing the General Requests of %q failed: %v", username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the General Requests"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{
		"requests": requests, "from": fromDate, "to": toDate,
	}})
}

// dateParameter reads a YYYY-MM-DD query parameter, or the default when it is empty. Answers 400 and returns false
// when it is not a valid date.
func dateParameter(c *gin.Context, name string, defaultDate time.Time) (string, bool) {
	value := c.Query(name)
	if value == "" {
		return defaultDate.Format("2006-01-02"), true
	}
	if _, err := time.Parse("2006-01-02", value); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": name + " must be a date like 2026-12-30"})
		return "", false
	}
	return value, true
}

// ApproveGeneralRequests godoc
// @Summary Approve General Requests.
// @Description Approves each request on its own (one transaction each) for the signed-in approver and returns a result per request, like NDS: the approver's approve time is set, and the request goes to Proses PO once every approver approved. Each approved request is added to the approval history.
// @Tags Approval General Request
// @Security BearerToken
// @Param Body body GeneralRequestApproveInput true "Ids of the requests to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/general-requests/approve [post]
func ApproveGeneralRequests(c *gin.Context) {
	var input GeneralRequestApproveInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decideGeneralRequests(c, input.IDs, true, "")
}

// RejectGeneralRequest godoc
// @Summary Reject one General Request.
// @Description Like NDS, a request is rejected one at a time: its status becomes Ditolak. The optional reason is saved in the approval history only.
// @Tags Approval General Request
// @Security BearerToken
// @Param Body body GeneralRequestRejectInput true "Id of the request to reject and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/general-requests/reject [post]
func RejectGeneralRequest(c *gin.Context) {
	var input GeneralRequestRejectInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decideGeneralRequests(c, []uint64{input.ID}, false, input.Reason)
}

// decideGeneralRequests approves or rejects each request separately, so one failure does not stop the others, and
// answers 200 with a result per request. Every request that succeeds is added to the approval history.
func decideGeneralRequests(c *gin.Context, ids []uint64, approve bool, reason string) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	username := c.GetString("username") // set by RequireMenuAccess

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []GeneralRequestActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[uint64]bool{}
	for _, id := range ids {
		if alreadyProcessed[id] {
			continue
		}
		alreadyProcessed[id] = true

		number, message, err := models.DecideGeneralRequest(ndsDB, models.GeneralRequestDecision{
			ID: id, Username: username, At: at, Approve: approve,
		})
		result := GeneralRequestActionResult{ID: id, Number: number, Success: err == nil, Message: message}
		if result.Number == "" {
			result.Number = "#" + strconv.FormatUint(id, 10)
		}
		if err != nil {
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("deciding General Request %d by %q failed: %v", id, username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			succeeded = append(succeeded, number)
		}
		results = append(results, result)
	}

	action := models.HistoryActionApprove
	if !approve {
		action = models.HistoryActionReject
	}
	saveApprovalHistory(c, models.GeneralRequestApprovalMenuCode, action, succeeded, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
