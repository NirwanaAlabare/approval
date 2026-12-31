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

type PoGeneralApproveInput struct {
	IDs []uint64 `json:"ids" binding:"required,min=1,max=200,dive,required" example:"5"`
}

type PoGeneralReturnInput struct {
	ID uint64 `json:"id" binding:"required" example:"5"`
	// Optional, saved only in the approval history (NDS has no column for it).
	Reason string `json:"reason" binding:"max=500" example:"Please fix the price of row 2"`
}

type PoGeneralActionResult struct {
	ID      uint64 `json:"id"`
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
	// The new status of the PO when it succeeded.
	Status           string `json:"status,omitempty"`
	SavedInSignalbit bool   `json:"saved_in_signalbit"`
}

// ListPoGeneralManagerApprovals godoc
// @Summary List the PO Generals waiting for the Manager.
// @Description Like the NDS page Approval PO General - Manager: every PO with status Awaiting Manager, and the POs the signed-in user approved as Manager (the newest 100), with their rows, totals and approvals. Needs the po-general-approval-manager menu turned on in User Role.
// @Tags Approval PO General
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/po-general/manager [get]
func ListPoGeneralManagerApprovals(c *gin.Context) {
	listPoGeneralApprovals(c, models.PoGeneralManagerStage)
}

// ListPoGeneralDirectorApprovals godoc
// @Summary List the PO Generals waiting for the Director.
// @Description Like the NDS page Approval PO General - Director: every PO with status Awaiting Director (already approved by a Manager), and the POs the signed-in user approved as Director (the newest 100). Needs the po-general-approval-director menu turned on in User Role.
// @Tags Approval PO General
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/po-general/director [get]
func ListPoGeneralDirectorApprovals(c *gin.Context) {
	listPoGeneralApprovals(c, models.PoGeneralDirectorStage)
}

func listPoGeneralApprovals(c *gin.Context, stage models.PoGeneralStage) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	usersDB := c.MustGet("db_nds").(*gorm.DB)
	signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)
	user := c.MustGet("user").(models.User) // set by RequireMenuAccess

	page, err := models.ListPoGeneralForApproval(ndsDB, usersDB, signalBitDB, stage, uint64(user.ID))
	if err != nil {
		log.Printf("listing the PO Generals for the %s (%q) failed: %v", stage.Name, user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the PO Generals"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": page})
}

// ApprovePoGeneralsAsManager godoc
// @Summary Approve PO Generals as Manager.
// @Description Approves each PO on its own (one transaction each) and returns a result per PO, like NDS: a PO that still waits for the Manager goes to Awaiting Director with the Manager's id and time. Each approved PO is added to the approval history.
// @Tags Approval PO General
// @Security BearerToken
// @Param Body body PoGeneralApproveInput true "Ids of the POs to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-general/manager/approve [post]
func ApprovePoGeneralsAsManager(c *gin.Context) {
	approvePoGenerals(c, models.PoGeneralManagerStage)
}

// ApprovePoGeneralsAsDirector godoc
// @Summary Approve PO Generals as Director.
// @Description Approves each PO on its own and returns a result per PO, like NDS: a PO that still waits for the Director becomes Approved with the Director's id and time. When the NDS switch General Tools > Sinkron Signalbit > PO General is ON, the PO is also written to Signalbit (reqnon, po_header, po_item, other costs, payment terms); if that fails the PO stays Awaiting Director. Each approved PO is added to the approval history.
// @Tags Approval PO General
// @Security BearerToken
// @Param Body body PoGeneralApproveInput true "Ids of the POs to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-general/director/approve [post]
func ApprovePoGeneralsAsDirector(c *gin.Context) {
	approvePoGenerals(c, models.PoGeneralDirectorStage)
}

// ReturnPoGeneralAsManager godoc
// @Summary Return one PO General as Manager.
// @Description Like NDS, a PO is returned one at a time: its status becomes Returned so its maker can fix it and submit it again. The optional reason is saved in the approval history only.
// @Tags Approval PO General
// @Security BearerToken
// @Param Body body PoGeneralReturnInput true "Id of the PO to return and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-general/manager/return [post]
func ReturnPoGeneralAsManager(c *gin.Context) {
	returnPoGeneral(c, models.PoGeneralManagerStage)
}

// ReturnPoGeneralAsDirector godoc
// @Summary Return one PO General as Director.
// @Description Like NDS, a PO is returned one at a time: its status becomes Returned so its maker can fix it and submit it again. The optional reason is saved in the approval history only.
// @Tags Approval PO General
// @Security BearerToken
// @Param Body body PoGeneralReturnInput true "Id of the PO to return and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/po-general/director/return [post]
func ReturnPoGeneralAsDirector(c *gin.Context) {
	returnPoGeneral(c, models.PoGeneralDirectorStage)
}

func approvePoGenerals(c *gin.Context, stage models.PoGeneralStage) {
	var input PoGeneralApproveInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decidePoGenerals(c, stage, input.IDs, true, "")
}

func returnPoGeneral(c *gin.Context, stage models.PoGeneralStage) {
	var input PoGeneralReturnInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	decidePoGenerals(c, stage, []uint64{input.ID}, false, input.Reason)
}

// decidePoGenerals approves or returns each PO separately, so one failure does not stop the others (NDS sends them
// one by one too), and answers 200 with a result per PO. Every PO that succeeds is added to the approval history.
func decidePoGenerals(c *gin.Context, stage models.PoGeneralStage, ids []uint64, approve bool, reason string) {
	ndsDB := c.MustGet("db_marketing").(*gorm.DB)
	usersDB := c.MustGet("db_nds").(*gorm.DB)
	signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)
	user := c.MustGet("user").(models.User) // set by RequireMenuAccess

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []PoGeneralActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[uint64]bool{}
	for _, id := range ids {
		if alreadyProcessed[id] {
			continue
		}
		alreadyProcessed[id] = true

		outcome, err := models.DecidePoGeneral(ndsDB, usersDB, signalBitDB, models.PoGeneralDecision{
			ID: id, Stage: stage, UserID: uint64(user.ID), At: at, Approve: approve,
		})
		result := PoGeneralActionResult{ID: id, Number: outcome.Number, Success: err == nil}
		if result.Number == "" {
			result.Number = "#" + strconv.FormatUint(id, 10)
		}
		if err != nil {
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("deciding PO General %d as %s by %q failed: %v", id, stage.Name, user.Username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			result.Message, result.Status, result.SavedInSignalbit = outcome.Message, outcome.Status, outcome.SavedInSignalbit
			succeeded = append(succeeded, outcome.Number)
		}
		results = append(results, result)
	}

	action := models.HistoryActionApprove
	if !approve {
		action = models.HistoryActionReturn
	}
	saveApprovalHistory(c, stage.MenuCode, action, succeeded, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
