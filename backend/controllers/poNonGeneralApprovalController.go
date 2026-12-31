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

type PoNonGeneralDecideInput struct {
	IDs []uint64 `json:"ids" binding:"required,min=1,max=100,dive,required" example:"12"`
}

type PoNonGeneralCancelInput struct {
	IDs []uint64 `json:"ids" binding:"required,min=1,max=100,dive,required" example:"12"`
	// Optional, saved only in the approval history (NDS sends no note with a Cancel).
	Reason string `json:"reason" binding:"max=500" example:"Supplier cannot deliver"`
}

type PoNonGeneralActionResult struct {
	ID      uint64 `json:"id"`
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
	// The new status of the PO when it succeeded.
	Status string `json:"status,omitempty"`
	// true when Signalbit was changed too (sent, cancelled or set back to Waiting).
	SignalbitChanged bool `json:"signalbit_changed"`
}

// ListPoNonGeneralManagerApprovals godoc
// @Summary List the PO Non General approval page of the Manager.
// @Description Like the NDS page PO Non General - Approval Manager: every PO waiting for the Manager, the Approved POs with a waiting Request Unlock (when NDS has the unlock_po table), and the newest 100 Approved and Cancelled POs with their totals, each with rows, other costs, totals and history. Needs the po-non-general-approval-manager menu turned on in User Role.
// @Tags Approval PO Non General
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/po-non-general/manager [get]
func ListPoNonGeneralManagerApprovals(c *gin.Context) {
	listPoNonGeneralApprovals(c, models.PoNonGeneralManagerStage)
}

// ListPoNonGeneralDirectorApprovals godoc
// @Summary List the PO Non General approval page of the Director.
// @Description Like the NDS page PO Non General - Approval Director: every PO waiting for the Director (approved by a Manager), and the newest 100 Approved and Cancelled POs with their totals. Needs the po-non-general-approval-director menu turned on in User Role.
// @Tags Approval PO Non General
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/po-non-general/director [get]
func ListPoNonGeneralDirectorApprovals(c *gin.Context) {
	listPoNonGeneralApprovals(c, models.PoNonGeneralDirectorStage)
}

func listPoNonGeneralApprovals(c *gin.Context, stage models.PoNonGeneralStage) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	usersDB := c.MustGet("db_nds").(*gorm.DB)
	user := c.MustGet("user").(models.User) // set by RequireMenuAccess

	page, err := models.ListPoNonGeneralForApproval(ndsDB, usersDB, stage)
	if err != nil {
		log.Printf("listing the PO Non General approvals for the %s (%q) failed: %v", stage.Name, user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the POs"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": page})
}

// ApprovePoNonGeneralsAsManager godoc
// @Summary Approve PO Non General as Manager.
// @Description Approves each PO on its own (one transaction each) and returns a result per PO, like NDS: a PO that still waits for the Manager gets the Manager's id and time (so it waits for the Director) and a line in process_logs. Each approved PO is added to the approval history.
// @Tags Approval PO Non General
// @Security BearerToken
// @Param Body body PoNonGeneralDecideInput true "Ids of the POs to approve (max 100)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-non-general/manager/approve [post]
func ApprovePoNonGeneralsAsManager(c *gin.Context) {
	decidePoNonGeneralIDs(c, models.PoNonGeneralManagerStage, models.PoNonGeneralApprove)
}

// ApprovePoNonGeneralsAsDirector godoc
// @Summary Approve PO Non General as Director.
// @Description Approves each PO on its own and returns a result per PO, like NDS: a PO that still waits for the Director becomes Approved with the Director's id and time, and a line in process_logs. When the NDS switch General Tools > Sinkron Signalbit > PO Non General is ON, the PO is also sent to Signalbit (po_header, po_item, other costs; updated in place when it was sent before); if that fails, nothing changes. Each approved PO is added to the approval history.
// @Tags Approval PO Non General
// @Security BearerToken
// @Param Body body PoNonGeneralDecideInput true "Ids of the POs to approve (max 100)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-non-general/director/approve [post]
func ApprovePoNonGeneralsAsDirector(c *gin.Context) {
	decidePoNonGeneralIDs(c, models.PoNonGeneralDirectorStage, models.PoNonGeneralApprove)
}

// CancelPoNonGeneralsAsManager godoc
// @Summary Cancel PO Non General as Manager.
// @Description Cancels each PO that still waits for the Manager, like NDS: status cancel and a line in process_logs; a PO whose goods the warehouse started receiving is not cancelled. A PO already in Signalbit gets its rows cancelled there too. The optional reason is saved in the approval history only.
// @Tags Approval PO Non General
// @Security BearerToken
// @Param Body body PoNonGeneralCancelInput true "Ids of the POs to cancel (max 100) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-non-general/manager/cancel [post]
func CancelPoNonGeneralsAsManager(c *gin.Context) {
	cancelPoNonGenerals(c, models.PoNonGeneralManagerStage)
}

// CancelPoNonGeneralsAsDirector godoc
// @Summary Cancel PO Non General as Director.
// @Description Cancels each PO that still waits for the Director, like NDS (see the Manager cancel). The optional reason is saved in the approval history only.
// @Tags Approval PO Non General
// @Security BearerToken
// @Param Body body PoNonGeneralCancelInput true "Ids of the POs to cancel (max 100) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-non-general/director/cancel [post]
func CancelPoNonGeneralsAsDirector(c *gin.Context) {
	cancelPoNonGenerals(c, models.PoNonGeneralDirectorStage)
}

// UnlockPoNonGeneralsAsManager godoc
// @Summary Unlock Approved PO Non General (Request Unlock).
// @Description Like NDS, the Manager decides a waiting Request Unlock of an Approved PO: the request is closed, the PO goes back to its maker (Return to Staff) with its approvals removed and its revision number up, and a line goes to process_logs with the reason of the request. In Signalbit the PO goes back to Waiting. Not possible when the warehouse received goods of the PO, or when NDS has no unlock_po table.
// @Tags Approval PO Non General
// @Security BearerToken
// @Param Body body PoNonGeneralDecideInput true "Ids of the POs to unlock (max 100)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-non-general/manager/unlock [post]
func UnlockPoNonGeneralsAsManager(c *gin.Context) {
	decidePoNonGeneralIDs(c, models.PoNonGeneralManagerStage, models.PoNonGeneralUnlock)
}

func decidePoNonGeneralIDs(c *gin.Context, stage models.PoNonGeneralStage, action string) {
	var input PoNonGeneralDecideInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decidePoNonGenerals(c, stage, action, input.IDs, "")
}

func cancelPoNonGenerals(c *gin.Context, stage models.PoNonGeneralStage) {
	var input PoNonGeneralCancelInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decidePoNonGenerals(c, stage, models.PoNonGeneralCancel, input.IDs, input.Reason)
}

// poNonGeneralHistoryActions maps the actions to the approval history.
var poNonGeneralHistoryActions = map[string]string{
	models.PoNonGeneralApprove: models.HistoryActionApprove,
	models.PoNonGeneralCancel:  models.HistoryActionCancel,
	models.PoNonGeneralUnlock:  models.HistoryActionUnlock,
}

// decidePoNonGenerals decides each PO separately, so one failure does not stop the others (like NDS), and answers
// 200 with a result per PO. Every PO that succeeds is added to the approval history.
func decidePoNonGenerals(c *gin.Context, stage models.PoNonGeneralStage, action string, ids []uint64, reason string) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	usersDB := c.MustGet("db_nds").(*gorm.DB)
	signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)
	user := c.MustGet("user").(models.User) // set by RequireMenuAccess

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []PoNonGeneralActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[uint64]bool{}
	for _, id := range ids {
		if alreadyProcessed[id] {
			continue
		}
		alreadyProcessed[id] = true

		outcome, err := models.DecidePoNonGeneral(ndsDB, usersDB, signalBitDB, models.PoNonGeneralDecision{
			ID: id, Stage: stage, Action: action, UserID: uint64(user.ID), Username: user.Username, At: at,
		})
		result := PoNonGeneralActionResult{ID: id, Number: outcome.Number, Success: err == nil}
		if result.Number == "" {
			result.Number = "#" + strconv.FormatUint(id, 10)
		}
		if err != nil {
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("PO Non General %d %s as %s by %q failed: %v", id, action, stage.Name, user.Username, err)
				result.Message = "PO " + result.Number + " was not processed because of a server error (nothing " +
					"was changed). Please try again; if it still fails, contact IT with the PO number."
			}
		} else {
			result.Message, result.Status, result.SignalbitChanged = outcome.Message, outcome.Status, outcome.SignalbitChanged
			succeeded = append(succeeded, outcome.Number)
		}
		results = append(results, result)
	}

	saveApprovalHistory(c, stage.MenuCode, poNonGeneralHistoryActions[action], succeeded, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
