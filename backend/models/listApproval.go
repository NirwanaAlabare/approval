package models

import (
	"errors"
	"slices"
	"sort"
	"strings"

	"gorm.io/gorm"
)

// List approval = approving a list of payment vouchers as one document. SignalBit has two kinds of list,
// with the same header/detail table shape:
//
//   - Payment Voucher List (PVL), one approval: Draft -> APPROVED.
//     Ported from ap_dev/module/AP/approve-payment-voucher-list.php (ajx_approve-payment-voucher-list.php,
//     get_data_payment_voucher_list_det.php, approve_payment_voucher_list.php, cancel_payment_voucher_list.php).
//   - Payment List (PL), two approvals: Draft -> FIRST APPROVED -> SECOND APPROVED.
//     Ported from ap_dev/module/AP/approve-payment-list-first.php and approve-payment-list-second.php
//     (ajx_approve-payment-list.php, get_data_payment_list_det.php, first_approve_payment_list.php,
//     second_approve_payment_list.php, cancel_payment_list.php).
//
// Both use the helpers in pv_data_functions.php (updateStatusPvl, updateStatusPl, updateFromAccountPv).

// ListApprovalKind describes one list approval. Table and column names come only from the
// definitions below, never from a request, so they may be written into the SQL text.
type ListApprovalKind struct {
	// Used in the overview and by the frontend, e.g. "payment-voucher-list". It is also the code
	// of the menu (approval_menus.code) that gives access to this approval.
	ID string
	// In messages to the approver, e.g. "Payment List" / "Payment Lists".
	Name, PluralName string

	HeaderTable, DetailTable string
	// Lists with WaitingStatus wait for this approval; approving sets ApprovedStatus.
	WaitingStatus, ApprovedStatus string
	// Header columns that approving fills with the approver's username and the time.
	ApprovedByColumn, ApprovedAtColumn string
	// Header statuses that can still be cancelled.
	CancellableStatuses []string
	// Column in the payment voucher source tables (kontrabon_h, tbl_pv_h, ...) that holds the list status.
	SourceStatusColumn string

	// Payment List: the header has from_account, the bank (b_masterbank) or petty cash (mastercoa_v2)
	// account the payment vouchers are paid from.
	HasFromAccount bool
	// Second approval: the list waits since its first approval, and the approver sees who did it.
	HasFirstApproval bool
	// Second approval of a Payment List copies from_account to the payment vouchers in it.
	CopiesFromAccountOnApprove bool
	// Payment List: one payment voucher can be saved as several detail rows (split per profit center). It is
	// counted and shown once, its rows added up (ap_dev commit 1cff8f66).
	JoinsSplitPaymentVouchers bool
}

var PaymentVoucherListApproval = ListApprovalKind{
	ID:                  "payment-voucher-list",
	Name:                "Payment Voucher List",
	PluralName:          "Payment Voucher Lists",
	HeaderTable:         "pv_payment_voucher_list_h",
	DetailTable:         "pv_payment_voucher_list_det",
	WaitingStatus:       "Draft",
	ApprovedStatus:      "APPROVED",
	ApprovedByColumn:    "approve_user",
	ApprovedAtColumn:    "approve_date",
	CancellableStatuses: []string{"Draft"},
	SourceStatusColumn:  "status_pvl",
}

var PaymentListFirstApproval = ListApprovalKind{
	ID:                        "payment-list-first",
	Name:                      "Payment List",
	PluralName:                "Payment Lists",
	HeaderTable:               "pv_payment_list_h",
	DetailTable:               "pv_payment_list_det",
	WaitingStatus:             "Draft",
	ApprovedStatus:            "FIRST APPROVED",
	ApprovedByColumn:          "first_approve_user",
	ApprovedAtColumn:          "first_approve_date",
	CancellableStatuses:       []string{"Draft", "FIRST APPROVED"}, // the same cancel as the second approval
	SourceStatusColumn:        "status_pl",
	HasFromAccount:            true,
	JoinsSplitPaymentVouchers: true,
}

var PaymentListSecondApproval = ListApprovalKind{
	ID:                         "payment-list-second",
	Name:                       "Payment List",
	PluralName:                 "Payment Lists",
	HeaderTable:                "pv_payment_list_h",
	DetailTable:                "pv_payment_list_det",
	WaitingStatus:              "FIRST APPROVED",
	ApprovedStatus:             "SECOND APPROVED",
	ApprovedByColumn:           "second_approve_user",
	ApprovedAtColumn:           "second_approve_date",
	CancellableStatuses:        []string{"Draft", "FIRST APPROVED"}, // once SECOND APPROVED it is final
	SourceStatusColumn:         "status_pl",
	HasFromAccount:             true,
	HasFirstApproval:           true,
	CopiesFromAccountOnApprove: true,
	JoinsSplitPaymentVouchers:  true,
}

// ListApprovalKinds are all list approvals, in the order the overview lists them.
var ListApprovalKinds = []ListApprovalKind{PaymentVoucherListApproval, PaymentListFirstApproval, PaymentListSecondApproval}

const detailStatusCancel = "Cancel"

// ActionError is a problem the approver should read as-is, e.g. "status is not Draft".
// Any other error is a server failure.
type ActionError struct {
	Message string
}

func (e ActionError) Error() string { return e.Message }

// IsActionError reports whether err should be shown to the approver as-is.
func IsActionError(err error) (ActionError, bool) {
	var actionError ActionError
	ok := errors.As(err, &actionError)
	return actionError, ok
}

// CurrencyTotal is the sum of payment voucher totals in one currency.
type CurrencyTotal struct {
	Currency string  `json:"currency"`
	Total    float64 `json:"total"`
}

// ListForApproval is one row of an approval queue (a PVL or PL header).
type ListForApproval struct {
	PlNumber    string  `json:"pl_number"`
	PlDate      *string `json:"pl_date"` // YYYY-MM-DD
	Description string  `json:"description"`
	PvCount     int     `json:"pv_count"` // payment vouchers in this list that are not cancelled
	CreatedBy   string  `json:"created_by"`
	CreatedDate *string `json:"created_date"` // YYYY-MM-DD HH:MM:SS
	// Since when the list waits for this approval: created_date, or first_approve_date for a second approval.
	WaitingSince *string `json:"waiting_since"`

	// Second approval only, otherwise null.
	FirstApprovedBy   *string `json:"first_approved_by"`
	FirstApprovedDate *string `json:"first_approved_date"`

	// Payment List only, otherwise null. Name is the bank or the petty cash account name.
	FromAccount         *string `json:"from_account"`
	FromAccountName     *string `json:"from_account_name"`
	FromAccountCurrency *string `json:"from_account_currency"`

	// Per currency, sorted by currency. Filled from the rows after the header query.
	Totals []CurrencyTotal `json:"totals" gorm:"-"`
}

// ListApprovalOverview is the short summary of one queue for the side menu and the Modules page.
type ListApprovalOverview struct {
	WaitingCount        int `json:"waiting_count"`
	PaymentVoucherCount int `json:"payment_voucher_count"`
	// Since when each waiting list waits (YYYY-MM-DD HH:MM:SS), longest first. The frontend counts the
	// late ones and the ones that arrived today from it, with the same rule as its waiting badges.
	WaitingSinceDates []string `json:"waiting_since_dates" gorm:"-"`
}

// PaymentVoucherInList is one payment voucher inside a list (a detail row).
type PaymentVoucherInList struct {
	TypePv      string  `json:"type_pv"` // Regular, Biaya, SaldoAwal, CBD, DP, Installment
	PvNumber    string  `json:"pv_number"`
	PvDate      *string `json:"pv_date"` // YYYY-MM-DD
	Supplier    string  `json:"supplier"`
	Currency    string  `json:"currency"`
	Total       float64 `json:"total"`
	Description string  `json:"description"`
}

// sql fills {header} and {detail} with this kind's table names, and {voucher} with what makes a detail row d one
// payment voucher (a split payment voucher has the same type and number on several rows).
func (k ListApprovalKind) sql(query string) string {
	voucher := "d.id"
	if k.JoinsSplitPaymentVouchers {
		voucher = "d.type_pv, d.no_kbon"
	}
	return strings.NewReplacer("{header}", k.HeaderTable, "{detail}", k.DetailTable, "{voucher}", voucher).Replace(query)
}

func (k ListApprovalKind) waitingSinceExpression() string {
	if k.HasFirstApproval {
		return "COALESCE(h.first_approve_date, h.created_date)"
	}
	return "h.created_date"
}

// fromAccountColumns reads from_account of header h with its name and currency, the same way as
// second_approve_payment_list.php: a bank account (b_masterbank) or else a petty cash account
// (mastercoa_v2, always IDR). Subqueries instead of joins, so a duplicate master row cannot double a list.
const fromAccountColumns = `
	NULLIF(h.from_account, '') AS from_account,
	COALESCE(
		(SELECT b.bank_name FROM b_masterbank b WHERE b.bank_account = h.from_account LIMIT 1),
		(SELECT c.nama_coa FROM mastercoa_v2 c WHERE c.no_coa = h.from_account LIMIT 1),
		'') AS from_account_name,
	COALESCE((SELECT b.curr FROM b_masterbank b WHERE b.bank_account = h.from_account LIMIT 1), 'IDR')
		AS from_account_currency`

// ListWaiting returns every list waiting for this approval, the one waiting longest first.
func (k ListApprovalKind) ListWaiting(db *gorm.DB) ([]ListForApproval, error) {
	firstApprovalColumns := "NULL AS first_approved_by, NULL AS first_approved_date"
	if k.HasFirstApproval {
		firstApprovalColumns = `NULLIF(h.first_approve_user, '') AS first_approved_by,
			DATE_FORMAT(h.first_approve_date, '%Y-%m-%d %H:%i:%s') AS first_approved_date`
	}
	accountColumns := "NULL AS from_account, NULL AS from_account_name, NULL AS from_account_currency"
	if k.HasFromAccount {
		accountColumns = fromAccountColumns
	}

	lists := []ListForApproval{}
	err := db.Raw(k.sql(`
		SELECT h.pl_number,
			DATE_FORMAT(h.pl_date, '%Y-%m-%d') AS pl_date,
			COALESCE(h.deskripsi, '') AS description,
			(SELECT COUNT(DISTINCT {voucher}) FROM {detail} d WHERE d.pl_number = h.pl_number AND d.status != ?) AS pv_count,
			COALESCE(h.created_by, '') AS created_by,
			DATE_FORMAT(h.created_date, '%Y-%m-%d %H:%i:%s') AS created_date,
			DATE_FORMAT(`+k.waitingSinceExpression()+`, '%Y-%m-%d %H:%i:%s') AS waiting_since,
			`+firstApprovalColumns+`,
			`+accountColumns+`
		FROM {header} h
		WHERE h.status = ?
		ORDER BY `+k.waitingSinceExpression()+` ASC, h.created_date ASC, h.pl_number ASC`),
		detailStatusCancel, k.WaitingStatus,
	).Scan(&lists).Error
	if err != nil {
		return nil, err
	}
	return lists, k.attachTotals(db, lists)
}

// Overview counts the lists waiting for this approval.
func (k ListApprovalKind) Overview(db *gorm.DB) (ListApprovalOverview, error) {
	overview := ListApprovalOverview{WaitingSinceDates: []string{}}
	err := db.Raw(k.sql(`
		SELECT COUNT(*) AS waiting_count,
			COALESCE((SELECT COUNT(DISTINCT d.pl_number, {voucher}) FROM {detail} d
				INNER JOIN {header} h ON h.pl_number = d.pl_number
				WHERE h.status = ? AND d.status != ?), 0) AS payment_voucher_count
		FROM {header}
		WHERE status = ?`),
		k.WaitingStatus, detailStatusCancel, k.WaitingStatus,
	).Scan(&overview).Error
	if err != nil || overview.WaitingCount == 0 {
		return overview, err
	}

	err = db.Raw(k.sql(`
		SELECT COALESCE(DATE_FORMAT(`+k.waitingSinceExpression()+`, '%Y-%m-%d %H:%i:%s'), '')
		FROM {header} h
		WHERE h.status = ?
		ORDER BY `+k.waitingSinceExpression()+` ASC, h.created_date ASC, h.pl_number ASC`),
		k.WaitingStatus).Scan(&overview.WaitingSinceDates).Error
	return overview, err
}

// attachTotals fills Totals of the given lists from their rows that are not cancelled.
func (k ListApprovalKind) attachTotals(db *gorm.DB, lists []ListForApproval) error {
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
	err := db.Raw(k.sql(`
		SELECT pl_number,
			COALESCE(curr, '') AS currency,
			SUM(COALESCE(total, 0)) AS total
		FROM {detail}
		WHERE pl_number IN (?) AND status != ?
		GROUP BY pl_number, COALESCE(curr, '')`), plNumbers, detailStatusCancel).Scan(&sums).Error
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

// GetPaymentVouchers returns the payment vouchers of one list that are not cancelled.
func (k ListApprovalKind) GetPaymentVouchers(db *gorm.DB, plNumber string) ([]PaymentVoucherInList, error) {
	var headerCount int64
	if err := db.Raw(k.sql(`SELECT COUNT(*) FROM {header} WHERE pl_number = ?`), plNumber).
		Scan(&headerCount).Error; err != nil {
		return nil, err
	}
	if headerCount == 0 {
		return nil, k.notFoundError()
	}

	vouchers := []PaymentVoucherInList{}
	if k.JoinsSplitPaymentVouchers {
		// One row per payment voucher, like get_data_payment_list_det.php: its rows added up, the descriptions
		// that differ joined with "; ".
		err := db.Raw(k.sql(`
			SELECT COALESCE(type_pv, '') AS type_pv,
				COALESCE(no_kbon, '') AS pv_number,
				DATE_FORMAT(MIN(tgl_kbon), '%Y-%m-%d') AS pv_date,
				COALESCE(MIN(nama_supp), '') AS supplier,
				COALESCE(curr, '') AS currency,
				COALESCE(SUM(total), 0) AS total,
				COALESCE(GROUP_CONCAT(DISTINCT NULLIF(deskripsi, '') SEPARATOR '; '), '') AS description
			FROM {detail}
			WHERE pl_number = ? AND status != ?
			GROUP BY type_pv, no_kbon, curr
			ORDER BY MIN(id) ASC`),
			plNumber, detailStatusCancel,
		).Scan(&vouchers).Error
		return vouchers, err
	}
	err := db.Raw(k.sql(`
		SELECT COALESCE(type_pv, '') AS type_pv,
			COALESCE(no_kbon, '') AS pv_number,
			DATE_FORMAT(tgl_kbon, '%Y-%m-%d') AS pv_date,
			COALESCE(nama_supp, '') AS supplier,
			COALESCE(curr, '') AS currency,
			COALESCE(total, 0) AS total,
			COALESCE(deskripsi, '') AS description
		FROM {detail}
		WHERE pl_number = ? AND status != ?
		ORDER BY id ASC`),
		plNumber, detailStatusCancel,
	).Scan(&vouchers).Error
	return vouchers, err
}

// Approve moves a waiting list to ApprovedStatus and marks its payment vouchers in their source
// tables; for a Payment List second approval it also copies from_account to them. Everything happens
// in one transaction. approvedAt is "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta, the same as the PHP app.
func (k ListApprovalKind) Approve(db *gorm.DB, plNumber, approvedBy, approvedAt string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		status, err := k.lockStatus(tx, plNumber)
		if err != nil {
			return err
		}
		if status != k.WaitingStatus {
			return ActionError{Message: "Status is " + status + ", only " + k.WaitingStatus + " " + k.PluralName + " can be approved"}
		}

		if err := tx.Exec(k.sql(`
			UPDATE {header}
			SET status = ?, `+k.ApprovedByColumn+` = ?, `+k.ApprovedAtColumn+` = ?
			WHERE pl_number = ?`),
			k.ApprovedStatus, approvedBy, approvedAt, plNumber,
		).Error; err != nil {
			return err
		}

		var account *payingAccount
		if k.CopiesFromAccountOnApprove {
			if account, err = k.readPayingAccount(tx, plNumber); err != nil {
				return err
			}
		}

		vouchers, err := k.activePaymentVoucherReferences(tx, plNumber)
		if err != nil {
			return err
		}
		approved := k.ApprovedStatus
		for _, voucher := range vouchers {
			if err := updateSourceListStatus(tx, k.SourceStatusColumn, voucher.TypePv, voucher.NoKbon, &approved); err != nil {
				return err
			}
			if account != nil {
				if err := updatePaymentVoucherFromAccount(tx, voucher.TypePv, voucher.NoKbon, *account); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

// Cancel cancels a list and all its rows, and clears the list status in the source tables so those
// payment vouchers can be put in another list. Only CancellableStatuses can be cancelled.
func (k ListApprovalKind) Cancel(db *gorm.DB, plNumber, cancelledBy, cancelledAt string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		status, err := k.lockStatus(tx, plNumber)
		if err != nil {
			return err
		}
		if !slices.Contains(k.CancellableStatuses, status) {
			return ActionError{Message: "Status is " + status + ", it can no longer be cancelled"}
		}

		// Read the active rows before cancelling them. Rows that were already cancelled had their
		// source status cleared when they were removed, and their voucher may now be in another list,
		// so they must not be touched (the PHP version cleared those too).
		vouchers, err := k.activePaymentVoucherReferences(tx, plNumber)
		if err != nil {
			return err
		}

		if err := tx.Exec(k.sql(`
			UPDATE {header}
			SET status = ?, cancel_by = ?, cancel_date = ?
			WHERE pl_number = ?`),
			detailStatusCancel, cancelledBy, cancelledAt, plNumber,
		).Error; err != nil {
			return err
		}
		if err := tx.Exec(k.sql(`UPDATE {detail} SET status = ? WHERE pl_number = ?`),
			detailStatusCancel, plNumber,
		).Error; err != nil {
			return err
		}

		for _, voucher := range vouchers {
			if err := updateSourceListStatus(tx, k.SourceStatusColumn, voucher.TypePv, voucher.NoKbon, nil); err != nil {
				return err
			}
		}
		return nil
	})
}

func (k ListApprovalKind) notFoundError() ActionError {
	return ActionError{Message: k.Name + " not found"}
}

// lockStatus reads the list status and locks the row until the transaction ends,
// so two approvers clicking at the same time cannot both process it.
func (k ListApprovalKind) lockStatus(tx *gorm.DB, plNumber string) (string, error) {
	var header struct{ Status string }
	result := tx.Raw(k.sql(`
		SELECT COALESCE(status, '') AS status
		FROM {header}
		WHERE pl_number = ?
		LIMIT 1
		FOR UPDATE`), plNumber).Scan(&header)
	if result.Error != nil {
		return "", result.Error
	}
	if result.RowsAffected == 0 {
		return "", k.notFoundError()
	}
	return header.Status, nil
}

type paymentVoucherReference struct {
	TypePv string
	NoKbon string
}

func (k ListApprovalKind) activePaymentVoucherReferences(tx *gorm.DB, plNumber string) ([]paymentVoucherReference, error) {
	var vouchers []paymentVoucherReference
	err := tx.Raw(k.sql(`
		SELECT COALESCE(type_pv, '') AS type_pv, COALESCE(no_kbon, '') AS no_kbon
		FROM {detail}
		WHERE pl_number = ? AND status != ?`),
		plNumber, detailStatusCancel,
	).Scan(&vouchers).Error
	return vouchers, err
}

// payingAccount is from_account of a Payment List with its bank (or petty cash) name and currency.
type payingAccount struct {
	FromAccount         string
	FromAccountName     string
	FromAccountCurrency string
}

// readPayingAccount returns nil when the list has no from_account: the payment vouchers keep their own.
func (k ListApprovalKind) readPayingAccount(tx *gorm.DB, plNumber string) (*payingAccount, error) {
	var account struct {
		FromAccount         *string
		FromAccountName     string
		FromAccountCurrency string
	}
	if err := tx.Raw(k.sql(`SELECT `+fromAccountColumns+` FROM {header} h WHERE h.pl_number = ? LIMIT 1`), plNumber).
		Scan(&account).Error; err != nil {
		return nil, err
	}
	if account.FromAccount == nil {
		return nil, nil
	}
	return &payingAccount{
		FromAccount:         *account.FromAccount,
		FromAccountName:     account.FromAccountName,
		FromAccountCurrency: account.FromAccountCurrency,
	}, nil
}

// updateSourceListStatus is the Go version of updateStatusPvl() and updateStatusPl() in
// pv_data_functions.php (they differ only in the column): it writes the list status on the table the
// payment voucher comes from. column is status_pvl or status_pl; nil writes NULL.
func updateSourceListStatus(tx *gorm.DB, column, typePv, noKbon string, status *string) error {
	var value interface{} // nil becomes NULL
	if status != nil {
		value = *status
	}
	set := " SET " + column + " = ? "

	switch typePv {
	case "Biaya":
		return tx.Exec(`UPDATE tbl_pv_h`+set+`WHERE no_pv = ?`, value, noKbon).Error

	case "SaldoAwal":
		return tx.Exec(`UPDATE ap_saldo_payment_voucher`+set+`WHERE no_kbon = ?`, value, noKbon).Error

	case "Installment":
		// The installment itself, and its kontrabon (shared by all its installments).
		if err := tx.Exec(`UPDATE kontrabon_h_installment_detail`+set+`WHERE no_kbon_det = ?`, value, noKbon).Error; err != nil {
			return err
		}
		parentKbon, err := installmentParentKbon(tx, noKbon)
		if err != nil || parentKbon == "" {
			return err
		}
		return tx.Exec(`UPDATE kontrabon_h`+set+`WHERE no_kbon = ?`, value, parentKbon).Error

	case "DP":
		return tx.Exec(`UPDATE kontrabon_h_dp`+set+`WHERE no_kbon = ?`, value, noKbon).Error

	case "CBD":
		return tx.Exec(`UPDATE kontrabon_h_cbd`+set+`WHERE no_kbon = ?`, value, noKbon).Error

	default: // Regular and anything else, as in the PHP version
		return tx.Exec(`UPDATE kontrabon_h`+set+`WHERE no_kbon = ?`, value, noKbon).Error
	}
}

// updatePaymentVoucherFromAccount is the Go version of updateFromAccountPv() in pv_data_functions.php:
// the payment voucher will be paid from the Payment List's account.
func updatePaymentVoucherFromAccount(tx *gorm.DB, typePv, noKbon string, account payingAccount) error {
	const setAccount = ` SET from_account = ?, from_bank = ?, from_bank_curr = ? `
	values := []interface{}{account.FromAccount, account.FromAccountName, account.FromAccountCurrency}

	switch typePv {
	case "Biaya": // tbl_pv_h only has the account number
		return tx.Exec(`UPDATE tbl_pv_h SET frm_akun = ? WHERE no_pv = ?`, account.FromAccount, noKbon).Error

	case "SaldoAwal":
		return tx.Exec(`UPDATE ap_saldo_payment_voucher`+setAccount+`WHERE no_kbon = ?`, append(values, noKbon)...).Error

	case "Installment": // the account is kept on the kontrabon, not on each installment
		parentKbon, err := installmentParentKbon(tx, noKbon)
		if err != nil || parentKbon == "" {
			return err
		}
		return tx.Exec(`UPDATE kontrabon_h`+setAccount+`WHERE no_kbon = ?`, append(values, parentKbon)...).Error

	case "DP":
		return tx.Exec(`UPDATE kontrabon_h_dp`+setAccount+`WHERE no_kbon = ?`, append(values, noKbon)...).Error

	case "CBD":
		return tx.Exec(`UPDATE kontrabon_h_cbd`+setAccount+`WHERE no_kbon = ?`, append(values, noKbon)...).Error

	default:
		return tx.Exec(`UPDATE kontrabon_h`+setAccount+`WHERE no_kbon = ?`, append(values, noKbon)...).Error
	}
}

// installmentParentKbon is the kontrabon number of an installment (no_kbon_det), or "" if not found.
func installmentParentKbon(tx *gorm.DB, noKbonDet string) (string, error) {
	var parent struct{ NoKbon string }
	err := tx.Raw(`
		SELECT COALESCE(no_kbon, '') AS no_kbon
		FROM kontrabon_h_installment_detail
		WHERE no_kbon_det = ?
		LIMIT 1`, noKbonDet).Scan(&parent).Error
	return parent.NoKbon, err
}
