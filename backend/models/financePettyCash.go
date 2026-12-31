package models

import (
	"gorm.io/gorm"
)

// Petty Cash In and Petty Cash Out = the draft petty cash transactions of the AP module, approved to Approved
// together with their journal (tbl_list_journal, no_journal = the document number).
//
//   - Petty Cash In: ap_dev/module/AP/approve-petty-cashin.php (c_petty_cashin_h; detail ajaxpettyin.php, approve
//     approvepetcashin.php, cancel cancelpetcashin.php).
//   - Petty Cash Out: ap_dev/module/AP/approve-petty-cashout.php (c_petty_cashout_h; detail ajaxpettyout.php,
//     approve approvepetcashout.php, cancel cancelpetcashout.php).
//
// The PHP cancels refuse only a document that is already cancelled; the pages list draft documents only, so here
// approve and cancel both require draft.

type pettyCash struct {
	name         string
	header       string
	numberColumn string
	dateColumn   string
}

var pettyCashIn = pettyCash{name: "Petty Cash In", header: "c_petty_cashin_h", numberColumn: "no_pci", dateColumn: "tgl_pci"}
var pettyCashOut = pettyCash{name: "Petty Cash Out", header: "c_petty_cashout_h", numberColumn: "no_pco", dateColumn: "tgl_pco"}

var PettyCashInApproval = FinanceApprovalKind{
	MenuCode:    "petty-cash-in",
	Name:        pettyCashIn.name,
	ListWaiting: pettyCashIn.list,
	Detail:      pettyCashInDetail,
	Approve:     pettyCashIn.approve,
	Cancel:      pettyCashIn.cancel,
}

var PettyCashOutApproval = FinanceApprovalKind{
	MenuCode:    "petty-cash-out",
	Name:        pettyCashOut.name,
	ListWaiting: pettyCashOut.list,
	Detail:      pettyCashOutDetail,
	Approve:     pettyCashOut.approve,
	Cancel:      pettyCashOut.cancel,
}

// pettyCashRow is a petty cash document as the queue and the detail read it.
type pettyCashRow struct {
	Found       int
	Number      string
	Status      string
	Date        *string
	Reference   string
	ReffDoc     string
	OtherDoc    string
	Party       string
	Account     string
	Currency    string
	Amount      float64
	Description string
	CreatedBy   string
	CreatedDate *string
}

// columns are the header columns of the document; Petty Cash In has documents where Petty Cash Out has a supplier.
func (p pettyCash) columns() string {
	party := "''"
	documents := "COALESCE(MIN(a.reff_doc), '') AS reff_doc, COALESCE(MIN(a.oth_doc), '') AS other_doc"
	if p.header == pettyCashOut.header {
		party = "MIN(a.nama_supp)"
		documents = "COALESCE(MIN(a.reff_doc), '') AS reff_doc, '' AS other_doc"
	}
	return `a.` + p.numberColumn + ` AS number,
		COALESCE(MIN(a.status), '') AS status,
		` + sqlDate("MIN(a."+p.dateColumn+")") + ` AS date,
		COALESCE(MIN(a.reff), '') AS reference,
		` + documents + `,
		COALESCE(` + party + `, '') AS party,
		COALESCE(MIN(b.nama_coa), '') AS account,
		COALESCE(MIN(a.curr), '') AS currency,
		COALESCE(MIN(a.amount), 0) AS amount,
		COALESCE(MIN(a.deskripsi), '') AS description,
		COALESCE(MIN(a.create_by), '') AS created_by,
		` + sqlDateTime("MIN(a.create_date)") + ` AS created_date`
}

func (p pettyCash) list(db *gorm.DB) ([]FinanceDocument, error) {
	var rows []pettyCashRow
	err := db.Raw(`
		SELECT ` + p.columns() + `
		FROM ` + p.header + ` a
		LEFT JOIN mastercoa_v2 b ON b.no_coa = a.coa_akun
		WHERE a.status = 'draft'
		GROUP BY a.` + p.numberColumn).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	documents := make([]FinanceDocument, 0, len(rows))
	for _, row := range rows {
		documents = append(documents, FinanceDocument{
			Number:       row.Number,
			Type:         row.Reference,
			Date:         row.Date,
			Party:        row.Party,
			Description:  row.Description,
			References:   nonEmpty(row.document(), row.Account),
			CreatedBy:    row.CreatedBy,
			CreatedDate:  row.CreatedDate,
			WaitingSince: row.CreatedDate,
			// The petty cash is in IDR (the PHP shows no currency).
			Totals: []CurrencyTotal{{Currency: currencyOrIDR(row.Currency), Total: row.Amount}},
		})
	}
	sortByWaitingSince(documents)
	return documents, nil
}

// document is the reference document the PHP list shows: for reference None the other document.
func (r pettyCashRow) document() string {
	if r.Reference == "None" {
		return r.OtherDoc
	}
	return r.ReffDoc
}

func currencyOrIDR(currency string) string {
	if currency == "" {
		return "IDR"
	}
	return currency
}

func (p pettyCash) readHeader(db *gorm.DB, number string) (pettyCashRow, error) {
	var row pettyCashRow
	err := db.Raw(`
		SELECT COUNT(*) AS found, `+p.columns()+`
		FROM `+p.header+` a
		LEFT JOIN mastercoa_v2 b ON b.no_coa = a.coa_akun
		WHERE a.`+p.numberColumn+` = ?`, number).Scan(&row).Error
	if err == nil && row.Found == 0 {
		err = ActionError{Message: p.name + " " + number + " not found"}
	}
	return row, err
}

func (p pettyCash) facts(row pettyCashRow) []FinanceFact {
	facts := []FinanceFact{dateFact("Date", row.Date), textFact("Reference", row.Reference)}
	if row.Party != "" {
		facts = append(facts, textFact("Supplier", row.Party))
	}
	return append(facts,
		textFact("Reference document", row.document()),
		textFact("Account", row.Account),
		textFact("Description", row.Description),
		textFact("Created by", row.CreatedBy),
		dateTimeFact("Created at", row.CreatedDate),
	)
}

func pettyCashInDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := pettyCashIn.readHeader(db, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// ajaxpettyin.php: Cash Out documents have their lines in c_petty_cashin_det, the others in _none.
	var lines FinanceTable
	if header.Reference == "Cash Out" {
		rows, err := scanRows(db, `
			SELECT DISTINCT IF(a.no_coa = '-', '-', CONCAT(b.no_coa, ' ', b.nama_coa)) AS coa,
				IF(a.reff_doc = '', '-', a.reff_doc) AS reff_doc, `+sqlDate("a.reff_date")+` AS reff_date,
				IF(a.deskripsi = '', '-', a.deskripsi) AS deskripsi, a.debit, a.credit
			FROM c_petty_cashin_det a
			LEFT JOIN mastercoa_v2 b ON b.no_coa = a.no_coa
			WHERE a.no_pci = ?`, number)
		if err != nil {
			return FinanceDocumentDetail{}, err
		}
		lines = table("Lines", []FinanceColumn{
			textColumn("coa", "COA"), textColumn("reff_doc", "Reff doc"), dateColumn("reff_date", "Reff date"),
			textColumn("deskripsi", "Description"), amountColumn("debit", "Debit"), amountColumn("credit", "Credit"),
		}, rows)
	} else {
		rows, err := scanRows(db, `
			SELECT DISTINCT IF(a.no_coa = '-', '-', CONCAT(b.no_coa, ' ', b.nama_coa)) AS coa,
				IF(a.no_costcenter = '-', '-', c.cc_name) AS cost_center,
				IF(a.buyer = '', '-', a.buyer) AS buyer, IF(a.no_ws = '', '-', a.no_ws) AS no_ws,
				a.curr, a.debit, a.credit
			FROM c_petty_cashin_none a
			LEFT JOIN mastercoa_v2 b ON b.no_coa = a.no_coa
			LEFT JOIN b_master_cc c ON c.no_cc = a.no_costcenter
			WHERE a.no_pci = ?`, number)
		if err != nil {
			return FinanceDocumentDetail{}, err
		}
		lines = table("Lines", []FinanceColumn{
			textColumn("coa", "COA"), textColumn("cost_center", "Cost center"), textColumn("buyer", "Buyer"),
			textColumn("no_ws", "WS"), textColumn("curr", "Curr"), amountColumn("debit", "Debit"),
			amountColumn("credit", "Credit"),
		}, rows)
	}
	return FinanceDocumentDetail{
		Number: number,
		Status: header.Status,
		Facts:  pettyCashIn.facts(header),
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Total amount", Currency: currencyOrIDR(header.Currency), Amount: header.Amount, IsMain: true},
		},
	}, nil
}

func pettyCashOutDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := pettyCashOut.readHeader(db, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	var tables []FinanceTable
	// ajaxpettyout.php: payment vouchers, list payments and FTRs have their lines in c_petty_cashout_det with
	// adjustments in c_petty_cashout_adj_det; the others in c_petty_cashout_none.
	switch header.Reference {
	case "Payment Voucher", "List Payment", "FTR (CBD / DP)":
		label := "PV"
		if header.Reference == "FTR (CBD / DP)" {
			label = "FTR"
		} else if header.Reference == "List Payment" {
			label = "LP"
		}
		rows, err := scanRows(db, `
			SELECT no_reff, `+sqlDate("reff_date")+` AS reff_date, `+sqlDate("due_date")+` AS due_date,
				dpp, ppn, pph, total, amount
			FROM c_petty_cashout_det
			WHERE no_pco = ?
			ORDER BY id ASC`, number)
		if err != nil {
			return FinanceDocumentDetail{}, err
		}
		adjustments, err := scanRows(db, `
			SELECT CONCAT(b.no_coa, ' ', b.nama_coa) AS coa, IF(a.reff_doc = '', '-', a.reff_doc) AS reff_doc,
				`+sqlDate("a.reff_date")+` AS reff_date, a.deskripsi, a.t_credit, a.t_debit
			FROM c_petty_cashout_adj_det a
			LEFT JOIN mastercoa_v2 b ON b.no_coa = a.id_coa
			WHERE a.no_pco = ?
			ORDER BY a.id ASC`, number)
		if err != nil {
			return FinanceDocumentDetail{}, err
		}
		tables = append(tables, table(header.Reference, []FinanceColumn{
			textColumn("no_reff", "No "+label), dateColumn("reff_date", label+" date"), dateColumn("due_date", "Due date"),
			amountColumn("dpp", "DPP"), amountColumn("ppn", "PPN"), amountColumn("pph", "PPh"),
			amountColumn("total", "Total"), amountColumn("amount", "Amount"),
		}, rows))
		if len(adjustments) > 0 {
			tables = append(tables, table("Adjustments", []FinanceColumn{
				textColumn("coa", "COA"), textColumn("reff_doc", "Reff doc"), dateColumn("reff_date", "Reff date"),
				textColumn("deskripsi", "Description"), amountColumn("t_credit", "Credit"), amountColumn("t_debit", "Debit"),
			}, adjustments))
		}
	default:
		rows, err := scanRows(db, `
			SELECT DISTINCT IF(a.no_coa = '-', '-', CONCAT(b.no_coa, ' ', b.nama_coa)) AS coa,
				IF(a.no_costcntr = '-', '-', c.cc_name) AS cost_center,
				IF(a.buyer = '', '-', a.buyer) AS buyer, IF(a.no_ws = '', '-', a.no_ws) AS no_ws,
				a.curr, a.debit, a.credit, a.deskripsi
			FROM c_petty_cashout_none a
			LEFT JOIN mastercoa_v2 b ON b.no_coa = a.no_coa
			LEFT JOIN b_master_cc c ON c.no_cc = a.no_costcntr
			WHERE a.no_pco = ?`, number)
		if err != nil {
			return FinanceDocumentDetail{}, err
		}
		tables = append(tables, table("Lines", []FinanceColumn{
			textColumn("coa", "COA"), textColumn("cost_center", "Cost center"), textColumn("buyer", "Buyer"),
			textColumn("no_ws", "WS"), textColumn("curr", "Curr"), amountColumn("debit", "Debit"),
			amountColumn("credit", "Credit"), textColumn("deskripsi", "Description"),
		}, rows))
	}
	return FinanceDocumentDetail{
		Number: number,
		Status: header.Status,
		Facts:  pettyCashOut.facts(header),
		Tables: tables,
		Summary: []FinanceSummaryLine{
			{Label: "Total amount", Currency: currencyOrIDR(header.Currency), Amount: header.Amount, IsMain: true},
		},
	}, nil
}

func (p pettyCash) approve(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, p.header, p.numberColumn, number, p.name, "draft", "approved"); err != nil {
			return err
		}
		// approvepetcashin.php / approvepetcashout.php
		if err := tx.Exec(`UPDATE `+p.header+` SET approve_by = ?, approve_date = ?, status = 'Approved'
			WHERE `+p.numberColumn+` = ?`, user, at, number).Error; err != nil {
			return err
		}
		return approveJournal(tx, number, user, at)
	})
}

func (p pettyCash) cancel(db *gorm.DB, number, user, at string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := requireStatus(tx, p.header, p.numberColumn, number, p.name, "draft", "cancelled"); err != nil {
			return err
		}
		// cancelpetcashin.php / cancelpetcashout.php
		return execAll(tx,
			statement{`UPDATE ` + p.header + ` SET cancel_by = ?, cancel_date = ?, status = 'Cancel'
				WHERE ` + p.numberColumn + ` = ?`, []interface{}{user, at, number}},
			statement{`INSERT INTO tbl_list_journal_cancel (SELECT * FROM tbl_list_journal WHERE no_journal = ?)`,
				[]interface{}{number}},
			statement{`UPDATE c_report_pettycash SET status = 'Cancel' WHERE no_doc = ?`, []interface{}{number}},
			statement{`DELETE FROM tbl_list_journal WHERE no_journal = ?`, []interface{}{number}},
		)
	})
}
