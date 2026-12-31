package models

import (
	"sort"
	"strconv"

	"gorm.io/gorm"
)

// Payment Voucher AP = the payment vouchers of suppliers (kontra bon) in two approval steps. Ported from
// ap_dev/module/AP/approve-payment-voucher-ap-first.php and -second.php, which share the list endpoint
// ajx_approve-payment-voucher-ap.php, the details ajaxkbon.php / ajaxkbondp.php / ajaxkboncbd.php and the cancels.
//
// One queue holds several voucher types, each with its own tables:
//   - Regular: kontrabon (one row per BPB) + kontrabon_h; only vouchers created from 2026-07-01 with a potongan row;
//   - Installment: one row per installment in kontrabon_h_installment_detail (the voucher is PV-AP/INS/...);
//   - DP and CBD: kontrabon_h_dp / kontrabon_h_cbd (first step only, their second step is Payment Voucher Expense);
//   - Saldo Awal: ap_saldo_payment_voucher.
// The first step approves draft vouchers to FIRST APPROVED, the second FIRST APPROVED ones to SECOND APPROVED.
// Both pages cancel with the same handlers.
//
// The PHP checks nothing before a cancel and runs every statement on its own. Here each document is processed in
// one transaction, and only while it still has the status the page lists (it is locked first).

const (
	pvTypeRegular     = "Regular"
	pvTypeInstallment = "Installment"
	pvTypeDP          = "DP"
	pvTypeCBD         = "CBD"
	pvTypeSaldoAwal   = "Saldo Awal"

	paymentVoucherAPName = "Payment voucher"
)

// paymentVoucherAPStep is one of the two approval steps.
type paymentVoucherAPStep struct {
	second bool
	// The voucher types of the page, in the order of its Type filter.
	types []string
}

func (s paymentVoucherAPStep) waitingStatus() string {
	if s.second {
		return "FIRST APPROVED"
	}
	return "draft"
}

var paymentVoucherAPFirst = paymentVoucherAPStep{types: []string{pvTypeRegular, pvTypeInstallment, pvTypeDP, pvTypeCBD, pvTypeSaldoAwal}}
var paymentVoucherAPSecond = paymentVoucherAPStep{second: true, types: []string{pvTypeRegular, pvTypeInstallment, pvTypeSaldoAwal}}

var PaymentVoucherAPFirstApproval = FinanceApprovalKind{
	MenuCode:    "payment-voucher-ap-first",
	Name:        "Payment Voucher AP (First Approval)",
	ListWaiting: func(db *gorm.DB) ([]FinanceDocument, error) { return paymentVoucherAPFirst.list(db) },
	Detail: func(db *gorm.DB, key string) (FinanceDocumentDetail, error) {
		return paymentVoucherAPFirst.detail(db, key)
	},
	Approve: func(db *gorm.DB, key, user, at string) error { return paymentVoucherAPFirst.approve(db, key, user, at) },
	Cancel:  func(db *gorm.DB, key, user, at string) error { return paymentVoucherAPFirst.cancel(db, key, user, at) },
}

var PaymentVoucherAPSecondApproval = FinanceApprovalKind{
	MenuCode:    "payment-voucher-ap-second",
	Name:        "Payment Voucher AP (Second Approval)",
	ListWaiting: func(db *gorm.DB) ([]FinanceDocument, error) { return paymentVoucherAPSecond.list(db) },
	Detail: func(db *gorm.DB, key string) (FinanceDocumentDetail, error) {
		return paymentVoucherAPSecond.detail(db, key)
	},
	Approve: func(db *gorm.DB, key, user, at string) error {
		return paymentVoucherAPSecond.approve(db, key, user, at)
	},
	Cancel: func(db *gorm.DB, key, user, at string) error { return paymentVoucherAPSecond.cancel(db, key, user, at) },
}

func (s paymentVoucherAPStep) has(voucherType string) bool {
	for _, known := range s.types {
		if known == voucherType {
			return true
		}
	}
	return false
}

// typeOf reads a document key and checks the type belongs to this page.
func (s paymentVoucherAPStep) typeOf(key string) (string, string, error) {
	voucherType, number := splitTypedNumber(key)
	if !s.has(voucherType) || number == "" {
		return "", "", ActionError{Message: paymentVoucherAPName + " " + number + " not found"}
	}
	return voucherType, number, nil
}

// --- Queue -------------------------------------------------------------------------------------------------------

// voucherRow is one voucher of the queue as the queries read it.
type voucherRow struct {
	Number           string
	Parent           string
	InstallmentNo    string
	InstallmentCount string
	Date             *string
	DueDate          *string
	Party            string
	Currency         string
	Total            float64
	CreatedBy        string
	CreatedDate      *string
	WaitingSince     *string
	Invoice          string
	TaxInvoice       string
	PurchaseOrder    string
}

func (r voucherRow) document(voucherType string) FinanceDocument {
	document := FinanceDocument{
		Number:        typedNumber(voucherType, r.Number),
		DisplayNumber: r.Number,
		Type:          voucherType,
		Date:          r.Date,
		Party:         r.Party,
		References:    nonEmpty(r.Invoice, r.TaxInvoice, r.PurchaseOrder),
		CreatedBy:     r.CreatedBy,
		CreatedDate:   r.CreatedDate,
		WaitingSince:  r.WaitingSince,
		Totals:        []CurrencyTotal{{Currency: r.Currency, Total: r.Total}},
		DueDate:       r.DueDate,
	}
	if voucherType == pvTypeInstallment {
		document.Description = "Installment " + r.InstallmentNo + " of " + r.InstallmentCount + " · " + r.Parent
	}
	if document.WaitingSince == nil {
		document.WaitingSince = r.CreatedDate
	}
	return document
}

// waitingSinceColumn is since when a voucher waits on this page: its creation for the first step, its first
// approval for the second.
func (s paymentVoucherAPStep) waitingSinceColumn(alias string) string {
	if s.second {
		return "COALESCE(" + alias + "first_approve_date, " + alias + "create_date)"
	}
	return alias + "create_date"
}

func (s paymentVoucherAPStep) list(db *gorm.DB) ([]FinanceDocument, error) {
	documents := []FinanceDocument{}
	for _, voucherType := range s.types {
		rows, err := s.listOfType(db, voucherType)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			documents = append(documents, row.document(voucherType))
		}
	}
	sortByWaitingSince(documents)
	return documents, nil
}

func (s paymentVoucherAPStep) listOfType(db *gorm.DB, voucherType string) ([]voucherRow, error) {
	var rows []voucherRow
	var err error
	switch voucherType {
	case pvTypeRegular:
		// getApprovalRegular. The PHP groups by no_kbon without aggregates; the BPB rows of a voucher agree on these.
		err = db.Raw(`
			SELECT a.no_kbon AS number,
				`+sqlDate("MIN(a.tgl_kbon)")+` AS date,
				`+sqlDate("MIN(a.tgl_tempo)")+` AS due_date,
				COALESCE(MIN(a.nama_supp), '') AS party,
				COALESCE(MIN(a.curr), '') AS currency,
				COALESCE(MIN(h.total), 0) AS total,
				COALESCE(MIN(a.create_user), '') AS created_by,
				`+sqlDateTime("MIN(h.create_date)")+` AS created_date,
				`+sqlDateTime("MIN("+s.waitingSinceColumn("h.")+")")+` AS waiting_since,
				COALESCE(MIN(a.supp_inv), '') AS invoice,
				COALESCE(MIN(a.no_faktur), '') AS tax_invoice
			FROM kontrabon a
			INNER JOIN kontrabon_h h ON h.no_kbon = a.no_kbon
			INNER JOIN potongan b ON b.no_kbon = a.no_kbon
			WHERE a.no_kbon NOT LIKE 'PV-AP/INS/%' AND h.status = ? AND h.create_date >= '2026-07-01'
			GROUP BY a.no_kbon`, s.waitingStatus()).Scan(&rows).Error
	case pvTypeInstallment:
		// getApprovalInstallment: one row per installment.
		err = db.Raw(`
			SELECT d.no_kbon_det AS number, d.no_kbon AS parent,
				COALESCE(d.cicilan_ke, '') AS installment_no, COALESCE(d.total_cicilan, '') AS installment_count,
				`+sqlDate("h.tgl_kbon")+` AS date,
				`+sqlDate("d.tgl_tempo")+` AS due_date,
				COALESCE(h.nama_supp, '') AS party,
				COALESCE(h.curr, '') AS currency,
				COALESCE(d.total, 0) AS total,
				COALESCE(h.create_user, '') AS created_by,
				`+sqlDateTime("COALESCE(d.create_date, h.create_date)")+` AS created_date,
				`+sqlDateTime(s.waitingSinceColumn("d."))+` AS waiting_since,
				COALESCE(h.supp_inv, '') AS invoice,
				COALESCE(h.no_faktur, '') AS tax_invoice
			FROM kontrabon_h_installment_detail d
			INNER JOIN kontrabon_h h ON h.no_kbon = d.no_kbon
			WHERE h.no_kbon LIKE 'PV-AP/INS/%' AND d.status = ?
			ORDER BY d.no_kbon ASC, d.cicilan_ke ASC`, s.waitingStatus()).Scan(&rows).Error
	case pvTypeDP, pvTypeCBD:
		// getApprovalDp / getApprovalCbd.
		header, purchaseOrder := "kontrabon_h_dp", "''"
		if voucherType == pvTypeCBD {
			header, purchaseOrder = "kontrabon_h_cbd", "COALESCE(no_po, '')"
		}
		err = db.Raw(`
			SELECT no_kbon AS number,
				`+sqlDate("tgl_kbon")+` AS date,
				`+sqlDate("tgl_tempo")+` AS due_date,
				COALESCE(nama_supp, '') AS party,
				COALESCE(curr, '') AS currency,
				COALESCE(total, 0) AS total,
				COALESCE(create_user, '') AS created_by,
				`+sqlDateTime("create_date")+` AS created_date,
				`+sqlDateTime(s.waitingSinceColumn(""))+` AS waiting_since,
				COALESCE(supp_inv, '') AS invoice,
				COALESCE(no_faktur, '') AS tax_invoice,
				`+purchaseOrder+` AS purchase_order
			FROM `+header+`
			WHERE status = ?
			ORDER BY no_kbon ASC`, s.waitingStatus()).Scan(&rows).Error
	case pvTypeSaldoAwal:
		// getApprovalSaldoAwal: a voucher has several rows; its total is their sum.
		err = db.Raw(`
			SELECT no_kbon AS number,
				`+sqlDate("MIN(tgl_kbon)")+` AS date,
				`+sqlDate("MIN(tgl_tempo)")+` AS due_date,
				COALESCE(MIN(nama_supp), '') AS party,
				COALESCE(MIN(curr), '') AS currency,
				COALESCE(SUM(total), 0) AS total,
				COALESCE(MIN(create_user), '') AS created_by,
				`+sqlDateTime("MIN(create_date)")+` AS created_date,
				`+sqlDateTime("MIN("+s.waitingSinceColumn("")+")")+` AS waiting_since
			FROM ap_saldo_payment_voucher
			WHERE status = ?
			GROUP BY no_kbon`, s.waitingStatus()).Scan(&rows).Error
	}
	return rows, err
}

// sortByWaitingSince puts the document waiting longest first (the number breaks ties).
func sortByWaitingSince(documents []FinanceDocument) {
	sort.SliceStable(documents, func(a, b int) bool {
		since := func(document FinanceDocument) string { return stringOrEmpty(document.WaitingSince) }
		if since(documents[a]) != since(documents[b]) {
			return since(documents[a]) < since(documents[b])
		}
		return documents[a].Number < documents[b].Number
	})
}

// --- Detail ------------------------------------------------------------------------------------------------------

func (s paymentVoucherAPStep) detail(db *gorm.DB, key string) (FinanceDocumentDetail, error) {
	voucherType, number, err := s.typeOf(key)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	var detail FinanceDocumentDetail
	switch voucherType {
	case pvTypeRegular:
		detail, err = regularVoucherDetail(db, number)
	case pvTypeInstallment:
		detail, err = installmentVoucherDetail(db, number)
	case pvTypeDP:
		detail, err = downPaymentVoucherDetail(db, number)
	case pvTypeCBD:
		detail, err = cashBeforeDeliveryVoucherDetail(db, number)
	case pvTypeSaldoAwal:
		detail, err = saldoAwalVoucherDetail(db, number)
	}
	detail.Number = key
	return detail, err
}

// voucherHeader is the header of a voucher as the PHP detail shows it (from the list row).
type voucherHeader struct {
	Found       int
	Status      string
	Date        *string
	DueDate     *string
	Party       string
	Currency    string
	Total       float64
	CreatedBy   string
	TaxInvoice  string
	Invoice     string
	InvoiceDate *string
}

func readVoucherHeader(db *gorm.DB, table, number string) (voucherHeader, error) {
	var header voucherHeader
	err := db.Raw(`
		SELECT COUNT(*) AS found,
			COALESCE(MIN(status), '') AS status,
			`+sqlDate("MIN(tgl_kbon)")+` AS date,
			`+sqlDate("MIN(tgl_tempo)")+` AS due_date,
			COALESCE(MIN(nama_supp), '') AS party,
			COALESCE(MIN(curr), '') AS currency,
			COALESCE(SUM(total), 0) AS total,
			COALESCE(MIN(create_user), '') AS created_by,
			COALESCE(MIN(no_faktur), '') AS tax_invoice,
			COALESCE(MIN(supp_inv), '') AS invoice,
			`+sqlDate("MIN(tgl_inv)")+` AS invoice_date
		FROM `+table+`
		WHERE no_kbon = ?`, number).Scan(&header).Error
	if err == nil && header.Found == 0 {
		err = ActionError{Message: paymentVoucherAPName + " " + number + " not found"}
	}
	return header, err
}

func (h voucherHeader) facts() []FinanceFact {
	return []FinanceFact{
		dateFact("Payment voucher date", h.Date),
		textFact("Supplier", h.Party),
		dateFact("Due date", h.DueDate),
		textFact("Currency", h.Currency),
		textFact("Created by", h.CreatedBy),
		textFact("Tax invoice", h.TaxInvoice),
		textFact("Supplier invoice", h.Invoice),
		dateFact("Supplier invoice date", h.InvoiceDate),
	}
}

// regularVoucherLines is the BPB table of ajaxkbon.php: the BPBs of the voucher and, negative, the returns.
func regularVoucherLines(db *gorm.DB, number string) (FinanceTable, error) {
	rows, err := scanRows(db, `
		(SELECT a.no_bpb, MIN(a.no_po) AS no_po, `+sqlDate("MIN(a.tgl_bpb)")+` AS tgl_bpb,
			MIN(a.subtotal) AS sub, MIN(a.tax) AS tax, -MIN(a.pph_value) AS pph, MIN(a.total) AS total
		FROM kontrabon a
		INNER JOIN potongan b ON b.no_kbon = a.no_kbon
		WHERE a.no_kbon = ?
		GROUP BY a.no_bpb)
		UNION
		(SELECT bppb_new.no_bppb AS no_bpb, MIN(bppb_new.no_po) AS no_po, `+sqlDate("MIN(bppb_new.tgl_bppb)")+` AS tgl_bpb,
			SUM(-(bppb_new.qty * bppb_new.price)) AS sub, 0 AS tax, 0 AS pph,
			SUM(-((bppb_new.qty * bppb_new.price) + ((bppb_new.qty * bppb_new.price) * (bppb_new.tax / 100)))) AS total
		FROM bppb_new
		INNER JOIN return_kb ON return_kb.no_bpbrtn = bppb_new.no_bppb
		INNER JOIN potongan ON potongan.no_kbon = return_kb.no_kbon
		WHERE return_kb.no_kbon = ? AND bppb_new.status != 'Cancel'
		GROUP BY bppb_new.no_bppb)`, number, number)
	if err != nil {
		return FinanceTable{}, err
	}
	return table("BPB", []FinanceColumn{
		textColumn("no_bpb", "No BPB"),
		textColumn("no_po", "No PO"),
		dateColumn("tgl_bpb", "BPB date"),
		amountColumn("sub", "Subtotal"),
		amountColumn("tax", "Tax"),
		amountColumn("pph", "PPh"),
		amountColumn("total", "Total"),
	}, rows), nil
}

func regularVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := readVoucherHeader(db, "kontrabon_h", number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	lines, err := regularVoucherLines(db, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// The summary of ajaxkbon.php.
	var amounts struct {
		Pph         float64
		CbdDp       float64
		Adjustment  float64
		PotonganPpn float64
		PotonganPph float64
	}
	if err := db.Raw(`
		SELECT (SELECT COALESCE(SUM(pph_value), 0) FROM kontrabon WHERE no_kbon = ?) AS pph,
			(SELECT COALESCE(SUM(total_ftr), 0) FROM kontrabon_ftr WHERE no_kbon = ?) AS cbd_dp,
			(SELECT COALESCE(MIN(jml_potong), 0) FROM potongan WHERE no_kbon = ?) AS adjustment,
			(SELECT COALESCE(MIN(potongan_ppn), 0) FROM potongan WHERE no_kbon = ?) AS potongan_ppn,
			(SELECT COALESCE(MIN(potongan_pph), 0) FROM potongan WHERE no_kbon = ?) AS potongan_pph`,
		number, number, number, number, number).Scan(&amounts).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	subtotal := sumColumn(lines.Lines, "sub")
	currency := header.Currency
	return FinanceDocumentDetail{
		Status: header.Status,
		Facts:  header.facts(),
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Subtotal", Currency: currency, Amount: subtotal},
			{Label: "Adjustment", Currency: currency, Amount: amounts.Adjustment},
			{Label: "Total", Currency: currency, Amount: subtotal + amounts.Adjustment},
			{Label: "PPN", Currency: currency, Amount: sumColumn(lines.Lines, "tax") + amounts.PotonganPpn},
			// 0 - x, not -x: a zero amount stays 0 instead of -0 (shown as -0.00).
			{Label: "PPh", Currency: currency, Amount: 0 - (amounts.Pph + amounts.PotonganPph)},
			{Label: "CBD / DP", Currency: currency, Amount: 0 - amounts.CbdDp},
			{Label: "Grand total", Currency: currency, Amount: header.Total, IsMain: true},
		},
	}, nil
}

// installmentVoucherDetail shows the installment's own amounts (the list columns) with the BPBs of its voucher,
// which is what the PHP detail shows for an installment.
func installmentVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	var installment struct {
		Found    int
		Parent   string
		Status   string
		Count    string
		Sequence string
		DueDate  *string
		Dpp      float64
		Ppn      float64
		Pph      float64
		Ro       float64
		Ftr      float64
		Potongan float64
		Total    float64
	}
	if err := db.Raw(`
		SELECT COUNT(*) AS found, COALESCE(MIN(no_kbon), '') AS parent, COALESCE(MIN(status), '') AS status,
			COALESCE(MIN(total_cicilan), '') AS count, COALESCE(MIN(cicilan_ke), '') AS sequence,
			`+sqlDate("MIN(tgl_tempo)")+` AS due_date,
			COALESCE(SUM(dpp), 0) AS dpp, COALESCE(SUM(ppn), 0) AS ppn, COALESCE(SUM(pph), 0) AS pph,
			COALESCE(SUM(ro), 0) AS ro, COALESCE(SUM(ftr), 0) AS ftr, COALESCE(SUM(potongan), 0) AS potongan,
			COALESCE(SUM(total), 0) AS total
		FROM kontrabon_h_installment_detail
		WHERE no_kbon_det = ?`, number).Scan(&installment).Error; err != nil {
		return FinanceDocumentDetail{}, err
	}
	if installment.Found == 0 {
		return FinanceDocumentDetail{}, ActionError{Message: "Installment " + number + " not found"}
	}
	header, err := readVoucherHeader(db, "kontrabon_h", installment.Parent)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	header.DueDate = installment.DueDate
	lines, err := regularVoucherLines(db, installment.Parent)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	currency := header.Currency
	facts := append([]FinanceFact{
		textFact("Payment voucher", installment.Parent),
		textFact("Installment", installment.Sequence+" of "+installment.Count),
	}, header.facts()...)
	facts = append(facts, FinanceFact{Label: "Payment voucher total", Value: currency + " " +
		strconv.FormatFloat(header.Total, 'f', 2, 64), Kind: "text"})
	return FinanceDocumentDetail{
		Status: installment.Status,
		Facts:  facts,
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Subtotal", Currency: currency, Amount: installment.Dpp},
			{Label: "PPN", Currency: currency, Amount: installment.Ppn},
			{Label: "PPh", Currency: currency, Amount: 0 - installment.Pph},
			{Label: "CBD / DP", Currency: currency, Amount: 0 - installment.Ftr},
			{Label: "Return", Currency: currency, Amount: installment.Ro},
			{Label: "Potongan", Currency: currency, Amount: installment.Potongan},
			{Label: "Installment total", Currency: currency, Amount: installment.Total, IsMain: true},
		},
	}, nil
}

func downPaymentVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := readVoucherHeader(db, "kontrabon_h_dp", number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// ajaxkbondp.php
	rows, err := scanRows(db, `
		SELECT ftr_dp.no_ftr_dp, MIN(ftr_dp.no_po) AS no_po, `+sqlDate("MIN(ftr_dp.tgl_po)")+` AS tgl_po,
			SUM(ftr_dp.total) AS sub, SUM(ftr_dp.dp_value) AS dp, -MIN(kontrabon_dp.pph_value) AS pph,
			SUM(ftr_dp.balance) AS total
		FROM ftr_dp
		INNER JOIN kontrabon_dp ON kontrabon_dp.no_dp = ftr_dp.no_ftr_dp
		WHERE kontrabon_dp.no_kbon = ?
		GROUP BY ftr_dp.no_ftr_dp`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	lines := table("FTR DP", []FinanceColumn{
		textColumn("no_ftr_dp", "No FTR"),
		textColumn("no_po", "No PO"),
		dateColumn("tgl_po", "PO date"),
		amountColumn("sub", "Subtotal"),
		amountColumn("dp", "DP amount"),
		amountColumn("pph", "PPh"),
		amountColumn("total", "Balance"),
	}, rows)
	currency := header.Currency
	dp, pph := sumColumn(lines.Lines, "dp"), sumColumn(lines.Lines, "pph")
	return FinanceDocumentDetail{
		Status: header.Status,
		Facts:  header.facts(),
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Subtotal", Currency: currency, Amount: sumColumn(lines.Lines, "sub")},
			{Label: "DP amount", Currency: currency, Amount: dp},
			{Label: "PPh", Currency: currency, Amount: pph},
			{Label: "Total amount", Currency: currency, Amount: dp + pph, IsMain: true},
		},
	}, nil
}

func cashBeforeDeliveryVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := readVoucherHeader(db, "kontrabon_h_cbd", number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// ajaxkboncbd.php
	rows, err := scanRows(db, `
		SELECT ftr_cbd.no_ftr_cbd, ftr_cbd.no_po, `+sqlDate("ftr_cbd.tgl_po")+` AS tgl_po,
			ftr_cbd.subtotal AS sub, ftr_cbd.tax AS tax, -kontrabon_cbd.pph_value AS pph,
			ftr_cbd.total - kontrabon_cbd.pph_value AS total, ftr_cbd.biaya_tambahan
		FROM ftr_cbd
		INNER JOIN kontrabon_cbd ON kontrabon_cbd.no_cbd = ftr_cbd.no_ftr_cbd AND kontrabon_cbd.no_po = ftr_cbd.no_po
		WHERE kontrabon_cbd.no_kbon = ?`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	// The PHP adds the shipping cost of the last FTR only.
	shipping := 0.0
	if len(rows) > 0 {
		shipping = numberOf(rows[len(rows)-1]["biaya_tambahan"])
	}
	lines := table("FTR CBD", []FinanceColumn{
		textColumn("no_ftr_cbd", "No FTR"),
		textColumn("no_po", "No PO"),
		dateColumn("tgl_po", "PO date"),
		amountColumn("sub", "Subtotal"),
		amountColumn("tax", "Tax"),
		amountColumn("pph", "PPh"),
		amountColumn("total", "Total"),
	}, rows)
	currency := header.Currency
	subtotal, tax, pph := sumColumn(lines.Lines, "sub"), sumColumn(lines.Lines, "tax"), sumColumn(lines.Lines, "pph")
	return FinanceDocumentDetail{
		Status: header.Status,
		Facts:  header.facts(),
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Subtotal", Currency: currency, Amount: subtotal},
			{Label: "PPN", Currency: currency, Amount: tax},
			{Label: "PPh", Currency: currency, Amount: pph},
			{Label: "Shipping cost", Currency: currency, Amount: shipping},
			{Label: "Total", Currency: currency, Amount: subtotal + tax + pph + shipping, IsMain: true},
		},
	}, nil
}

// saldoAwalVoucherDetail shows the rows of the opening balance voucher. (The PHP page opens ajaxkbon.php for it,
// which reads the kontrabon tables and so shows nothing.)
func saldoAwalVoucherDetail(db *gorm.DB, number string) (FinanceDocumentDetail, error) {
	header, err := readVoucherHeader(db, "ap_saldo_payment_voucher", number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	rows, err := scanRows(db, `
		SELECT COALESCE(no_coa, '') AS no_coa, COALESCE(nama_coa, '') AS nama_coa, COALESCE(type_pv, '') AS type_pv,
			subtotal, tax, -pph AS pph, total
		FROM ap_saldo_payment_voucher
		WHERE no_kbon = ?
		ORDER BY id ASC`, number)
	if err != nil {
		return FinanceDocumentDetail{}, err
	}
	lines := table("Rows", []FinanceColumn{
		textColumn("no_coa", "No COA"),
		textColumn("nama_coa", "COA name"),
		textColumn("type_pv", "Type"),
		amountColumn("subtotal", "Subtotal"),
		amountColumn("tax", "Tax"),
		amountColumn("pph", "PPh"),
		amountColumn("total", "Total"),
	}, rows)
	return FinanceDocumentDetail{
		Status: header.Status,
		Facts:  header.facts()[:5],
		Tables: []FinanceTable{lines},
		Summary: []FinanceSummaryLine{
			{Label: "Total", Currency: header.Currency, Amount: header.Total, IsMain: true},
		},
	}, nil
}

// --- Approve -----------------------------------------------------------------------------------------------------

func (s paymentVoucherAPStep) approve(db *gorm.DB, key, user, at string) error {
	voucherType, number, err := s.typeOf(key)
	if err != nil {
		return err
	}
	return db.Transaction(func(tx *gorm.DB) error {
		if s.second {
			return secondApproveVoucher(tx, voucherType, number, user, at)
		}
		return firstApproveVoucher(tx, voucherType, number, user, at)
	})
}

func firstApproveVoucher(tx *gorm.DB, voucherType, number, user, at string) error {
	const action = "approved"
	switch voucherType {
	case pvTypeRegular:
		// first_approve_kbon.php: the queue lists kontrabon_h, the PHP checks the kontrabon rows; both must be draft.
		if err := requireStatus(tx, "kontrabon_h", "no_kbon", number, paymentVoucherAPName, "draft", action); err != nil {
			return err
		}
		if err := requireStatus(tx, "kontrabon", "no_kbon", number, paymentVoucherAPName, "draft", action); err != nil {
			return err
		}
		return execAll(tx,
			statement{`UPDATE kontrabon SET status = 'FIRST APPROVED', first_approve_by = ?, first_approve_date = ?
				WHERE no_kbon = ?`, []interface{}{user, at, number}},
			statement{`UPDATE kontrabon_h SET status = 'FIRST APPROVED', first_approve_user = ?, first_approve_date = ?
				WHERE no_kbon = ?`, []interface{}{user, at, number}},
		)
	case pvTypeInstallment:
		// first_approve_installment.php: the voucher header follows once all its installments are first approved.
		if err := requireStatus(tx, "kontrabon_h_installment_detail", "no_kbon_det", number, "Installment", "draft", action); err != nil {
			return err
		}
		return approveInstallment(tx, number, user, at, false)
	case pvTypeDP, pvTypeCBD:
		// first_approve_dp.php / first_approve_cbd.php
		header, lines := "kontrabon_h_dp", "kontrabon_dp"
		if voucherType == pvTypeCBD {
			header, lines = "kontrabon_h_cbd", "kontrabon_cbd"
		}
		if err := requireStatus(tx, header, "no_kbon", number, paymentVoucherAPName, "draft", action); err != nil {
			return err
		}
		return execAll(tx,
			statement{`UPDATE ` + lines + ` SET status = 'FIRST APPROVED' WHERE no_kbon = ?`, []interface{}{number}},
			statement{`UPDATE ` + header + ` SET status = 'FIRST APPROVED', first_approve_user = ?, first_approve_date = ?
				WHERE no_kbon = ?`, []interface{}{user, at, number}},
		)
	case pvTypeSaldoAwal:
		// first_approve_saldo_awal.php
		if err := requireStatus(tx, "ap_saldo_payment_voucher", "no_kbon", number, paymentVoucherAPName, "draft", action); err != nil {
			return err
		}
		return tx.Exec(`UPDATE ap_saldo_payment_voucher SET status = 'FIRST APPROVED', first_approve_user = ?,
			first_approve_date = ? WHERE no_kbon = ?`, user, at, number).Error
	}
	return nil
}

// approveInstallment moves one installment a step on, and its voucher header too once every installment of the
// voucher has reached that step (first_approve_installment.php / second_approve_installment.php).
func approveInstallment(tx *gorm.DB, number, user, at string, second bool) error {
	var parent string
	if err := tx.Raw(`SELECT no_kbon FROM kontrabon_h_installment_detail WHERE no_kbon_det = ? LIMIT 1`, number).
		Scan(&parent).Error; err != nil {
		return err
	}
	// Lock the voucher header as well, so two installments of one voucher approved at once both see the other.
	if _, err := lockStatusOf(tx, "kontrabon_h", "no_kbon", parent,
		ActionError{Message: paymentVoucherAPName + " " + parent + " not found"}); err != nil {
		return err
	}
	status, header := "FIRST APPROVED", `UPDATE kontrabon_h SET status = 'FIRST APPROVED', first_approve_user = ?,
		first_approve_date = ? WHERE no_kbon = ?`
	headerArgs := []interface{}{user, at, parent}
	detail := `UPDATE kontrabon_h_installment_detail SET status = 'FIRST APPROVED', first_approve_user = ?,
		first_approve_date = ? WHERE no_kbon_det = ?`
	if second {
		status, header = "SECOND APPROVED", `UPDATE kontrabon_h SET status = 'SECOND APPROVED', confirm_user = ?,
			confirm_date = ?, second_approve_user = ?, second_approve_date = ? WHERE no_kbon = ?`
		headerArgs = []interface{}{user, at, user, at, parent}
		detail = `UPDATE kontrabon_h_installment_detail SET status = 'SECOND APPROVED', second_approve_user = ?,
			second_approve_date = ? WHERE no_kbon_det = ?`
	}
	if err := tx.Exec(detail, user, at, number).Error; err != nil {
		return err
	}
	var remaining int64
	if err := tx.Raw(`SELECT COUNT(*) FROM kontrabon_h_installment_detail WHERE no_kbon = ? AND status != ?`,
		parent, status).Scan(&remaining).Error; err != nil {
		return err
	}
	if remaining == 0 {
		return tx.Exec(header, headerArgs...).Error
	}
	return nil
}

func secondApproveVoucher(tx *gorm.DB, voucherType, number, user, at string) error {
	const action = "approved"
	switch voucherType {
	case pvTypeRegular:
		if err := requireStatus(tx, "kontrabon_h", "no_kbon", number, paymentVoucherAPName, "FIRST APPROVED", action); err != nil {
			return err
		}
		if err := requireStatus(tx, "kontrabon", "no_kbon", number, paymentVoucherAPName, "FIRST APPROVED", action); err != nil {
			return err
		}
		return secondApproveRegularVoucher(tx, number, user, at)
	case pvTypeInstallment:
		if err := requireStatus(tx, "kontrabon_h_installment_detail", "no_kbon_det", number, "Installment", "FIRST APPROVED", action); err != nil {
			return err
		}
		return approveInstallment(tx, number, user, at, true)
	case pvTypeSaldoAwal:
		// second_approve_saldo_awal.php
		if err := requireStatus(tx, "ap_saldo_payment_voucher", "no_kbon", number, paymentVoucherAPName, "FIRST APPROVED", action); err != nil {
			return err
		}
		return tx.Exec(`UPDATE ap_saldo_payment_voucher SET status = 'SECOND APPROVED', second_approve_user = ?,
			second_approve_date = ? WHERE no_kbon = ?`, user, at, number).Error
	}
	return nil
}

// secondApproveRegularVoucher is second_approve_kbon.php. The PHP runs its statements once per BPB row of the
// voucher, with that row's values, so the values of the last row stay; the same is done here, row by row.
func secondApproveRegularVoucher(tx *gorm.DB, number, user, at string) error {
	// The daily rate of the newest masterrate row, for vouchers not in IDR.
	var rate float64
	if err := tx.Raw(`
		SELECT COALESCE(ROUND(rate, 2), 0) FROM masterrate
		WHERE id = (SELECT MAX(id) FROM masterrate WHERE v_codecurr = 'HARIAN') AND v_codecurr = 'HARIAN'`).
		Scan(&rate).Error; err != nil {
		return err
	}
	var rows []struct {
		ID       int64
		Currency string
		Bpb      string
		Po       string
	}
	if err := tx.Raw(`SELECT id, COALESCE(curr, '') AS currency, COALESCE(no_bpb, '') AS bpb, COALESCE(no_po, '') AS po
		FROM kontrabon WHERE no_kbon = ? ORDER BY id ASC`, number).Scan(&rows).Error; err != nil {
		return err
	}
	// The PHP takes the currency from the first row.
	isIDR := len(rows) > 0 && rows[0].Currency == "IDR"
	confirmDate := at[:10]
	const status = "SECOND APPROVED"
	for _, row := range rows {
		statements := []statement{
			{`UPDATE kontrabon SET confirm_user = ?, confirm_date = ?, second_approve_by = ?, second_approve_date = ?,
				status = ?, status_int = '4' WHERE no_kbon = ?`, []interface{}{user, at, user, at, status, number}},
			{`UPDATE kontrabon_h SET confirm_user = ?, confirm_date = ?, second_approve_user = ?, second_approve_date = ?,
				status = ? WHERE no_kbon = ?`, []interface{}{user, at, user, at, status, number}},
			{`UPDATE potongan SET status = ? WHERE no_kbon = ?`, []interface{}{status, number}},
			{`UPDATE return_kb SET status = ? WHERE no_kbon = ?`, []interface{}{status, number}},
		}
		// kartu_hutang gets the invoice data of this BPB row.
		kartuHutang := `UPDATE kartu_hutang k, kontrabon a
			SET k.no_kbon = a.no_kbon, k.tgl_kbon = a.tgl_kbon, k.supp_inv = a.supp_inv, k.tgl_inv = a.tgl_inv,
				k.no_faktur = a.no_faktur, k.tgl_tempo = a.tgl_tempo, k.create_date = ?, k.pph = a.pph_value`
		if isIDR {
			statements = append(statements,
				statement{`UPDATE kontrabon_ftr SET status = 'Cancel' WHERE no_kbon = ?`, []interface{}{number}},
				statement{kartuHutang + ` WHERE a.id = ? AND k.no_kbon = ?`, []interface{}{confirmDate, row.ID, number}})
		} else {
			var creditUSD float64
			if err := tx.Raw(`SELECT COALESCE(credit_usd, 0) FROM kartu_hutang WHERE no_bpb = ? AND no_po = ? AND no_kbon = ?
				LIMIT 1`, row.Bpb, row.Po, number).Scan(&creditUSD).Error; err != nil {
				return err
			}
			statements = append(statements, statement{kartuHutang + `, k.rate = ?, k.credit_idr = ? WHERE a.id = ? AND k.no_kbon = ?`,
				[]interface{}{confirmDate, rate, creditUSD * rate, row.ID, number}})
		}
		statements = append(statements,
			statement{"UPDATE `status` s, kontrabon a SET s.no_kbon = a.no_kbon, s.tgl_kbon = a.tgl_kbon WHERE a.id = ? AND s.no_kbon = ?",
				[]interface{}{row.ID, number}},
			statement{`UPDATE tbl_list_journal SET approve_by = ?, approve_date = ?, status = ? WHERE no_journal = ?`,
				[]interface{}{user, at, status, number}},
		)
		if err := execAll(tx, statements...); err != nil {
			return err
		}
	}
	return nil
}

// --- Cancel ------------------------------------------------------------------------------------------------------

func (s paymentVoucherAPStep) cancel(db *gorm.DB, key, user, at string) error {
	voucherType, number, err := s.typeOf(key)
	if err != nil {
		return err
	}
	waiting := s.waitingStatus()
	return db.Transaction(func(tx *gorm.DB) error {
		switch voucherType {
		case pvTypeRegular:
			if err := requireStatus(tx, "kontrabon_h", "no_kbon", number, paymentVoucherAPName, waiting, "cancelled"); err != nil {
				return err
			}
			return cancelRegularVoucher(tx, number, user, at, false)
		case pvTypeInstallment:
			// cancelkboninstallment.php cancels the whole voucher with all its installments.
			if err := requireStatus(tx, "kontrabon_h_installment_detail", "no_kbon_det", number, "Installment", waiting, "cancelled"); err != nil {
				return err
			}
			var parent string
			if err := tx.Raw(`SELECT no_kbon FROM kontrabon_h_installment_detail WHERE no_kbon_det = ? LIMIT 1`, number).
				Scan(&parent).Error; err != nil {
				return err
			}
			return cancelRegularVoucher(tx, parent, user, at, true)
		case pvTypeDP, pvTypeCBD:
			return cancelDownPaymentVoucher(tx, voucherType, number, user, at, waiting)
		case pvTypeSaldoAwal:
			// cancel_saldo_awal.php (its date is the database's NOW()).
			if err := requireStatus(tx, "ap_saldo_payment_voucher", "no_kbon", number, paymentVoucherAPName, waiting, "cancelled"); err != nil {
				return err
			}
			return tx.Exec(`UPDATE ap_saldo_payment_voucher SET status = 'Cancel', cancel_user = ?, cancel_date = NOW()
				WHERE no_kbon = ?`, user, number).Error
		}
		return nil
	})
}

// cancelRegularVoucher is cancelkbon.php, or cancelkboninstallment.php for an installment voucher (which skips the
// CBD balance and also cancels the installments).
func cancelRegularVoucher(tx *gorm.DB, number, user, at string, installments bool) error {
	if err := tx.Exec(`UPDATE bpb_new INNER JOIN kontrabon ON kontrabon.no_bpb = bpb_new.no_bpb
		SET bpb_new.is_invoiced = 'Waiting' WHERE kontrabon.no_kbon = ?`, number).Error; err != nil {
		return err
	}
	// The journal of the voucher is reversed once (debit and credit swapped).
	reversed, err := hasReverseJournal(tx, number)
	if err != nil {
		return err
	}
	if !reversed {
		if err := tx.Exec(`INSERT INTO tbl_list_journal (`+journalReverseColumns+`)
			SELECT no_journal, tgl_journal, CONCAT('Reverse ', type_journal), no_coa, nama_coa, no_costcenter,
				nama_costcenter, reff_doc, reff_date, faktur_pajak, tgl_faktur_pajak, buyer, no_ws, curr, rate,
				credit, debit, credit_idr, debit_idr,
				status, keterangan, create_by, create_date, ?, CURRENT_TIMESTAMP(), cancel_by, cancel_date,
				created_at, updated_at, profit_center, supplier
			FROM tbl_list_journal WHERE no_journal = ?`, user, number).Error; err != nil {
			return err
		}
	}
	if err := execAll(tx,
		statement{`UPDATE kontrabon SET status = 'Cancel', status_int = '1', cancel_user = ?, cancel_date = ?
			WHERE no_kbon = ?`, []interface{}{user, at, number}},
		statement{`UPDATE kontrabon_h SET status = 'Cancel', cancel_user = ?, cancel_date = ? WHERE no_kbon = ?`,
			[]interface{}{user, at, number}},
		statement{`UPDATE potongan SET status = 'Cancel' WHERE no_kbon = ?`, []interface{}{number}},
		statement{`UPDATE bppb_new SET is_invoiced = 'Waiting', no_kbon = NULL WHERE no_kbon = ?`, []interface{}{number}},
		statement{`UPDATE kontrabon_ftr SET status = 'Cancel' WHERE no_kbon = ?`, []interface{}{number}},
	); err != nil {
		return err
	}
	if !installments {
		// The CBD the voucher used gets its amount back. (The PHP also runs this update when there is no CBD,
		// with an empty PO number; here it is skipped then.)
		var cbd struct {
			Found   int
			Po      string
			Amount  float64
			Balance float64
		}
		if err := tx.Raw(`
			SELECT COUNT(*) AS found, COALESCE(MIN(list_payment_cbd.no_po), '') AS po,
				COALESCE(MIN(kontrabon_h.dp_value), 0) AS amount, COALESCE(MIN(list_payment_cbd.amount_update), 0) AS balance
			FROM list_payment_cbd
			INNER JOIN kontrabon_h ON kontrabon_h.no_po = list_payment_cbd.no_po
			WHERE kontrabon_h.no_kbon = ?`, number).Scan(&cbd).Error; err != nil {
			return err
		}
		if cbd.Found > 0 {
			if err := tx.Exec(`UPDATE kontrabon_h_cbd SET amount_update = ? WHERE no_po = ? AND status = 'Approved'`,
				cbd.Balance+cbd.Amount, cbd.Po).Error; err != nil {
				return err
			}
		}
	}
	statements := []statement{
		{`UPDATE kartu_hutang SET no_kbon = '-' WHERE no_kbon = ?`, []interface{}{number}},
		{"UPDATE `status` SET no_kbon = NULL WHERE no_kbon = ?", []interface{}{number}},
		{`UPDATE return_kb SET status = 'Cancel' WHERE no_kbon = ?`, []interface{}{number}},
	}
	if installments {
		statements = append(statements, statement{`UPDATE kontrabon_h_installment_detail SET status = 'Cancel'
			WHERE no_kbon = ?`, []interface{}{number}})
	}
	return execAll(tx, statements...)
}

// cancelDownPaymentVoucher is cancelkbondp.php / cancelkboncbd.php: the FTRs can be invoiced again.
func cancelDownPaymentVoucher(tx *gorm.DB, voucherType, number, user, at, waitingStatus string) error {
	header, lines, release := "kontrabon_h_dp", "kontrabon_dp", `UPDATE ftr_dp
		INNER JOIN kontrabon_dp ON kontrabon_dp.no_dp = ftr_dp.no_ftr_dp
		SET ftr_dp.is_invoiced = 'Waiting', kb_inv = NULL WHERE kontrabon_dp.no_kbon = ?`
	if voucherType == pvTypeCBD {
		header, lines, release = "kontrabon_h_cbd", "kontrabon_cbd", `UPDATE ftr_cbd
			INNER JOIN kontrabon_cbd ON kontrabon_cbd.no_cbd = ftr_cbd.no_ftr_cbd
			SET ftr_cbd.is_invoiced = 'Waiting', kb_inv = NULL WHERE kontrabon_cbd.no_kbon = ?`
	}
	if err := requireStatus(tx, header, "no_kbon", number, paymentVoucherAPName, waitingStatus, "cancelled"); err != nil {
		return err
	}
	return execAll(tx,
		statement{release, []interface{}{number}},
		statement{`UPDATE ` + lines + ` SET status = 'Cancel', status_int = '1', cancel_user = ?, cancel_date = ?
			WHERE no_kbon = ?`, []interface{}{user, at, number}},
		statement{`UPDATE ` + header + ` SET status = 'Cancel', cancel_user = ?, cancel_date = ? WHERE no_kbon = ?`,
			[]interface{}{user, at, number}},
	)
}

// statement is one SQL statement with its arguments; execAll runs them in order and stops at the first error.
type statement struct {
	sql  string
	args []interface{}
}

func execAll(tx *gorm.DB, statements ...statement) error {
	for _, current := range statements {
		if err := tx.Exec(current.sql, current.args...).Error; err != nil {
			return err
		}
	}
	return nil
}
