package models

import (
	"sort"
	"strings"

	"gorm.io/gorm"
)

// Finance approval = approving one finance document of the AP module in SignalBit (a payment voucher, a bank or
// petty cash transaction, ...). Every kind has its own tables and rules, ported from its ap_dev/module/AP page (see
// the kind's file), but the same shape towards the app: a queue of documents, the detail of one document, and
// approve / cancel per document. So one controller and one set of pages serve them all.

// FinanceApprovalKind is one finance approval menu.
type FinanceApprovalKind struct {
	// Code of the menu (approval_menus.code) that gives access to this approval. Also the approval type in the
	// approval history, the key in the overview, and the {kind} in the API path.
	MenuCode string
	// In messages to the approver, e.g. "Incoming Bank".
	Name string

	// The documents waiting for this approval, the one waiting longest first.
	ListWaiting func(db *gorm.DB) ([]FinanceDocument, error)
	// One document with its lines, for the detail panel. ActionError when it does not exist.
	Detail func(db *gorm.DB, number string) (FinanceDocumentDetail, error)
	// Approve and cancel one document (in one transaction). ActionError for a rule the approver should read, e.g.
	// the status changed meanwhile. at is "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta, like the PHP app. Cancel is nil when
	// the PHP page has no cancel (Payment Regular).
	Approve func(db *gorm.DB, number, user, at string) error
	Cancel  func(db *gorm.DB, number, user, at string) error
}

// typedNumber makes the key of a document in a queue with several document types ("CBD|PV-AP/CBD/..."), so equal
// numbers of two types can never be mixed up. splitTypedNumber reads it back.
func typedNumber(documentType, number string) string {
	return documentType + "|" + number
}

func splitTypedNumber(key string) (documentType, number string) {
	documentType, number, found := strings.Cut(key, "|")
	if !found {
		return "", key
	}
	return documentType, number
}

// HistoryNumber is the document number saved in the approval history for a document key: the number itself, also
// for a typed key.
func HistoryNumber(key string) string {
	_, number := splitTypedNumber(key)
	return number
}

// FinanceDocument is one row of a finance approval queue.
type FinanceDocument struct {
	// Identifies the document in detail, approve and cancel requests. Usually the document number; a kind whose
	// numbers are not unique on their own makes it unique (see the kind).
	Number string `json:"number"`
	// The number shown to the approver, "" when it is Number itself.
	DisplayNumber string `json:"display_number"`
	// Kind of document inside the queue, e.g. the payment voucher type "CBD"; "" when the queue has one kind.
	Type        string  `json:"type"`
	Date        *string `json:"date"` // YYYY-MM-DD
	Party       string  `json:"party"`
	Description string  `json:"description"`
	// Other numbers in the document (e.g. invoices, PO), shown small and searchable.
	References []string `json:"references"`
	CreatedBy  string   `json:"created_by"`
	// YYYY-MM-DD HH:MM:SS
	CreatedDate *string `json:"created_date"`
	// Since when the document waits for this approval (YYYY-MM-DD HH:MM:SS), for the waiting badge and the overview.
	WaitingSince *string `json:"waiting_since"`
	// Per currency, sorted by currency.
	Totals []CurrencyTotal `json:"totals"`
	// Payment vouchers: the due date (YYYY-MM-DD), shown red when it has passed. null for other documents.
	DueDate *string `json:"due_date"`
}

// FinanceDocumentDetail is one document for the detail panel: its header facts and the tables of its lines.
type FinanceDocumentDetail struct {
	Number string `json:"number"`
	Status string `json:"status"`
	// Header fields in the order the PHP detail shows them.
	Facts []FinanceFact `json:"facts"`
	// The tables of the PHP detail, usually one (e.g. "Journal").
	Tables []FinanceTable `json:"tables"`
	// The lines under the tables, like the footer of the PHP detail (Subtotal, PPN, Total, Total IDR, ...).
	Summary []FinanceSummaryLine `json:"summary"`
}

// FinanceTable is one table of a document's lines: each row has a value per column key (a string, a number or null).
type FinanceTable struct {
	Title   string                   `json:"title"`
	Columns []FinanceColumn          `json:"columns"`
	Lines   []map[string]interface{} `json:"lines"`
}

// FinanceFact is one labelled header field of a document. Kind tells the page how to show Value: "text", "date"
// (YYYY-MM-DD) or "datetime" (YYYY-MM-DD HH:MM:SS).
type FinanceFact struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Kind  string `json:"kind"`
}

// FinanceSummaryLine is one amount under the lines table. IsMain marks the total the approver signs off.
type FinanceSummaryLine struct {
	Label    string  `json:"label"`
	Currency string  `json:"currency"`
	Amount   float64 `json:"amount"`
	IsMain   bool    `json:"is_main"`
}

func textFact(label, value string) FinanceFact {
	return FinanceFact{Label: label, Value: value, Kind: "text"}
}

func dateFact(label string, value *string) FinanceFact {
	return FinanceFact{Label: label, Value: stringOrEmpty(value), Kind: "date"}
}

func dateTimeFact(label string, value *string) FinanceFact {
	return FinanceFact{Label: label, Value: stringOrEmpty(value), Kind: "datetime"}
}

func stringOrEmpty(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

// lockStatusOf reads the status of a document's header row and locks it until the transaction ends, so two
// approvers clicking at the same time cannot both process it. notFound is returned when there is no such row.
func lockStatusOf(tx *gorm.DB, table, numberColumn, number string, notFound ActionError) (string, error) {
	var header struct{ Status string }
	result := tx.Raw(`SELECT COALESCE(status, '') AS status FROM `+table+` WHERE `+numberColumn+` = ? LIMIT 1 FOR UPDATE`,
		number).Scan(&header)
	if result.Error != nil {
		return "", result.Error
	}
	if result.RowsAffected == 0 {
		return "", notFound
	}
	return header.Status, nil
}

// statusError tells the approver the document is no longer waiting (someone else processed it meanwhile).
func statusError(name, status, action string) ActionError {
	return ActionError{Message: name + " has status " + status + ", it can no longer be " + action}
}

// FinanceColumn is one column of the lines table. Kind tells the page how to show it: "text", "date" (YYYY-MM-DD)
// or "amount" (number, right aligned).
type FinanceColumn struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Kind  string `json:"kind"`
}

// FinanceApprovalKinds are all finance approvals that use FinanceApprovalKind, in the order of the Finance menu.
var FinanceApprovalKinds = []FinanceApprovalKind{
	PaymentRegularApproval,
	PaymentVoucherAPFirstApproval,
	PaymentVoucherAPSecondApproval,
	PaymentVoucherExpenseApproval,
	IncomingBankApproval,
	OutgoingBankApproval,
	PettyCashInApproval,
	PettyCashOutApproval,
}

// FindFinanceApprovalKind returns the kind with this menu code.
func FindFinanceApprovalKind(menuCode string) (FinanceApprovalKind, bool) {
	for _, kind := range FinanceApprovalKinds {
		if kind.MenuCode == menuCode {
			return kind, true
		}
	}
	return FinanceApprovalKind{}, false
}

// WaitingSinceDates is since when each waiting document waits, longest first, for the overview.
func (k FinanceApprovalKind) WaitingSinceDates(db *gorm.DB) ([]string, error) {
	documents, err := k.ListWaiting(db)
	if err != nil {
		return nil, err
	}
	dates := make([]string, 0, len(documents))
	for _, document := range documents {
		since := ""
		if document.WaitingSince != nil {
			since = *document.WaitingSince
		}
		dates = append(dates, since)
	}
	sort.Strings(dates)
	return dates, nil
}

// sortedCurrencyTotals turns sums per currency into totals sorted by currency.
func sortedCurrencyTotals(sums map[string]float64) []CurrencyTotal {
	totals := make([]CurrencyTotal, 0, len(sums))
	for currency, total := range sums {
		totals = append(totals, CurrencyTotal{Currency: currency, Total: total})
	}
	sort.Slice(totals, func(a, b int) bool { return totals[a].Currency < totals[b].Currency })
	return totals
}
