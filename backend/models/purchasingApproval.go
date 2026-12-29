package models

import (
	"log"
	"sort"
	"strings"

	"gorm.io/gorm"
)

// Purchasing approvals = the FTR approvals of the AP module in SignalBit. Each kind is one table with one row per PO
// line; the rows of one FTR share its number:
//
//   - FTR CBD (ftr_cbd). Ported from ap_dev/module/AP/approve_ftrcbd.php (ajx_approve_ftrcbd.php,
//     get_detail_ftrcbd.php, proses_approve_ftrcbd.php).
//   - FTR DP (ftr_dp). Ported from ap_dev/module/AP/approve_ftrdp.php (ajx_approve_ftrdp.php,
//     proses_approve_ftrdp.php). ftr_dp has no subtotal and tax but total, dp (percent), dp_value and balance, so
//     its detail follows the DP list page instead (ajaxm_ftrdp.php, pdf_ftrdp.php).
//
// Only draft FTRs wait for approval. Approving sets draft -> Approved (confirm_user, confirm_date), cancelling
// draft -> Cancel (cancel_user, cancel_date); both add a row to tbl_log_ftr.

// FtrApprovalKind describes one FTR approval. Table and column names come only from the definitions below, never
// from a request, so they may be written into the SQL text.
type FtrApprovalKind struct {
	// Code of the menu (approval_menus.code) that gives access to this approval. Also the approval type in the
	// approval history and the key in the overview.
	MenuCode string
	// In messages to the approver and in tbl_log_ftr, e.g. "FTR CBD".
	Name string

	Table, NumberColumn, DateColumn string
	// FTR DP: rows have total (of the PO), dp, dp_value and balance instead of subtotal and tax.
	IsDownPayment bool
}

var FtrCbdApproval = FtrApprovalKind{
	MenuCode:     "ftr-cbd-approval",
	Name:         "FTR CBD",
	Table:        "ftr_cbd",
	NumberColumn: "no_ftr_cbd",
	DateColumn:   "tgl_ftr_cbd",
}

var FtrDpApproval = FtrApprovalKind{
	MenuCode:      "ftr-dp-approval",
	Name:          "FTR DP",
	Table:         "ftr_dp",
	NumberColumn:  "no_ftr_dp",
	DateColumn:    "tgl_ftr_dp",
	IsDownPayment: true,
}

// FtrApprovalKinds are all FTR approvals, in the order of the Purchasing menu.
var FtrApprovalKinds = []FtrApprovalKind{FtrCbdApproval, FtrDpApproval}

// FTR statuses, written exactly like the PHP app does.
const (
	ftrWaitingStatus   = "draft"
	ftrApprovedStatus  = "Approved"
	ftrCancelledStatus = "Cancel"
)

// FtrForApproval is one FTR waiting for approval (one row of the queue), from its draft rows.
type FtrForApproval struct {
	Number      string  `json:"number"`
	Date        *string `json:"date"` // YYYY-MM-DD
	Supplier    string  `json:"supplier"`
	CreatedBy   string  `json:"created_by"`
	CreatedDate *string `json:"created_date"` // YYYY-MM-DD HH:MM:SS; the FTR waits since then

	// The PO numbers of its lines, sorted, without duplicates.
	PoNumbers []string `json:"po_numbers" gorm:"-"`
	// Sum of total per currency, sorted by currency. FTR DP: the total of the POs.
	Totals []CurrencyTotal `json:"totals" gorm:"-"`
	// FTR DP: sum of dp_value per currency, the down payment that is requested. null for FTR CBD.
	DownPaymentTotals []CurrencyTotal `json:"down_payment_totals" gorm:"-"`
}

// FtrDetail is one FTR with its PO lines, for the detail panel.
type FtrDetail struct {
	Number      string    `json:"number"`
	Date        *string   `json:"date"`         // YYYY-MM-DD
	PaymentDate *string   `json:"payment_date"` // YYYY-MM-DD (tgl_bayar)
	Supplier    string    `json:"supplier"`
	Status      string    `json:"status"`
	CreatedBy   string    `json:"created_by"`
	CreatedDate *string   `json:"created_date"` // YYYY-MM-DD HH:MM:SS
	Lines       []FtrLine `json:"lines" gorm:"-"`
}

// FtrLine is the rows of one PO in an FTR, added up (like get_detail_ftrcbd.php: per PO, PO date, PI and currency).
type FtrLine struct {
	PoNumber string  `json:"po_number"`
	PoDate   *string `json:"po_date"` // YYYY-MM-DD
	PiNumber string  `json:"pi_number"`
	Currency string  `json:"currency"`
	// FTR CBD only, otherwise null.
	Subtotal *float64 `json:"subtotal"`
	Tax      *float64 `json:"tax"`
	// FTR CBD: subtotal + tax. FTR DP: the total of the PO.
	Total float64 `json:"total"`
	// FTR DP only, otherwise null: the down payment percent as saved (dp), its amount (dp_value) and what is left
	// to pay (balance).
	DownPaymentPercent *string  `json:"down_payment_percent"`
	DownPayment        *float64 `json:"down_payment"`
	Balance            *float64 `json:"balance"`
}

// sql fills {table}, {number} and {date} with this kind's names.
func (k FtrApprovalKind) sql(query string) string {
	return strings.NewReplacer("{table}", k.Table, "{number}", k.NumberColumn, "{date}", k.DateColumn).Replace(query)
}

func (k FtrApprovalKind) notFoundError() ActionError {
	return ActionError{Message: k.Name + " not found"}
}

// firstWaitingRows selects the first draft row (lowest id) of every waiting FTR. The FTR's date, supplier and
// creator are read from it, like the PHP list (GROUP BY with those columns not added up).
const firstWaitingRows = `
	FROM {table} f
	INNER JOIN (
		SELECT MIN(id) AS id FROM {table} WHERE status = ? GROUP BY {number}
	) first_rows ON first_rows.id = f.id`

// ListWaiting returns every FTR waiting for approval, the one created longest ago first.
func (k FtrApprovalKind) ListWaiting(db *gorm.DB) ([]FtrForApproval, error) {
	ftrs := []FtrForApproval{}
	err := db.Raw(k.sql(`
		SELECT f.{number} AS number,
			DATE_FORMAT(f.{date}, '%Y-%m-%d') AS date,
			COALESCE(f.supp, '') AS supplier,
			COALESCE(f.create_user, '') AS created_by,
			DATE_FORMAT(f.create_date, '%Y-%m-%d %H:%i:%s') AS created_date
		`+firstWaitingRows+`
		ORDER BY f.create_date ASC, f.{number} ASC`), ftrWaitingStatus,
	).Scan(&ftrs).Error
	if err != nil || len(ftrs) == 0 {
		return ftrs, err
	}
	return ftrs, k.attachLineSummaries(db, ftrs)
}

// attachLineSummaries fills the PO numbers and totals of the given FTRs from their draft rows (the PHP list adds up
// only the draft rows too).
func (k FtrApprovalKind) attachLineSummaries(db *gorm.DB, ftrs []FtrForApproval) error {
	numbers := make([]string, len(ftrs))
	for i := range ftrs {
		numbers[i] = ftrs[i].Number
		ftrs[i].PoNumbers = []string{}
		ftrs[i].Totals = []CurrencyTotal{}
		if k.IsDownPayment {
			ftrs[i].DownPaymentTotals = []CurrencyTotal{}
		}
	}

	downPaymentColumn := "0"
	if k.IsDownPayment {
		downPaymentColumn = "SUM(COALESCE(dp_value, 0))"
	}
	var sums []struct {
		Number      string
		Currency    string
		Total       float64
		DownPayment float64
	}
	if err := db.Raw(k.sql(`
		SELECT {number} AS number,
			COALESCE(curr, '') AS currency,
			SUM(COALESCE(total, 0)) AS total,
			`+downPaymentColumn+` AS down_payment
		FROM {table}
		WHERE status = ? AND {number} IN (?)
		GROUP BY {number}, COALESCE(curr, '')`), ftrWaitingStatus, numbers,
	).Scan(&sums).Error; err != nil {
		return err
	}

	var poNumbers []struct {
		Number   string
		PoNumber string
	}
	if err := db.Raw(k.sql(`
		SELECT DISTINCT {number} AS number, no_po AS po_number
		FROM {table}
		WHERE status = ? AND {number} IN (?) AND COALESCE(no_po, '') != ''`), ftrWaitingStatus, numbers,
	).Scan(&poNumbers).Error; err != nil {
		return err
	}

	index := map[string]*FtrForApproval{}
	for i := range ftrs {
		index[ftrs[i].Number] = &ftrs[i]
	}
	for _, sum := range sums {
		if ftr, found := index[sum.Number]; found {
			ftr.Totals = append(ftr.Totals, CurrencyTotal{Currency: sum.Currency, Total: sum.Total})
			if k.IsDownPayment {
				ftr.DownPaymentTotals = append(ftr.DownPaymentTotals, CurrencyTotal{Currency: sum.Currency, Total: sum.DownPayment})
			}
		}
	}
	for _, po := range poNumbers {
		if ftr, found := index[po.Number]; found {
			ftr.PoNumbers = append(ftr.PoNumbers, po.PoNumber)
		}
	}
	for i := range ftrs {
		sortByCurrency(ftrs[i].Totals)
		sortByCurrency(ftrs[i].DownPaymentTotals)
		sort.Strings(ftrs[i].PoNumbers)
	}
	return nil
}

func sortByCurrency(totals []CurrencyTotal) {
	sort.Slice(totals, func(a, b int) bool { return totals[a].Currency < totals[b].Currency })
}

// Overview counts the FTRs waiting for approval, and since when each waits (created), longest first.
func (k FtrApprovalKind) Overview(db *gorm.DB) (ListApprovalOverview, error) {
	overview := ListApprovalOverview{WaitingSinceDates: []string{}}
	err := db.Raw(k.sql(`
		SELECT COALESCE(DATE_FORMAT(f.create_date, '%Y-%m-%d %H:%i:%s'), '')
		`+firstWaitingRows+`
		ORDER BY f.create_date ASC, f.{number} ASC`), ftrWaitingStatus,
	).Scan(&overview.WaitingSinceDates).Error
	overview.WaitingCount = len(overview.WaitingSinceDates)
	return overview, err
}

// GetDetail returns one FTR with all its PO lines (like get_detail_ftrcbd.php, whatever their status).
func (k FtrApprovalKind) GetDetail(db *gorm.DB, number string) (FtrDetail, error) {
	var detail FtrDetail
	result := db.Raw(k.sql(`
		SELECT f.{number} AS number,
			DATE_FORMAT(f.{date}, '%Y-%m-%d') AS date,
			DATE_FORMAT(f.tgl_bayar, '%Y-%m-%d') AS payment_date,
			COALESCE(f.supp, '') AS supplier,
			COALESCE(f.status, '') AS status,
			COALESCE(f.create_user, '') AS created_by,
			DATE_FORMAT(f.create_date, '%Y-%m-%d %H:%i:%s') AS created_date
		FROM {table} f
		WHERE f.{number} = ?
		ORDER BY f.id ASC
		LIMIT 1`), number,
	).Scan(&detail)
	if result.Error != nil {
		return detail, result.Error
	}
	if result.RowsAffected == 0 {
		return detail, k.notFoundError()
	}

	amountColumns := `
		SUM(COALESCE(subtotal, 0)) AS subtotal,
		SUM(COALESCE(tax, 0)) AS tax,
		SUM(COALESCE(total, 0)) AS total,
		NULL AS down_payment_percent, NULL AS down_payment, NULL AS balance`
	if k.IsDownPayment {
		amountColumns = `
		NULL AS subtotal, NULL AS tax,
		SUM(COALESCE(total, 0)) AS total,
		MAX(dp) AS down_payment_percent,
		SUM(COALESCE(dp_value, 0)) AS down_payment,
		SUM(COALESCE(balance, 0)) AS balance`
	}
	detail.Lines = []FtrLine{}
	err := db.Raw(k.sql(`
		SELECT COALESCE(no_po, '') AS po_number,
			DATE_FORMAT(NULLIF(tgl_po, '0000-00-00'), '%Y-%m-%d') AS po_date,
			COALESCE(no_pi, '') AS pi_number,
			COALESCE(curr, '') AS currency,
			`+amountColumns+`
		FROM {table}
		WHERE {number} = ?
		GROUP BY no_po, tgl_po, no_pi, curr
		ORDER BY no_po`), number,
	).Scan(&detail.Lines).Error
	return detail, err
}

// FtrDecision is one approve or cancel of one FTR. At is "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta like the PHP app;
// FromPC is the approver's address, written to tbl_log_ftr.
type FtrDecision struct {
	Number, Username, At, FromPC string
	Cancel                       bool
}

// Decide approves or cancels one FTR in its own transaction, like proses_approve_ftrcbd.php: only an FTR with draft
// rows can be processed, and only its draft rows change. The activity is added to tbl_log_ftr; failing to log does
// not undo the decision.
func (k FtrApprovalKind) Decide(db *gorm.DB, decision FtrDecision) error {
	newStatus, userColumn, dateColumn, verb := ftrApprovedStatus, "confirm_user", "confirm_date", "Approve"
	if decision.Cancel {
		newStatus, userColumn, dateColumn, verb = ftrCancelledStatus, "cancel_user", "cancel_date", "Cancel"
	}

	return db.Transaction(func(tx *gorm.DB) error {
		// Read the statuses again here (the queue on screen may be old) and lock the rows until the end, so two
		// approvers clicking at the same time cannot both process the FTR.
		var statuses []string
		if err := tx.Raw(k.sql(`SELECT COALESCE(status, '') FROM {table} WHERE {number} = ? FOR UPDATE`), decision.Number).
			Scan(&statuses).Error; err != nil {
			return err
		}
		if len(statuses) == 0 {
			return k.notFoundError()
		}
		if !containsFold(statuses, ftrWaitingStatus) {
			action := "approved"
			if decision.Cancel {
				action = "cancelled"
			}
			return ActionError{Message: "Status is " + strings.Join(uniqueStrings(statuses), " / ") +
				", only draft " + k.Name + "s can be " + action}
		}

		result := tx.Exec(k.sql(`
			UPDATE {table}
			SET `+dateColumn+` = ?, `+userColumn+` = ?, status = ?
			WHERE {number} = ? AND status = ?`),
			decision.At, decision.Username, newStatus, decision.Number, ftrWaitingStatus)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected < 1 {
			return ActionError{Message: "Could not be processed, the status may have just been changed by someone else"}
		}

		if err := tx.Exec(k.sql(`
			INSERT INTO tbl_log_ftr (nama_user, activitas, from_pc, log_date, doc_num, doc_date, keterangan)
			SELECT ?, ?, ?, NOW(), ?, MIN({date}), ?
			FROM {table} WHERE {number} = ?`),
			decision.Username, verb+" "+k.Name, decision.FromPC, decision.Number,
			ftrWaitingStatus+" -> "+newStatus, decision.Number,
		).Error; err != nil {
			log.Printf("writing tbl_log_ftr for %s %q failed: %v", k.Name, decision.Number, err)
		}
		return nil
	})
}

// containsFold reports whether one of values equals wanted, ignoring case (like the database compares status).
func containsFold(values []string, wanted string) bool {
	for _, value := range values {
		if strings.EqualFold(value, wanted) {
			return true
		}
	}
	return false
}

// uniqueStrings returns the values without repeats, in their first order.
func uniqueStrings(values []string) []string {
	seen := map[string]bool{}
	unique := []string{}
	for _, value := range values {
		if !seen[value] {
			seen[value] = true
			unique = append(unique, value)
		}
	}
	return unique
}
