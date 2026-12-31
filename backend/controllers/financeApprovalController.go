package controllers

import (
	"approval-app/backend/middlewares"
	"approval-app/backend/models"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type FinanceActionInput struct {
	Numbers []string `json:"numbers" binding:"required,min=1,max=200,dive,required" example:"BM/NAG/1226/00012"`
}

type FinanceCancelInput struct {
	Numbers []string `json:"numbers" binding:"required,min=1,max=200,dive,required" example:"BM/NAG/1226/00012"`
	// Optional, saved in the approval history with every document cancelled in this request.
	Reason string `json:"reason" binding:"max=500" example:"Wrong account, will be made again"`
}

type FinanceActionResult struct {
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
}

// RequireFinanceMenuAccess finds the finance approval of the {kind} path parameter (404 when there is none) and
// lets the request through only for users with its menu turned on in User Role.
func RequireFinanceMenuAccess(c *gin.Context) {
	kind, found := models.FindFinanceApprovalKind(c.Param("kind"))
	if !found {
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "Unknown finance approval " + c.Param("kind")})
		return
	}
	c.Set("finance_kind", kind)
	middlewares.RequireMenuAccess(kind.MenuCode)(c)
}

// ListFinanceDocumentsForApproval godoc
// @Summary List the finance documents waiting for approval.
// @Description The documents of one finance approval (kind = its menu code, e.g. incoming-bank) waiting for approval, the one waiting longest first, as the ap_dev page lists them. Needs that menu turned on in User Role.
// @Tags Approval Finance
// @Security BearerToken
// @Param kind path string true "Menu code of the finance approval" example(incoming-bank)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 403 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/finance/{kind} [get]
func ListFinanceDocumentsForApproval(c *gin.Context) {
	kind := c.MustGet("finance_kind").(models.FinanceApprovalKind)
	db := c.MustGet("db_signalbit").(*gorm.DB)

	documents, err := kind.ListWaiting(db)
	if err != nil {
		log.Printf("listing the %s documents failed: %v", kind.MenuCode, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the " + kind.Name + " documents"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": documents})
}

// GetFinanceDocumentDetail godoc
// @Summary One finance document with its lines.
// @Description The header facts and lines of one document of a finance approval, like the detail of the ap_dev page. number is a query parameter because it contains slashes.
// @Tags Approval Finance
// @Security BearerToken
// @Param kind path string true "Menu code of the finance approval" example(incoming-bank)
// @Param number query string true "Document number, as the list gives it" example(BM/NAG/1226/00012)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/finance/{kind}/detail [get]
func GetFinanceDocumentDetail(c *gin.Context) {
	kind := c.MustGet("finance_kind").(models.FinanceApprovalKind)
	db := c.MustGet("db_signalbit").(*gorm.DB)

	number := strings.TrimSpace(c.Query("number"))
	if number == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "number is required"})
		return
	}

	detail, err := kind.Detail(db, number)
	if actionError, ok := models.IsActionError(err); ok {
		c.JSON(http.StatusNotFound, gin.H{"error": actionError.Message})
		return
	}
	if err != nil {
		log.Printf("reading %s %q failed: %v", kind.MenuCode, number, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the " + kind.Name + " details"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": detail})
}

// ApproveFinanceDocuments godoc
// @Summary Approve finance documents.
// @Description Approves each document on its own (one transaction each), with the same rules and updates as the ap_dev page, and returns a result per document. Each approved document is added to the approval history (approval database).
// @Tags Approval Finance
// @Security BearerToken
// @Param kind path string true "Menu code of the finance approval" example(incoming-bank)
// @Param Body body FinanceActionInput true "Document numbers to approve (max 200)"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/finance/{kind}/approve [post]
func ApproveFinanceDocuments(c *gin.Context) {
	runForEachFinanceDocument(c, models.HistoryActionApprove)
}

// CancelFinanceDocuments godoc
// @Summary Cancel finance documents.
// @Description Cancels each document on its own (one transaction each), with the same rules and updates as the ap_dev page, and returns a result per document. Each cancelled document is added to the approval history with the optional reason.
// @Tags Approval Finance
// @Security BearerToken
// @Param kind path string true "Menu code of the finance approval" example(incoming-bank)
// @Param Body body FinanceCancelInput true "Document numbers to cancel (max 200) and an optional reason"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /approval/finance/{kind}/cancel [post]
func CancelFinanceDocuments(c *gin.Context) {
	runForEachFinanceDocument(c, models.HistoryActionCancel)
}

// runForEachFinanceDocument approves or cancels (action) each document separately, so one failure does not stop the
// others (like the PHP pages, which sent one request per document), and answers 200 with a result per document.
func runForEachFinanceDocument(c *gin.Context, action string) {
	kind := c.MustGet("finance_kind").(models.FinanceApprovalKind)
	db := c.MustGet("db_signalbit").(*gorm.DB)
	username := c.GetString("username") // set by RequireMenuAccess

	// Approve sends no reason; the cancel input is the same plus the optional reason.
	var input FinanceCancelInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	run, successMessage, reason := kind.Approve, "Approved", ""
	if action == models.HistoryActionCancel {
		if kind.Cancel == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": kind.Name + " cannot be cancelled in this menu"})
			return
		}
		run, successMessage, reason = kind.Cancel, "Cancelled", input.Reason
	}

	at := time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05")
	results := []FinanceActionResult{}
	succeeded := []string{}
	alreadyProcessed := map[string]bool{}
	for _, number := range input.Numbers {
		number = strings.TrimSpace(number)
		if number == "" || alreadyProcessed[number] {
			continue
		}
		alreadyProcessed[number] = true

		result := FinanceActionResult{Number: number, Success: true, Message: successMessage}
		if err := run(db, number, username, at); err != nil {
			result.Success = false
			if actionError, ok := models.IsActionError(err); ok {
				result.Message = actionError.Message
			} else {
				log.Printf("%s %s %q by %q failed: %v", action, kind.MenuCode, number, username, err)
				result.Message = "Could not be processed because of a server error. Please try again."
			}
		} else {
			succeeded = append(succeeded, number)
		}
		results = append(results, result)
	}
	historyNumbers := make([]string, len(succeeded))
	for i, number := range succeeded {
		historyNumbers[i] = models.HistoryNumber(number)
	}
	saveApprovalHistory(c, kind.MenuCode, action, historyNumbers, reason, at)

	c.JSON(http.StatusOK, gin.H{
		"message":       "done",
		"success_count": len(succeeded),
		"failed_count":  len(results) - len(succeeded),
		"data":          results,
	})
}
