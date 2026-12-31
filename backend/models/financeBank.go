package models

import (
	"gorm.io/gorm"
)

// Incoming Bank and Outgoing Bank = the draft bank transactions of the AP module, approved to Approved together with
// their journal (tbl_list_journal, no_journal = the document number).
//
//   - Incoming Bank: ap_dev/module/AP/approve-inbank.php (tbl_bankin_arcollection; detail ajaxbankin.php, approve
//     approve_inbank.php, cancel cancel_inbank.php).
//   - Outgoing Bank: ap_dev/module/AP/approve_bank_out.php (b_bankout_h; detail ajaxbankout.php, approve
//     update_bank_out.php, cancel cancel_bank_out.php).
//
// The PHP cancel rule (bank_post_rule.php) lets a Draft document be cancelled freely; the pages only list Draft
// documents, so here both approve and cancel require Draft.

var IncomingBankApproval = FinanceApprovalKind{
	MenuCode:    "incoming-bank",
	Name:        "Incoming Bank",
	ListWaiting: listIncomingBanks,
	Detail:      incomingBankDetail,
	Approve:     approveIncomingBank,
	Cancel:      cancelIncomingBank,
}

var OutgoingBankApproval = FinanceApprovalKind{
	MenuCode:    "outgoing-bank",
	Name:        "Outgoing Bank",
	ListWaiting: listOutgoingBanks,
	Detail:      outgoingBankDetail,
	Approve:     approveOutgoingBank,
	Cancel:      cancelOutgoingBank,
}

// bankRow is one bank transaction of a queue.
type bankRow struct {
	Number      string
	Date        *string
	Party       string
	Reference   string
	Account     string
	Bank        string
	Currency    string
	Amount      float64
	Description string
	CreatedBy   string
	CreatedDate *string
}

func (r bankRow) document() FinanceDocument {
	return FinanceDocument{
		Number:       r.Number,
		Type:         r.Reference,
		Date:         r.Date,
		Party:        r.Party,
		Description:  r.Description,
		References:   nonEmpty(r.Bank, r.Account),
		CreatedBy:    r.CreatedBy,
		CreatedDate:  r.CreatedDate,
		WaitingSince: r.CreatedDate,
		Totals:       []CurrencyTotal{{Currency: r.Currency, Total: r.Amount}},
	}
}

func bankDocuments(rows []bankRow) []FinanceDocument {
	documents := make([]FinanceDocument, 0, len(rows))
	for _, row := range rows {
		documents = append(documents, row.document())
	}
	sortByWaitingSince(documents)
	return documents
}

// bankHeader is the header of a bank transaction for the detail.
type bankHeader struct {
	Found       int
	Status      string
	Date        *string
	Party       string
	Reference   string
	Account     string
	Bank        string
	Currency    string
	Amount      float64
	Rate        float64
	AmountIDR   float64 `gorm:"column:amount_idr"` // GORM would look for amount_id_r
	Outstanding float64
	Description string
	CreatedBy   string
	CreatedDate *string
}

func (h bankHeader) facts(partyLabel string) []FinanceFact {
	return []FinanceFact{
		dateFact("Date", h.Date),
		textFact(partyLabel, h.Party),
		textFact("Reference", h.Reference),
		textFact("Account", h.Account),
		textFact("Bank", h.Bank),
		textFact("Currency", h.Currency),
		textFact("Description", h.Description),
		textFact("Created by", h.CreatedBy),
		dateTimeFact("Created at", h.CreatedDate),
	}
}

// amountSummary is the summary of a bank detail: Amount, Rate and Equivalent IDR, or only Total Amount.
func (h bankHeader) amountSummary(withRate bool) []FinanceSummaryLine {
	if !withRate {
		return []FinanceSummaryLine{{Label: "Total amount", Currency: h.Currency, Amount: h.Amount, IsMain: true}}
	}
	return []FinanceSummaryLine{
		{Label: "Amount", Currency: h.Currency, Amount: h.Amount, IsMain: true},
		{Label: "Rate", Amount: h.Rate},
		{Label: "Equivalent IDR", Currency: "IDR", Amount: h.AmountIDR},
	}
}

// journalColumns are the usual first columns of a journal table.
var journalCOAColumns = []FinanceColumn{
	textColumn("id_coa", "No COA"),
	textColumn("coa_name", "COA name"),
	textColumn("profit_center", "Profit center"),
	textColumn("cost_center", "Cost center"),
}

// --- Incoming Bank -----------------------------------------------------------------------------------------------

func listIncomingBanks(db *gorm.DB) ([]FinanceDocument, error) {
	var rows []bankRow
	err := db.Raw(`
		SELECT doc_num AS number,
			` + sqlDate("MIN(date)") + ` AS date,
			COALESCE(MIN(customer), '') AS party,
			COALESCE(MIN(ref_data), '') AS reference,
			COALESCE(MIN(akun), '') AS account,
			COALESCE(MIN(bank), '') AS bank,
			COALESCE(MIN(curr), '') AS currency,
			COALESCE(MIN(amount), 0) AS amount,
			COALESCE(MIN(deskripsi), '') AS description,
			COALESCE(MIN(create_by), '') AS created_by,
			` + sqlDateTime("MIN(create_date)") + ` AS created_date
		FROM tbl_bankin_arcollection
		WHERE status = 'Draft'
		GROUP BY doc_num`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return bankDocuments(rows), nil
}

func incomingBankDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	var header bankHeader
	if err := db.Raw(`
		SELECT COUNT(*) AS found, COALESCE(MIN(status), '') AS status, `+sqlDate("MIN(date)")+` AS date,
			COALESCE(MIN(customer), '') AS party, COALESCE(MIN(ref_data), '') AS reference,
			COALESCE(MIN(akun), '') AS account, COALESCE(MIN(bank), '') AS bank, COALESCE(MIN(curr), '') AS currency,
			COALESCE(MIN(amount), 0) AS amount, COALESCE(MIN(rate), 0) AS rate, COALESCE(MIN(eqv_idr), 0) AS amount_idr,
			COALESCE(MIN(outstanding), 0) AS outstanding, COALESCE(MIN(deskripsi), '') AS description,
			COALESCE(MIN(create_by), '') AS created_by, `+sqlDateTime("MIN(create_date)")+` AS created_date
		FROM tbl_bankin_arcollection
		WHERE doc_num = ?`, number).Scan(&header).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	if header.Found == 0 {
		return FinanceDocumentDetail{}, ActionError{Message: "Incoming Bank " + number + " not found"}
	}
	// ajaxbankin.php: the journal without the old versions of edited rows and without empty rows.
	rows, err := scanRows(db, `
		SELECT no_coa AS id_coa, nama_coa AS coa_name, CONCAT(id_pc, ' - ', nama_pc) AS profit_center,
			IF(no_costcenter = '-', '-', CONCAT(no_costcenter, ' - ', nama_costcenter)) AS cost_center,
			IF(a.reff_doc = '', '-', a.reff_doc) AS reff_doc, `+sqlDate("a.reff_date")+` AS reff_date,
			buyer, no_ws, curr, debit, credit, debit_idr, credit_idr, a.keterangan
		FROM tbl_list_journal a
		LEFT JOIN master_pc b ON b.kode_pc = a.profit_center
		WHERE no_journal = ? AND a.status != 'Updated' AND (debit + credit) > 0
		ORDER BY a.id ASC`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// The columns depend on where the money comes from, like the PHP tables.
	var columns []FinanceColumn
	switch header.Reference {
	case "Bank Keluar":
		columns = append(append([]FinanceColumn{}, journalCOAColumns...),
			textColumn("reff_doc", "Reff doc"), dateColumn("reff_date", "Reff date"), textColumn("curr", "Curr"),
			amountColumn("debit", "Debit"), amountColumn("credit", "Credit"), textColumn("keterangan", "Description"))
	case "AR Collection":
		columns = append(append([]FinanceColumn{}, journalCOAColumns...),
			textColumn("curr", "Curr"), amountColumn("credit", "Credit"), amountColumn("debit", "Debit"),
			amountColumn("credit_idr", "Credit IDR"), amountColumn("debit_idr", "Debit IDR"),
			textColumn("keterangan", "Description"))
	default:
		columns = append(append([]FinanceColumn{}, journalCOAColumns...),
			textColumn("buyer", "Buyer"), textColumn("no_ws", "WS"), textColumn("curr", "Curr"),
			amountColumn("debit", "Debit"), amountColumn("credit", "Credit"), textColumn("keterangan", "Description"))
	}
	withRate := header.Reference == "Bank Keluar" || header.Reference == "AR Collection"
	return FinanceDocumentDetail{
		Number:  number,
		Status:  header.Status,
		Facts:   header.facts("Customer"),
		Tables:  []FinanceTable{table("Journal", columns, rows)},
		Summary: header.amountSummary(withRate),
	}, nil
}

func approveIncomingBank(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, "tbl_bankin_arcollection", "doc_num", number, "Incoming Bank", "Draft", "approved"); err != nil {
			return err
		}
		// approve_inbank.php
		if err := tx.Exec(`UPDATE tbl_bankin_arcollection SET approve_by = ?, approve_date = ?, status = 'Approved'
			WHERE doc_num = ?`, user, at, number).Error; err != nil {
			return err
		}
		return approveJournal(tx, number, user, at)
	})
}

func cancelIncomingBank(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, "tbl_bankin_arcollection", "doc_num", number, "Incoming Bank", "Draft", "cancelled"); err != nil {
			return err
		}
		// cancel_inbank.php
		if err := tx.Exec(`UPDATE tbl_bankin_arcollection SET cancel_by = ?, cancel_date = ?, status = 'Cancel'
			WHERE doc_num = ?`, user, at, number).Error; err != nil {
			return err
		}
		if err := tx.Exec(`INSERT INTO tbl_list_journal_cancel (SELECT * FROM tbl_list_journal WHERE no_journal = ?)`,
			number).Error; err != nil {
			return err
		}
		if err := tx.Exec(`UPDATE b_reportbank SET status = 'Cancel' WHERE no_doc = ?`, number).Error; err != nil {
			return err
		}
		if err := tx.Exec(`DELETE FROM tbl_list_journal WHERE no_journal = ?`, number).Error; err != nil {
			return err
		}
		// The outgoing bank documents this one collected can be used again, unless another active incoming bank
		// document still uses them.
		var outgoing []string
		if err := tx.Raw(`SELECT DISTINCT no_reff FROM b_bankin_none WHERE no_bankin = ? AND no_reff LIKE 'BK/%'`,
			number).Scan(&outgoing).Error; err != nil {
			return err
		}
		for _, bankOut := range outgoing {
			if err := tx.Exec(`
				UPDATE b_bankout_h b SET b.stat_bi = 'N'
				WHERE b.no_bankout = ?
					AND NOT EXISTS (
						SELECT 1 FROM b_bankin_none n
						INNER JOIN tbl_bankin_arcollection a ON a.doc_num = n.no_bankin
						WHERE n.no_reff = b.no_bankout AND a.status != 'Cancel'
					)`, bankOut).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

// --- Outgoing Bank -----------------------------------------------------------------------------------------------

func listOutgoingBanks(db *gorm.DB) ([]FinanceDocument, error) {
	var rows []bankRow
	err := db.Raw(`
		SELECT no_bankout AS number,
			` + sqlDate("MIN(bankout_date)") + ` AS date,
			COALESCE(MIN(nama_supp), '') AS party,
			COALESCE(IF(MIN(reff_doc) = 'Payment', 'List Payment', MIN(reff_doc)), '') AS reference,
			COALESCE(MIN(akun), '') AS account,
			COALESCE(MIN(bank), '') AS bank,
			COALESCE(MIN(curr), '') AS currency,
			COALESCE(MIN(amount), 0) AS amount,
			COALESCE(MIN(deskripsi), '') AS description,
			COALESCE(MIN(create_by), '') AS created_by,
			` + sqlDateTime("MIN(create_date)") + ` AS created_date
		FROM b_bankout_h
		WHERE status = 'Draft'
		GROUP BY no_bankout`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return bankDocuments(rows), nil
}

func outgoingBankDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	var header bankHeader
	if err := db.Raw(`
		SELECT COUNT(*) AS found, COALESCE(MIN(status), '') AS status, `+sqlDate("MIN(bankout_date)")+` AS date,
			COALESCE(MIN(nama_supp), '') AS party,
			COALESCE(IF(MIN(reff_doc) = 'Payment', 'List Payment', MIN(reff_doc)), '') AS reference,
			COALESCE(MIN(akun), '') AS account, COALESCE(MIN(bank), '') AS bank, COALESCE(MIN(curr), '') AS currency,
			COALESCE(MIN(amount), 0) AS amount, COALESCE(MIN(rate), 0) AS rate, COALESCE(MIN(eqv_idr), 0) AS amount_idr,
			COALESCE(MIN(outstanding), 0) AS outstanding, COALESCE(MIN(deskripsi), '') AS description,
			COALESCE(MIN(create_by), '') AS created_by, `+sqlDateTime("MIN(create_date)")+` AS created_date
		FROM b_bankout_h
		WHERE no_bankout = ?`, number).Scan(&header).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	if header.Found == 0 {
		return FinanceDocumentDetail{}, ActionError{Message: "Outgoing Bank " + number + " not found"}
	}
	// ajaxbankout.php reads the cancelled journal when the document has no journal any more.
	journal := "tbl_list_journal"
	var count int64
	if err := db.Raw(`SELECT COUNT(*) FROM tbl_list_journal WHERE no_journal = ?`, number).Scan(&count).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	if count == 0 {
		journal = "tbl_list_journal_cancel"
	}
	rows, err := scanRows(db, `
		SELECT no_coa AS id_coa, nama_coa AS coa_name, CONCAT(id_pc, ' - ', nama_pc) AS profit_center,
			IF(no_costcenter = '-', '-', CONCAT(no_costcenter, ' - ', nama_costcenter)) AS cost_center,
			reff_doc, `+sqlDate("reff_date")+` AS reff_date, buyer, no_ws, curr, debit, credit,
			debit * rate AS debit_idr, credit * rate AS credit_idr, a.keterangan
		FROM `+journal+` a
		LEFT JOIN master_pc b ON b.kode_pc = a.profit_center
		WHERE no_journal = ? AND a.status != 'Updated'
		ORDER BY a.id ASC`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	withRate := header.Reference == "Payment Voucher" || header.Reference == "List Payment"
	columns := append(append([]FinanceColumn{}, journalCOAColumns...),
		textColumn("buyer", "Buyer"), textColumn("no_ws", "WS"), textColumn("curr", "Curr"),
		amountColumn("debit", "Debit"), amountColumn("credit", "Credit"), textColumn("keterangan", "Description"))
	if withRate {
		columns = append(append([]FinanceColumn{}, journalCOAColumns...),
			textColumn("reff_doc", "Reff doc"), dateColumn("reff_date", "Reff date"), textColumn("curr", "Curr"),
			amountColumn("debit", "Debit"), amountColumn("credit", "Credit"),
			amountColumn("debit_idr", "Debit IDR"), amountColumn("credit_idr", "Credit IDR"),
			textColumn("keterangan", "Description"))
	}
	return FinanceDocumentDetail{
		Number:  number,
		Status:  header.Status,
		Facts:   header.facts("Supplier"),
		Tables:  []FinanceTable{table("Journal", columns, rows)},
		Summary: header.amountSummary(withRate),
	}, nil
}

func approveOutgoingBank(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, "b_bankout_h", "no_bankout", number, "Outgoing Bank", "Draft", "approved"); err != nil {
			return err
		}
		// update_bank_out.php
		if err := tx.Exec(`UPDATE b_bankout_h SET approve_by = ?, approve_date = ?, status = 'Approved'
			WHERE no_bankout = ?`, user, at, number).Error; err != nil {
			return err
		}
		return approveJournal(tx, number, user, at)
	})
}

func cancelOutgoingBank(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, "b_bankout_h", "no_bankout", number, "Outgoing Bank", "Draft", "cancelled"); err != nil {
			return err
		}
		// cancel_bank_out.php
		if err := tx.Exec(`UPDATE b_bankout_h SET cancel_by = ?, cancel_date = ?, status = 'Cancel' WHERE no_bankout = ?`,
			user, at, number).Error; err != nil {
			return err
		}
		// The journal is reversed once, dated on the cancel (the Reverse rows themselves are not reversed again).
		reversed, err := hasReverseJournal(tx, number)
		if err != nil {
			return err
		}
		if !reversed {
			if err := tx.Exec(`INSERT INTO tbl_list_journal (`+journalReverseColumns+`)
				SELECT no_journal, ?, CONCAT('Reverse ', type_journal), no_coa, nama_coa, no_costcenter,
					nama_costcenter, reff_doc, reff_date, faktur_pajak, tgl_faktur_pajak, buyer, no_ws, curr, rate,
					credit, debit, credit_idr, debit_idr,
					status, keterangan, create_by, create_date, ?, CURRENT_TIMESTAMP(), cancel_by, cancel_date,
					created_at, updated_at, profit_center, supplier
				FROM tbl_list_journal
				WHERE no_journal = ? AND type_journal NOT LIKE '%Reverse%'`, at, user, number).Error; err != nil {
				return err
			}
		}
		return execAll(tx,
			statement{`INSERT INTO tbl_list_journal_cancel SELECT * FROM tbl_list_journal WHERE no_journal = ?`,
				[]interface{}{number}},
			statement{`UPDATE b_reportbank SET status = 'Cancel' WHERE no_doc = ?`, []interface{}{number}},
			statement{`UPDATE b_bankout_det SET for_balance = '0' WHERE no_bankout = ?`, []interface{}{number}},
			statement{"UPDATE `status` SET no_pay = '', tgl_pay = '' WHERE no_pay = ?", []interface{}{number}},
			statement{`UPDATE tbl_pv_h INNER JOIN b_bankout_det ON b_bankout_det.no_reff = tbl_pv_h.no_pv
				SET tbl_pv_h.outstanding = tbl_pv_h.total WHERE b_bankout_det.no_bankout = ?`, []interface{}{number}},
			statement{`UPDATE list_payment INNER JOIN b_bankout_det ON b_bankout_det.no_reff = list_payment.no_payment
				SET list_payment.status = 'Closed' WHERE b_bankout_det.no_bankout = ?`, []interface{}{number}},
			statement{`UPDATE memo_h SET no_bankout = '', status = 'PAYMENT DRAFT' WHERE no_bankout = ?`,
				[]interface{}{number}},
		)
	})
}
