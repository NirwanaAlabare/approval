package models

import (
	"gorm.io/gorm"
)

// Payment Voucher Expense = ap_dev/module/AP/approve-pv.php ("APPROVE PAYMENT VOUCHER"). One queue of three voucher
// types:
//   - Biaya: expense vouchers (tbl_pv_h + lines in tbl_pv), draft -> Approved (approvepv.php); the cancel
//     (cancelpv.php) also gives the memo back (memo_h APPROVED, no_pv emptied);
//   - DP and CBD: the second approval of the payment vouchers DP / CBD that Payment Voucher AP (First Approval)
//     approved, FIRST APPROVED -> SECOND APPROVED (second_approve_dp.php / second_approve_cbd.php); they cancel like
//     on that page (cancelkbondp.php / cancelkboncbd.php).

const pvTypeExpense = "Biaya"

var PaymentVoucherExpenseApproval = FinanceApprovalKind{
	MenuCode:    "payment-voucher-expense",
	Name:        "Payment Voucher Expense",
	ListWaiting: listPaymentVoucherExpenses,
	Detail:      paymentVoucherExpenseDetail,
	Approve:     approvePaymentVoucherExpense,
	Cancel:      cancelPaymentVoucherExpense,
}

var paymentVoucherExpenseTypes = []string{pvTypeExpense, pvTypeDP, pvTypeCBD}

func paymentVoucherExpenseType(key string) (string, string, error) {
	voucherType, number := splitTypedNumber(key)
	for _, known := range paymentVoucherExpenseTypes {
		if known == voucherType && number != "" {
			return voucherType, number, nil
		}
	}
	return "", "", ActionError{Message: paymentVoucherAPName + " " + number + " not found"}
}

func listPaymentVoucherExpenses(db *gorm.DB) ([]FinanceDocument, error) {
	// getApprovalBiaya: the total is computed from the lines.
	var rows []voucherRow
	err := db.Raw(`
		SELECT a.no_pv AS number,
			` + sqlDate("MIN(a.pv_date)") + ` AS date,
			` + sqlDate("MAX(b.due_date)") + ` AS due_date,
			COALESCE(MIN(a.nama_supp), '') AS party,
			COALESCE(MIN(a.curr), '') AS currency,
			COALESCE(ROUND(SUM((b.amount + (b.amount * b.ppn / 100) - (b.amount * b.pph / 100))
				- (b.ded_add + (b.ded_add * b.ppn / 100) - (b.ded_add * b.pph / 100))), 2), 0) AS total,
			COALESCE(MIN(a.create_by), '') AS created_by,
			` + sqlDateTime("MIN(a.create_date)") + ` AS created_date,
			COALESCE(MIN(a.supp_doc), '') AS invoice
		FROM tbl_pv_h a
		INNER JOIN tbl_pv b ON b.no_pv = a.no_pv
		WHERE a.status = 'draft'
		GROUP BY a.no_pv`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	documents := []FinanceDocument{}
	for _, row := range rows {
		documents = append(documents, row.document(pvTypeExpense))
	}
	// getApprovalDp / getApprovalCbd at the second step.
	for _, voucherType := range []string{pvTypeDP, pvTypeCBD} {
		typed, err := paymentVoucherAPSecond.listOfType(db, voucherType)
		if err != nil {
			return nil, err
		}
		for _, row := range typed {
			documents = append(documents, row.document(voucherType))
		}
	}
	sortByWaitingSince(documents)
	return documents, nil
}

func paymentVoucherExpenseDetail(db *gorm.DB, key string) (FinanceDocumentDetail, error) {
	voucherType, number, err := paymentVoucherExpenseType(key)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	var detail FinanceDocumentDetail
	switch voucherType {
	case pvTypeExpense:
		detail, err = expenseVoucherDetail(db, number)
	case pvTypeDP:
		detail, err = downPaymentVoucherDetail(db, number)
	case pvTypeCBD:
		detail, err = cashBeforeDeliveryVoucherDetail(db, number)
	}
	detail.Number = key
	return detail, err
}

// expenseVoucherDetail is ajax_pv.php: the lines with an amount, and the amounts of the header.
func expenseVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	var header struct {
		Found       int
		Status      string
		Date        *string
		Party       string
		Currency    string
		Document    string
		Description string
		CreatedBy   string
		CreatedDate *string
		Subtotal    float64
		Adjust      float64
		Ppn         float64
		Pph         float64
		Total       float64
	}
	if err := db.Raw(`
		SELECT COUNT(*) AS found, COALESCE(MIN(status), '') AS status,
			`+sqlDate("MIN(pv_date)")+` AS date,
			COALESCE(MIN(nama_supp), '') AS party, COALESCE(MIN(curr), '') AS currency,
			COALESCE(MIN(supp_doc), '') AS document, COALESCE(MIN(deskripsi), '') AS description,
			COALESCE(MIN(create_by), '') AS created_by, `+sqlDateTime("MIN(create_date)")+` AS created_date,
			COALESCE(SUM(subtotal), 0) AS subtotal, COALESCE(SUM(adjust), 0) AS adjust,
			COALESCE(SUM(ppn), 0) AS ppn, COALESCE(SUM(pph), 0) AS pph, COALESCE(SUM(total), 0) AS total
		FROM tbl_pv_h
		WHERE no_pv = ?`, number).Scan(&header).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	if header.Found == 0 {
		return FinanceDocumentDetail{}, ActionError{Message: paymentVoucherAPName + " " + number + " not found"}
	}
	rows, err := scanRows(db, `
		SELECT CONCAT(b.no_coa, ' ', b.nama_coa) AS nama_coa,
			COALESCE(pc.nama_pc, '') AS nama_pc,
			IF(c.cc_name IS NULL, '-', CONCAT(c.no_cc, ' - ', c.cc_name)) AS cc_name,
			IF(a.reff_doc = '', '-', a.reff_doc) AS reff_doc,
			`+sqlDate("a.reff_date")+` AS reff_date,
			IF(a.deskripsi = '', '-', a.deskripsi) AS deskripsi,
			a.amount, a.ded_add,
			`+sqlDate("a.due_date")+` AS due_date
		FROM tbl_pv a
		INNER JOIN mastercoa_v2 b ON b.no_coa = a.coa
		LEFT JOIN b_master_cc c ON c.no_cc = a.no_cc
		LEFT JOIN master_pc pc ON pc.kode_pc = a.profit_center
		WHERE a.no_pv = ? AND (a.amount != 0 OR a.ded_add != 0)
		ORDER BY a.id ASC`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	currency := header.Currency
	return FinanceDocumentDetail{
		Status: header.Status,
		Facts: []FinanceFact{
			dateFact("Payment voucher date", header.Date),
			textFact("Supplier", header.Party),
			textFact("Currency", currency),
			textFact("Supplier document", header.Document),
			textFact("Description", header.Description),
			textFact("Created by", header.CreatedBy),
			dateTimeFact("Created at", header.CreatedDate),
		},
		Tables: []FinanceTable{table("Lines", []FinanceColumn{
			textColumn("nama_coa", "COA name"),
			textColumn("nama_pc", "Profit center"),
			textColumn("cc_name", "Cost center"),
			textColumn("reff_doc", "Reff doc"),
			dateColumn("reff_date", "Reff date"),
			textColumn("deskripsi", "Description"),
			amountColumn("amount", "Amount"),
			amountColumn("ded_add", "Deduction / addition"),
			dateColumn("due_date", "Due date"),
		}, rows)},
		Summary: []FinanceSummaryLine{
			{Label: "Total without tax", Currency: currency, Amount: header.Subtotal},
			{Label: "Addition / deduction", Currency: currency, Amount: header.Adjust},
			{Label: "PPN", Currency: currency, Amount: header.Ppn},
			{Label: "PPh", Currency: currency, Amount: header.Pph},
			{Label: "Total", Currency: currency, Amount: header.Total, IsMain: true},
		},
	}, nil
}

func approvePaymentVoucherExpense(db *gorm.DB, key, user, at string) error {
	voucherType, number, err := paymentVoucherExpenseType(key)
	if err != nil {
		return err
	}
	return db.Transaction(func(tx *gorm.DB) error {
		if voucherType != pvTypeExpense {
			// second_approve_dp.php / second_approve_cbd.php
			header, lines := "kontrabon_h_dp", "kontrabon_dp"
			if voucherType == pvTypeCBD {
				header, lines = "kontrabon_h_cbd", "kontrabon_cbd"
			}
			if err := requireStatus(tx, header, "no_kbon", number, paymentVoucherAPName, "FIRST APPROVED", "approved"); err != nil {
				return err
			}
			return execAll(tx,
				statement{`UPDATE ` + lines + ` SET status = 'SECOND APPROVED', confirm_user = ?, confirm_date = ?
					WHERE no_kbon = ?`, []interface{}{user, at, number}},
				statement{`UPDATE ` + header + ` SET status = 'SECOND APPROVED', confirm_user = ?, confirm_date = ?,
					second_approve_user = ?, second_approve_date = ? WHERE no_kbon = ?`,
					[]interface{}{user, at, user, at, number}},
			)
		}
		// approvepv.php
		if err := requireStatus(tx, "tbl_pv_h", "no_pv", number, paymentVoucherAPName, "draft", "approved"); err != nil {
			return err
		}
		return tx.Exec(`UPDATE tbl_pv_h SET approve_by = ?, approve_date = ?, status = 'Approved' WHERE no_pv = ?`,
			user, at, number).Error
	})
}

func cancelPaymentVoucherExpense(db *gorm.DB, key, user, at string) error {
	voucherType, number, err := paymentVoucherExpenseType(key)
	if err != nil {
		return err
	}
	return db.Transaction(func(tx *gorm.DB) error {
		if voucherType != pvTypeExpense {
			return cancelDownPaymentVoucher(tx, voucherType, number, user, at, "FIRST APPROVED")
		}
		// cancelpv.php
		if err := requireStatus(tx, "tbl_pv_h", "no_pv", number, paymentVoucherAPName, "draft", "cancelled"); err != nil {
			return err
		}
		return execAll(tx,
			statement{`UPDATE tbl_pv_h SET cancel_by = ?, cancel_date = ?, status = 'Cancel' WHERE no_pv = ?`,
				[]interface{}{user, at, number}},
			statement{`UPDATE memo_h SET status = 'APPROVED', no_pv = NULL WHERE no_pv = ?`, []interface{}{number}},
		)
	})
}
