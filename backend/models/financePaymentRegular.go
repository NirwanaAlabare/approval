package models

import (
	"strings"

	"gorm.io/gorm"
)

// Payment Regular = the payments of List Payments (payment_ftr, several rows per payment_ftr_id) waiting for
// approval. Ported from ap_dev/module/AP/form_approve_payment.php (ajax_payment2.php, approve_payment.php):
//
//   - the queue is the payments with draft rows whose profit center is in master_pc (INNER JOIN, like the PHP list);
//   - the detail is the payment's journal (tbl_list_journal, no_journal = payment_ftr_id) with Total (debit) and
//     Total IDR (debit x rate);
//   - approving sets approve_by, approve_date and status Approved on all rows of the payment. Nothing else is
//     written (approve_payment.php's journal insert is commented out). The page has no cancel.
//
// The PHP list picks the date, profit center, supplier and currency of an arbitrary row (GROUP BY without
// aggregates); here the smallest value is taken, which is the same when the rows agree.

const paymentRegularName = "Payment Regular"

var PaymentRegularApproval = FinanceApprovalKind{
	MenuCode:    "payment-regular",
	Name:        paymentRegularName,
	ListWaiting: listPaymentRegularsWaiting,
	Detail:      paymentRegularDetail,
	Approve:     approvePaymentRegular,
}

func paymentRegularNotFound(number string) ActionError {
	return ActionError{Message: paymentRegularName + " not found"}
}

func listPaymentRegularsWaiting(db *gorm.DB) ([]FinanceDocument, error) {
	var rows []struct {
		Number       string
		Date         *string
		ProfitCenter string
		Supplier     string
		CreatedBy    string
		CreatedDate  *string
		ListPayments string
	}
	err := db.Raw(`
		SELECT a.payment_ftr_id AS number,
			DATE_FORMAT(MIN(a.tgl_pelunasan), '%Y-%m-%d') AS date,
			COALESCE(MIN(b.nama_pc), '') AS profit_center,
			COALESCE(MIN(a.nama_supp), '') AS supplier,
			COALESCE(MIN(a.create_user), '') AS created_by,
			DATE_FORMAT(MIN(a.create_date), '%Y-%m-%d %H:%i:%s') AS created_date,
			COALESCE(GROUP_CONCAT(DISTINCT NULLIF(a.list_payment_id, '') ORDER BY a.list_payment_id SEPARATOR '\n'), '')
				AS list_payments
		FROM payment_ftr a
		INNER JOIN master_pc b ON b.kode_pc = a.profit_center
		WHERE a.status = 'draft'
		GROUP BY a.payment_ftr_id
		ORDER BY MIN(a.create_date) ASC, a.payment_ftr_id ASC`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}

	var sums []struct {
		Number   string
		Currency string
		Total    float64
	}
	err = db.Raw(`
		SELECT a.payment_ftr_id AS number, COALESCE(a.valuta_ftr, '') AS currency, SUM(COALESCE(a.ttl_bayar, 0)) AS total
		FROM payment_ftr a
		INNER JOIN master_pc b ON b.kode_pc = a.profit_center
		WHERE a.status = 'draft'
		GROUP BY a.payment_ftr_id, COALESCE(a.valuta_ftr, '')`).Scan(&sums).Error
	if err != nil {
		return nil, err
	}
	sumsPerPayment := map[string]map[string]float64{}
	for _, sum := range sums {
		if sumsPerPayment[sum.Number] == nil {
			sumsPerPayment[sum.Number] = map[string]float64{}
		}
		sumsPerPayment[sum.Number][sum.Currency] += sum.Total
	}

	documents := make([]FinanceDocument, 0, len(rows))
	for _, row := range rows {
		documents = append(documents, FinanceDocument{
			Number:       row.Number,
			Date:         row.Date,
			Party:        row.Supplier,
			Description:  row.ProfitCenter,
			References:   splitLines(row.ListPayments),
			CreatedBy:    row.CreatedBy,
			CreatedDate:  row.CreatedDate,
			WaitingSince: row.CreatedDate,
			Totals:       sortedCurrencyTotals(sumsPerPayment[row.Number]),
		})
	}
	return documents, nil
}

func paymentRegularDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	var header struct {
		Found        int
		Status       string
		Date         *string
		ProfitCenter string
		Supplier     string
		Currency     string
		CreatedBy    string
		CreatedDate  *string
	}
	err := db.Raw(`
		SELECT COUNT(*) AS found,
			COALESCE(MIN(a.status), '') AS status,
			DATE_FORMAT(MIN(a.tgl_pelunasan), '%Y-%m-%d') AS date,
			COALESCE(MIN(b.nama_pc), '') AS profit_center,
			COALESCE(MIN(a.nama_supp), '') AS supplier,
			COALESCE(MIN(a.valuta_ftr), '') AS currency,
			COALESCE(MIN(a.create_user), '') AS created_by,
			DATE_FORMAT(MIN(a.create_date), '%Y-%m-%d %H:%i:%s') AS created_date
		FROM payment_ftr a
		LEFT JOIN master_pc b ON b.kode_pc = a.profit_center
		WHERE a.payment_ftr_id = ?`, number).Scan(&header).Error
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	if header.Found == 0 {
		return FinanceDocumentDetail{}, paymentRegularNotFound(number)
	}

	// ajax_payment2.php: the journal of the payment, in the order MySQL returns it (id).
	rows, err := scanRows(db, `
		SELECT no_coa, nama_coa, nama_costcenter AS cost_center, buyer, no_ws, curr, debit, credit, keterangan,
			debit * rate AS debit_idr
		FROM tbl_list_journal
		WHERE no_journal = ?
		ORDER BY id ASC`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	totalIDR := 0.0
	for _, row := range rows {
		totalIDR += numberOf(row["debit_idr"])
	}
	journal := table("Journal", []FinanceColumn{
		textColumn("no_coa", "No COA"),
		textColumn("nama_coa", "COA name"),
		textColumn("cost_center", "Cost center"),
		textColumn("buyer", "Buyer"),
		textColumn("no_ws", "WS"),
		textColumn("curr", "Curr"),
		amountColumn("debit", "Debit"),
		amountColumn("credit", "Credit"),
		textColumn("keterangan", "Description"),
	}, rows)

	return FinanceDocumentDetail{
		Number: number,
		Status: header.Status,
		Facts: []FinanceFact{
			dateFact("Payment date", header.Date),
			textFact("Profit center", header.ProfitCenter),
			textFact("Supplier", header.Supplier),
			textFact("Created by", header.CreatedBy),
			dateTimeFact("Created at", header.CreatedDate),
		},
		Tables: []FinanceTable{journal},
		Summary: []FinanceSummaryLine{
			{Label: "Total", Currency: header.Currency, Amount: sumColumn(journal.Lines, "debit"), IsMain: true},
			{Label: "Total IDR", Currency: "IDR", Amount: totalIDR},
		},
	}, nil
}

func approvePaymentRegular(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		// One payment has several rows; it waits while it has draft rows (like the list).
		var state struct {
			RowCount   int
			DraftCount int
			Status     string
		}
		if err := tx.Raw(`
			SELECT COUNT(*) AS row_count,
				COALESCE(SUM(status = 'draft'), 0) AS draft_count,
				COALESCE(MAX(status), '') AS status
			FROM payment_ftr
			WHERE payment_ftr_id = ?
			FOR UPDATE`, number).Scan(&state).Error; err != nil {
			return err
		}
		if state.RowCount == 0 {
			return paymentRegularNotFound(number)
		}
		if state.DraftCount == 0 {
			return statusError(paymentRegularName+" "+number, state.Status, "approved")
		}

		// approve_payment.php
		return tx.Exec(`
			UPDATE payment_ftr
			SET approve_by = ?, approve_date = ?, status = 'Approved'
			WHERE payment_ftr_id = ?`, user, at, number).Error
	})
}

// splitLines splits a GROUP_CONCAT(... SEPARATOR '\n') into its values ([] for "").
func splitLines(text string) []string {
	if text == "" {
		return []string{}
	}
	return strings.Split(text, "\n")
}

// numberOf reads a number scanned into a map (the driver gives []byte, float64 or int64).
func numberOf(value interface{}) float64 {
	switch number := value.(type) {
	case float64:
		if number == 0 {
			return 0 // not -0
		}
		return number
	case float32:
		return numberOf(float64(number))
	case int64:
		return float64(number)
	case int:
		return float64(number)
	case []byte:
		return parseNumber(string(number))
	case string:
		return parseNumber(number)
	}
	return 0
}
