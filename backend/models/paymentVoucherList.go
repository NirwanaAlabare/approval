package models

import (
	"errors"
	"sort"

	"gorm.io/gorm"
)

// Payment Voucher List (PVL) lives in the SignalBit database.
// Ported from ap_dev/module/AP/approve-payment-voucher-list.php and the files it calls
// (ajx_approve-payment-voucher-list.php, get_data_payment_voucher_list_det.php,
// approve_payment_voucher_list.php, cancel_payment_voucher_list.php, pv_data_functions.php).

const (
	PaymentVoucherListStatusDraft    = "Draft"
	PaymentVoucherListStatusApproved = "APPROVED"
	PaymentVoucherListStatusCancel   = "Cancel"

	// Menu in SignalBit useraccess/menurole that allows approving and cancelling PVLs.
	PaymentVoucherListApprovalMenu = "Approval Payment Voucher List"
)

// ActionError is a problem the approver should read as-is, e.g. "status is not Draft".
// Any other error is a server failure.
type ActionError struct {
	Message string
}

func (e ActionError) Error() string { return e.Message }

var ErrPaymentVoucherListNotFound = ActionError{Message: "Payment Voucher List not found"}

// CurrencyTotal is the sum of payment voucher totals in one currency.
type CurrencyTotal struct {
	Currency string  `json:"currency"`
	Total    float64 `json:"total"`
}

// PaymentVoucherList is one row of the approval list (a PVL header).
type PaymentVoucherList struct {
	PlNumber    string  `json:"pl_number"`
	PlDate      *string `json:"pl_date"` // YYYY-MM-DD
	Description string  `json:"description"`
	PvCount     int     `json:"pv_count"` // payment vouchers in this list that are not cancelled
	CreatedBy   string  `json:"created_by"`
	CreatedDate *string `json:"created_date"` // YYYY-MM-DD HH:MM:SS

	// Per currency, sorted by currency. Filled from the rows after the header query.
	Totals []CurrencyTotal `json:"totals" gorm:"-"`
}

// PaymentVoucherListOverview is the short summary for the navbar badge and the dashboard.
type PaymentVoucherListOverview struct {
	WaitingCount        int     `json:"waiting_count"`
	PaymentVoucherCount int     `json:"payment_voucher_count"`
	OldestPlNumber      string  `json:"oldest_pl_number"`
	OldestCreatedDate   *string `json:"oldest_created_date"`
}

// PaymentVoucherInList is one payment voucher inside a PVL (a PVL detail row).
type PaymentVoucherInList struct {
	TypePv      string  `json:"type_pv"` // Regular, Biaya, SaldoAwal, CBD, DP, Installment
	PvNumber    string  `json:"pv_number"`
	PvDate      *string `json:"pv_date"` // YYYY-MM-DD
	Supplier    string  `json:"supplier"`
	Currency    string  `json:"currency"`
	Total       float64 `json:"total"`
	Description string  `json:"description"`
}

// ListPaymentVoucherListsWaitingForApproval returns every PVL with status Draft, oldest first.
func ListPaymentVoucherListsWaitingForApproval(db *gorm.DB) ([]PaymentVoucherList, error) {
	lists := []PaymentVoucherList{}
	err := db.Raw(`
		SELECT h.pl_number,
			DATE_FORMAT(h.pl_date, '%Y-%m-%d') AS pl_date,
			COALESCE(h.deskripsi, '') AS description,
			(SELECT COUNT(*) FROM pv_payment_voucher_list_det d
				WHERE d.pl_number = h.pl_number AND d.status != ?) AS pv_count,
			COALESCE(h.created_by, '') AS created_by,
			DATE_FORMAT(h.created_date, '%Y-%m-%d %H:%i:%s') AS created_date
		FROM pv_payment_voucher_list_h h
		WHERE h.status = ?
		ORDER BY h.created_date ASC`,
		PaymentVoucherListStatusCancel, PaymentVoucherListStatusDraft,
	).Scan(&lists).Error
	if err != nil {
		return nil, err
	}
	return lists, attachTotals(db, lists)
}

// GetPaymentVoucherListOverview counts the Draft PVLs waiting for approval.
func GetPaymentVoucherListOverview(db *gorm.DB) (PaymentVoucherListOverview, error) {
	overview := PaymentVoucherListOverview{}
	err := db.Raw(`
		SELECT COUNT(*) AS waiting_count,
			COALESCE((SELECT COUNT(*) FROM pv_payment_voucher_list_det d
				INNER JOIN pv_payment_voucher_list_h h ON h.pl_number = d.pl_number
				WHERE h.status = ? AND d.status != ?), 0) AS payment_voucher_count
		FROM pv_payment_voucher_list_h
		WHERE status = ?`,
		PaymentVoucherListStatusDraft, PaymentVoucherListStatusCancel, PaymentVoucherListStatusDraft,
	).Scan(&overview).Error
	if err != nil || overview.WaitingCount == 0 {
		return overview, err
	}

	var oldest struct {
		PlNumber    string
		CreatedDate *string
	}
	err = db.Raw(`
		SELECT pl_number, DATE_FORMAT(created_date, '%Y-%m-%d %H:%i:%s') AS created_date
		FROM pv_payment_voucher_list_h
		WHERE status = ?
		ORDER BY created_date ASC
		LIMIT 1`, PaymentVoucherListStatusDraft).Scan(&oldest).Error
	overview.OldestPlNumber = oldest.PlNumber
	overview.OldestCreatedDate = oldest.CreatedDate
	return overview, err
}

// attachTotals fills Totals of the given PVLs from their rows that are not cancelled.
func attachTotals(db *gorm.DB, lists []PaymentVoucherList) error {
	if len(lists) == 0 {
		return nil
	}
	plNumbers := make([]string, len(lists))
	for i := range lists {
		plNumbers[i] = lists[i].PlNumber
		lists[i].Totals = []CurrencyTotal{}
	}

	var sums []struct {
		PlNumber string
		Currency string
		Total    float64
	}
	err := db.Raw(`
		SELECT pl_number,
			COALESCE(curr, '') AS currency,
			SUM(COALESCE(total, 0)) AS total
		FROM pv_payment_voucher_list_det
		WHERE pl_number IN (?) AND status != ?
		GROUP BY pl_number, COALESCE(curr, '')`, plNumbers, PaymentVoucherListStatusCancel).Scan(&sums).Error
	if err != nil {
		return err
	}

	totalsPerList := map[string][]CurrencyTotal{}
	for _, sum := range sums {
		totalsPerList[sum.PlNumber] = append(totalsPerList[sum.PlNumber], CurrencyTotal{Currency: sum.Currency, Total: sum.Total})
	}
	for i := range lists {
		if totals, found := totalsPerList[lists[i].PlNumber]; found {
			sort.Slice(totals, func(a, b int) bool { return totals[a].Currency < totals[b].Currency })
			lists[i].Totals = totals
		}
	}
	return nil
}

// GetPaymentVouchersInList returns the payment vouchers of one PVL that are not cancelled.
func GetPaymentVouchersInList(db *gorm.DB, plNumber string) ([]PaymentVoucherInList, error) {
	var headerCount int64
	if err := db.Raw(`SELECT COUNT(*) FROM pv_payment_voucher_list_h WHERE pl_number = ?`, plNumber).
		Scan(&headerCount).Error; err != nil {
		return nil, err
	}
	if headerCount == 0 {
		return nil, ErrPaymentVoucherListNotFound
	}

	vouchers := []PaymentVoucherInList{}
	err := db.Raw(`
		SELECT COALESCE(type_pv, '') AS type_pv,
			COALESCE(no_kbon, '') AS pv_number,
			DATE_FORMAT(tgl_kbon, '%Y-%m-%d') AS pv_date,
			COALESCE(nama_supp, '') AS supplier,
			COALESCE(curr, '') AS currency,
			COALESCE(total, 0) AS total,
			COALESCE(deskripsi, '') AS description
		FROM pv_payment_voucher_list_det
		WHERE pl_number = ? AND status != ?
		ORDER BY id ASC`,
		plNumber, PaymentVoucherListStatusCancel,
	).Scan(&vouchers).Error
	return vouchers, err
}

// ApprovePaymentVoucherList sets a Draft PVL to APPROVED and marks its payment vouchers
// as APPROVED in their source tables. Everything happens in one transaction.
// approvedAt is "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta, the same as the PHP app.
func ApprovePaymentVoucherList(db *gorm.DB, plNumber, approvedBy, approvedAt string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		status, err := lockPaymentVoucherListStatus(tx, plNumber)
		if err != nil {
			return err
		}
		if status != PaymentVoucherListStatusDraft {
			return ActionError{Message: "Status is " + status + ", only Draft PVLs can be approved"}
		}

		if err := tx.Exec(`
			UPDATE pv_payment_voucher_list_h
			SET status = ?, approve_user = ?, approve_date = ?
			WHERE pl_number = ?`,
			PaymentVoucherListStatusApproved, approvedBy, approvedAt, plNumber,
		).Error; err != nil {
			return err
		}

		vouchers, err := activePaymentVoucherReferences(tx, plNumber)
		if err != nil {
			return err
		}
		approved := PaymentVoucherListStatusApproved
		for _, voucher := range vouchers {
			if err := updateStatusPvl(tx, voucher.TypePv, voucher.NoKbon, &approved); err != nil {
				return err
			}
		}
		return nil
	})
}

// CancelPaymentVoucherList cancels a Draft PVL and all its rows, and clears status_pvl in the
// source tables so those payment vouchers can be put in another PVL. Once APPROVED it cannot be cancelled.
func CancelPaymentVoucherList(db *gorm.DB, plNumber, cancelledBy, cancelledAt string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		status, err := lockPaymentVoucherListStatus(tx, plNumber)
		if err != nil {
			return err
		}
		if status != PaymentVoucherListStatusDraft {
			return ActionError{Message: "Status is " + status + ", only Draft PVLs can be cancelled"}
		}

		// Read the active rows before cancelling them. Rows that were already cancelled had
		// status_pvl cleared when they were removed, and their voucher may now be in another PVL,
		// so they must not be touched (the PHP version cleared those too).
		vouchers, err := activePaymentVoucherReferences(tx, plNumber)
		if err != nil {
			return err
		}

		if err := tx.Exec(`
			UPDATE pv_payment_voucher_list_h
			SET status = ?, cancel_by = ?, cancel_date = ?
			WHERE pl_number = ?`,
			PaymentVoucherListStatusCancel, cancelledBy, cancelledAt, plNumber,
		).Error; err != nil {
			return err
		}
		if err := tx.Exec(`UPDATE pv_payment_voucher_list_det SET status = ? WHERE pl_number = ?`,
			PaymentVoucherListStatusCancel, plNumber,
		).Error; err != nil {
			return err
		}

		for _, voucher := range vouchers {
			if err := updateStatusPvl(tx, voucher.TypePv, voucher.NoKbon, nil); err != nil {
				return err
			}
		}
		return nil
	})
}

// HasSignalBitMenuAccess reports whether a SignalBit user has the given menu in useraccess,
// the same check the PHP pages do with useraccess INNER JOIN menurole.
func HasSignalBitMenuAccess(db *gorm.DB, username, menu string) (bool, error) {
	var count int64
	err := db.Raw(`
		SELECT COUNT(*)
		FROM useraccess
		INNER JOIN menurole ON menurole.menu = useraccess.menu
		WHERE useraccess.username = ? AND useraccess.menu = ?`,
		username, menu,
	).Scan(&count).Error
	return count > 0, err
}

// lockPaymentVoucherListStatus reads the PVL status and locks the row until the transaction ends,
// so two approvers clicking at the same time cannot both process it.
func lockPaymentVoucherListStatus(tx *gorm.DB, plNumber string) (string, error) {
	var header struct{ Status string }
	result := tx.Raw(`
		SELECT COALESCE(status, '') AS status
		FROM pv_payment_voucher_list_h
		WHERE pl_number = ?
		LIMIT 1
		FOR UPDATE`, plNumber).Scan(&header)
	if result.Error != nil {
		return "", result.Error
	}
	if result.RowsAffected == 0 {
		return "", ErrPaymentVoucherListNotFound
	}
	return header.Status, nil
}

type paymentVoucherReference struct {
	TypePv string
	NoKbon string
}

func activePaymentVoucherReferences(tx *gorm.DB, plNumber string) ([]paymentVoucherReference, error) {
	var vouchers []paymentVoucherReference
	err := tx.Raw(`
		SELECT COALESCE(type_pv, '') AS type_pv, COALESCE(no_kbon, '') AS no_kbon
		FROM pv_payment_voucher_list_det
		WHERE pl_number = ? AND status != ?`,
		plNumber, PaymentVoucherListStatusCancel,
	).Scan(&vouchers).Error
	return vouchers, err
}

// updateStatusPvl is the Go version of updateStatusPvl() in pv_data_functions.php:
// it writes status_pvl on the table the payment voucher comes from. nil writes NULL.
func updateStatusPvl(tx *gorm.DB, typePv, noKbon string, statusPvl *string) error {
	var value interface{} // nil becomes NULL
	if statusPvl != nil {
		value = *statusPvl
	}

	switch typePv {
	case "Biaya":
		return tx.Exec(`UPDATE tbl_pv_h SET status_pvl = ? WHERE no_pv = ?`, value, noKbon).Error

	case "SaldoAwal":
		return tx.Exec(`UPDATE ap_saldo_payment_voucher SET status_pvl = ? WHERE no_kbon = ?`, value, noKbon).Error

	case "Installment":
		if err := tx.Exec(`UPDATE kontrabon_h_installment_detail SET status_pvl = ? WHERE no_kbon_det = ?`,
			value, noKbon).Error; err != nil {
			return err
		}
		var parent struct{ NoKbon string }
		if err := tx.Raw(`
			SELECT COALESCE(no_kbon, '') AS no_kbon
			FROM kontrabon_h_installment_detail
			WHERE no_kbon_det = ?
			LIMIT 1`, noKbon).Scan(&parent).Error; err != nil {
			return err
		}
		if parent.NoKbon == "" {
			return nil
		}
		return tx.Exec(`UPDATE kontrabon_h SET status_pvl = ? WHERE no_kbon = ?`, value, parent.NoKbon).Error

	case "DP":
		return tx.Exec(`UPDATE kontrabon_h_dp SET status_pvl = ? WHERE no_kbon = ?`, value, noKbon).Error

	case "CBD":
		return tx.Exec(`UPDATE kontrabon_h_cbd SET status_pvl = ? WHERE no_kbon = ?`, value, noKbon).Error

	default: // Regular and anything else, as in the PHP version
		return tx.Exec(`UPDATE kontrabon_h SET status_pvl = ? WHERE no_kbon = ?`, value, noKbon).Error
	}
}

// IsActionError reports whether err should be shown to the approver as-is.
func IsActionError(err error) (ActionError, bool) {
	var actionError ActionError
	ok := errors.As(err, &actionError)
	return actionError, ok
}
