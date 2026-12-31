package controllers

import (
	"approval-app/backend/models"
	"log"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Marketing approval: Approval Costing and Approval BOM of the NDS Approval Center (database nds).

type MarketingDecideInput struct {
	IDs []int64 `json:"ids" binding:"required,min=1,max=200" example:"12"`
	// approve, return (Return to Staff) or cancel.
	Action string `json:"action" binding:"required,oneof=approve return cancel" example:"approve"`
	// Required for return and cancel; written to the NDS timeline (process_logs) and the approval history.
	Note string `json:"note" binding:"max=1000" example:"Price is not final yet"`
	// seen_at of the list the approver decided from: a document changed after it is skipped.
	SeenAt string `json:"seen_at" example:"2026-12-28 14:05:00"`
}

var datePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
var dateTimePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$`)

// ListCostingsForApproval godoc
// @Summary Costings of the NDS Approval Center.
// @Description One row per active Sales Order, newest first, with the number of Costings per status. Filters: status (awaiting, return, cancel, approved, unlocked; empty = all), keyword with search_by (number, worksheet, buyer, brand, style; comma separated, empty = all), date_from and date_to (both or none, YYYY-MM-DD, Costing date). Needs the costing-approval menu.
// @Tags Marketing Approval
// @Security BearerToken
// @Param status query string false "Status" example(awaiting)
// @Param keyword query string false "Search text"
// @Param search_by query string false "Columns to search, comma separated" example(number,buyer)
// @Param date_from query string false "From date" example(2026-12-01)
// @Param date_to query string false "To date" example(2026-12-31)
// @Param page query int false "Page, from 1" example(1)
// @Param per_page query int false "Rows per page, max 1000" example(20)
// @Param per_document query bool false "One row per document instead of one per Sales Order"
// @Param sort query string false "newest (default) or oldest" example(newest)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/costings [get]
func ListCostingsForApproval(c *gin.Context) {
	listMarketingDocuments(c, models.CostingApproval, false)
}

// ListBomsForApproval godoc
// @Summary BOMs of the NDS Approval Center.
// @Description One row per worksheet, newest first, with the number of BOMs per status. Same filters as the Costing list (the date is the BOM date). Needs the bom-approval menu.
// @Tags Marketing Approval
// @Security BearerToken
// @Param status query string false "Status" example(awaiting)
// @Param keyword query string false "Search text"
// @Param search_by query string false "Columns to search, comma separated" example(number,worksheet)
// @Param date_from query string false "From date" example(2026-12-01)
// @Param date_to query string false "To date" example(2026-12-31)
// @Param page query int false "Page, from 1" example(1)
// @Param per_page query int false "Rows per page, max 1000" example(20)
// @Param per_document query bool false "One row per document instead of one per Sales Order"
// @Param sort query string false "newest (default) or oldest" example(newest)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Router /approval/boms [get]
func ListBomsForApproval(c *gin.Context) { listMarketingDocuments(c, models.BomApproval, false) }

// DecideCostings godoc
// @Summary Approve, Return to Staff or Cancel Costings.
// @Description As the NDS Approval Center does it, in one transaction: only Awaiting Approval Costings are processed; a Costing with an active Sales Order cannot be cancelled. Written to costings and the NDS timeline (process_logs), and to the approval history. Answers a result per Costing.
// @Tags Marketing Approval
// @Security BearerToken
// @Param Body body MarketingDecideInput true "Costing ids, action, note (required for return and cancel) and seen_at of the list"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]interface{}
// @Router /approval/costings/decide [post]
func DecideCostings(c *gin.Context) { decideMarketingDocuments(c, models.CostingApproval) }

// DecideBoms godoc
// @Summary Approve, Return to Staff or Cancel BOMs.
// @Description As the NDS Approval Center does it, in one transaction: only Awaiting Approval BOMs are processed; a BOM is approved only when its Costing is Approved and every material has an item and cons; a BOM whose materials are ordered (PO) cannot be cancelled. Written to bom and the NDS timeline (process_logs), and to the approval history. Answers a result per BOM.
// @Tags Marketing Approval
// @Security BearerToken
// @Param Body body MarketingDecideInput true "BOM ids, action, note (required for return and cancel) and seen_at of the list"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]interface{}
// @Router /approval/boms/decide [post]
func DecideBoms(c *gin.Context) { decideMarketingDocuments(c, models.BomApproval) }

// GetCostingTimeline godoc
// @Summary Timeline of a Costing.
// @Description The NDS timeline (process_logs) of the Costing, its BOMs and SOs, oldest first.
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "Costing id"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/costings/{id}/timeline [get]
// @Router /approval/costing-unlocks/{id}/timeline [get]
func GetCostingTimeline(c *gin.Context) { marketingTimeline(c, models.CostingApproval) }

// GetBomTimeline godoc
// @Summary Timeline of the Costing of a BOM.
// @Description The NDS timeline (process_logs) of the Costing the BOM belongs to, as the NDS Approval Center shows it for a BOM row.
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "BOM id"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/boms/{id}/timeline [get]
// @Router /approval/bom-unlocks/{id}/timeline [get]
func GetBomTimeline(c *gin.Context) { marketingTimeline(c, models.BomApproval) }

// listMarketingDocuments answers one page of the Approval table, or of the Request Unlock table when unlockRequests
// is true (status is then not used).
func listMarketingDocuments(c *gin.Context, kind models.MarketingDocumentKind, unlockRequests bool) {
	db := c.MustGet("db_marketing").(*gorm.DB)

	filter := models.MarketingListFilter{
		Status:         strings.TrimSpace(c.Query("status")),
		Keyword:        strings.TrimSpace(c.Query("keyword")),
		Page:           1,
		PerPage:        20,
		PerDocument:    c.Query("per_document") == "true",
		UnlockRequests: unlockRequests,
	}
	switch sort := strings.TrimSpace(c.DefaultQuery("sort", "newest")); sort {
	case "newest":
	case "oldest":
		filter.OldestFirst = true
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "sort must be newest or oldest"})
		return
	}
	if !unlockRequests && filter.Status != "" && !slices.Contains(models.MarketingStatuses, filter.Status) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown status: " + filter.Status})
		return
	}
	for _, column := range strings.Split(c.Query("search_by"), ",") {
		if column = strings.TrimSpace(column); column == "" {
			continue
		}
		if _, known := models.MarketingSearchColumns[column]; !known {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown search_by column: " + column})
			return
		}
		filter.SearchBy = append(filter.SearchBy, column)
	}
	dateFrom, dateTo := strings.TrimSpace(c.Query("date_from")), strings.TrimSpace(c.Query("date_to"))
	if dateFrom != "" || dateTo != "" {
		if !datePattern.MatchString(dateFrom) || !datePattern.MatchString(dateTo) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "date_from and date_to must both be YYYY-MM-DD"})
			return
		}
		filter.DateFrom, filter.DateTo = dateFrom, dateTo
	}
	if page, err := strconv.Atoi(c.DefaultQuery("page", "1")); err == nil && page > 0 {
		filter.Page = page
	}
	if perPage, err := strconv.Atoi(c.DefaultQuery("per_page", "20")); err == nil && perPage > 0 && perPage <= 1000 {
		filter.PerPage = perPage
	}

	now := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	page, err := kind.ListDocuments(db, filter, now)
	if err != nil {
		log.Printf("listing %s failed: %v", kind, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load " + kind.PluralName})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": page})
}

func decideMarketingDocuments(c *gin.Context, kind models.MarketingDocumentKind) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	user := c.MustGet("user").(models.User)

	var input MarketingDecideInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	input.SeenAt = strings.TrimSpace(input.SeenAt)
	if input.SeenAt != "" && !dateTimePattern.MatchString(input.SeenAt) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "seen_at must be YYYY-MM-DD HH:MM:SS"})
		return
	}

	now := time.Now().In(jakartaLocation)
	approver := models.MarketingApprover{ID: int64(user.ID), Username: user.Username, Name: user.Name}
	results, err := kind.Decide(db, input.IDs, input.Action, input.Note, input.SeenAt, approver, now)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("%s of %s %v by %q failed: %v", input.Action, kind, input.IDs, user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not be processed because of a server error. Please try again."})
		return
	}

	succeeded := []string{}
	for _, result := range results {
		if result.Success {
			succeeded = append(succeeded, result.Number)
		}
	}
	note := ""
	if input.Action != models.MarketingActionApprove {
		note = input.Note
	}
	saveApprovalHistory(c, kind.MenuCode, input.Action, succeeded, note, now.Format("2006-01-02 15:04:05"))

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}

func marketingTimeline(c *gin.Context, kind models.MarketingDocumentKind) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	ndsDB := c.MustGet("db_nds").(*gorm.DB)

	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid id"})
		return
	}
	costingID := id
	if kind.ID == models.BomApproval.ID {
		var bomCostingID *int64
		if err := db.Raw(`SELECT costing_id FROM bom WHERE id = ?`, id).Scan(&bomCostingID).Error; err != nil {
			log.Printf("reading the costing of BOM %d failed: %v", id, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the timeline"})
			return
		}
		if bomCostingID == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "BOM not found"})
			return
		}
		costingID = *bomCostingID
	}

	number, entries, err := models.CostingTimeline(db, ndsDB, costingID)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusNotFound, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("reading the timeline of costing %d failed: %v", costingID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the timeline"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{"costing_no": number, "timeline": entries}})
}
