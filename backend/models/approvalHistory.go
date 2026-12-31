package models

import "gorm.io/gorm"

// Actions saved in the approval history. Marketing also saves "return" (Return to Staff).
const (
	HistoryActionApprove = "approve"
	HistoryActionCancel  = "cancel"
	// Marketing Unlock: an approved Costing / BOM opened so the staff can change it.
	HistoryActionUnlock = "unlock"
	// General Request: one approver rejected the request.
	HistoryActionReject = "reject"
	// PO General: the Manager or Director sent the PO back to its maker (Returned).
	HistoryActionReturn = "return"
)

// ApprovalHistory is one approve or cancel of one document, for any type of approval
// (table approval_histories in the approval database).
type ApprovalHistory struct {
	ID             uint64 `gorm:"primaryKey"`
	ApprovalType   string // e.g. "payment-voucher-list" or "payment-list-second"
	DocumentNumber string
	Action         string  // one of the HistoryAction constants
	Reason         *string // optional
	UserID         uint64
	Username       string
	CreatedAt      string `gorm:"column:created_at"` // "YYYY-MM-DD HH:MM:SS", Asia/Jakarta
}

func (ApprovalHistory) TableName() string { return "approval_histories" }

// SaveApprovalHistory adds the rows to the approval history.
func SaveApprovalHistory(db *gorm.DB, rows []ApprovalHistory) error {
	if len(rows) == 0 {
		return nil
	}
	return db.Create(&rows).Error
}
