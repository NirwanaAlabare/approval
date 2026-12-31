package controllers

import (
	"approval-app/backend/models"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Marketing unlock: the Request Unlock tables of the NDS Approval Center (Buka Kunci Costing / BOM), as the menus
// Costing Unlock and BOM Unlock.

type MarketingUnlockInput struct {
	IDs []int64 `json:"ids" binding:"required,min=1,max=200" example:"12"`
}

// ListCostingUnlockRequests godoc
// @Summary Costings with a waiting unlock request.
// @Description The Request Unlock table of the NDS Approval Center: approved Costings the staff asked to unlock, with the reason, who asked and when. Newest request first. Same keyword, search_by and date filters as the Costing list. Needs the costing-unlock menu.
// @Tags Marketing Unlock
// @Security BearerToken
// @Param keyword query string false "Search text"
// @Param search_by query string false "Columns to search, comma separated" example(number,buyer)
// @Param date_from query string false "From date" example(2026-12-01)
// @Param date_to query string false "To date" example(2026-12-31)
// @Param page query int false "Page, from 1" example(1)
// @Param per_page query int false "Rows per page, max 1000" example(20)
// @Param per_document query bool false "One row per document instead of one per Sales Order"
// @Param sort query string false "newest (default) or oldest request first" example(newest)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/costing-unlocks [get]
func ListCostingUnlockRequests(c *gin.Context) {
	listMarketingDocuments(c, models.CostingApproval, true)
}

// ListBomUnlockRequests godoc
// @Summary BOMs with a waiting unlock request.
// @Description The Request Unlock table of the NDS Approval Center for BOMs, one row per worksheet. Same filters as the Costing unlock requests. Needs the bom-unlock menu.
// @Tags Marketing Unlock
// @Security BearerToken
// @Param keyword query string false "Search text"
// @Param search_by query string false "Columns to search, comma separated" example(number,worksheet)
// @Param date_from query string false "From date" example(2026-12-01)
// @Param date_to query string false "To date" example(2026-12-31)
// @Param page query int false "Page, from 1" example(1)
// @Param per_page query int false "Rows per page, max 1000" example(20)
// @Param per_document query bool false "One row per document instead of one per Sales Order"
// @Param sort query string false "newest (default) or oldest request first" example(newest)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/bom-unlocks [get]
func ListBomUnlockRequests(c *gin.Context) { listMarketingDocuments(c, models.BomApproval, true) }

// UnlockCostings godoc
// @Summary Unlock Costings.
// @Description As the NDS Approval Center does it, in one transaction: the waiting unlock request becomes unlocked (unlock_cost), and the NDS timeline (process_logs) gets "unlocked"; also written to the approval history. The staff can then change the Costing; after they save it, it waits for approval again. Answers a result per Costing.
// @Tags Marketing Unlock
// @Security BearerToken
// @Param Body body MarketingUnlockInput true "Costing ids"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]interface{}
// @Router /approval/costing-unlocks/unlock [post]
func UnlockCostings(c *gin.Context) { unlockMarketingDocuments(c, models.CostingApproval) }

// UnlockBoms godoc
// @Summary Unlock BOMs.
// @Description As the NDS Approval Center does it, in one transaction: the waiting unlock request becomes unlocked (unlock_bom), and the NDS timeline (process_logs) gets "unlocked"; also written to the approval history. Answers a result per BOM.
// @Tags Marketing Unlock
// @Security BearerToken
// @Param Body body MarketingUnlockInput true "BOM ids"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]interface{}
// @Router /approval/bom-unlocks/unlock [post]
func UnlockBoms(c *gin.Context) { unlockMarketingDocuments(c, models.BomApproval) }

func unlockMarketingDocuments(c *gin.Context, kind models.MarketingDocumentKind) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	user := c.MustGet("user").(models.User)

	var input MarketingUnlockInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	now := time.Now().In(jakartaLocation)
	approver := models.MarketingApprover{ID: int64(user.ID), Username: user.Username, Name: user.Name}
	results, err := kind.Unlock(db, input.IDs, approver, now)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("unlock of %s %v by %q failed: %v", kind, input.IDs, user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not be processed because of a server error. Please try again."})
		return
	}

	succeeded := []string{}
	for _, result := range results {
		if result.Success {
			succeeded = append(succeeded, result.Number)
		}
	}
	at := now.Format("2006-01-02 15:04:05")
	saveApprovalHistory(c, kind.UnlockMenuCode, models.HistoryActionUnlock, succeeded, "", at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
