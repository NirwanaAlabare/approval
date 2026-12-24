package controllers

import (
	"approval-app/backend/models"
	"log"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// saveApprovalHistory adds the documents approved or cancelled in one request to the approval history,
// for any type of approval. Use it after RequireSignalBitMenuAccess (it reads "user"). The approve or
// cancel itself already succeeded, so a failure here is only logged.
func saveApprovalHistory(c *gin.Context, approvalType, action string, documentNumbers []string, reason, at string) {
	if len(documentNumbers) == 0 {
		return
	}
	db := c.MustGet("db").(*gorm.DB)
	user := c.MustGet("user").(models.User)

	var optionalReason *string
	if reason = strings.TrimSpace(reason); reason != "" {
		optionalReason = &reason
	}

	rows := make([]models.ApprovalHistory, 0, len(documentNumbers))
	for _, documentNumber := range documentNumbers {
		rows = append(rows, models.ApprovalHistory{
			ApprovalType:   approvalType,
			DocumentNumber: documentNumber,
			Action:         action,
			Reason:         optionalReason,
			UserID:         uint64(user.ID),
			Username:       user.Username,
			CreatedAt:      at,
		})
	}
	if err := models.SaveApprovalHistory(db, rows); err != nil {
		log.Printf("saving the approval history failed (%s %s %v by %q at %s): %v",
			approvalType, action, documentNumbers, user.Username, at, err)
	}
}
