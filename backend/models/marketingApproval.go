package models

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"gorm.io/gorm"
)

// Marketing approval = the Approval Center of NDS (marketing/approval-center), tabs Approval Costing and Approval BOM.
// Ported from the NDS app (database nds, connection mysql_nds):
//   - app/Services/Marketing/ApprovalService.php: statuses, Approve / Return to Staff / Cancel and their checks;
//   - app/Services/Marketing/ApprovalCenterService.php: the tables of the page (one row per SO for Costing, one row
//     per worksheet for BOM) and their filters.
//
// The writes are the ones NDS makes (costings / bom: approval, approved_by, approved_at; process_logs), with the same
// texts, so NDS shows the same status and timeline. Signalbit is not written: NDS sends data there with its own Sync
// button, not on approval.
//
// The same page has the Request Unlock tables (Buka Kunci Costing / BOM): approved documents the staff asked to unlock.
// They are separate menus here (Costing Unlock, BOM Unlock); Unlock writes what NDS writes (ApprovalService::unlock).

// MarketingDocumentKind describes Costing or BOM. Table and column names come only from the definitions below, never
// from a request, so they may be written into the SQL text.
type MarketingDocumentKind struct {
	// doc_type in process_logs and the type in NDS: "costing" or "bom".
	ID string
	// Code of the menu (approval_menus.code) that gives access to this approval.
	MenuCode string
	// Code of the menu that gives access to the unlock requests of this kind.
	UnlockMenuCode string
	// As NDS writes it in process_logs notes: "Costing" or "BOM".
	Label string
	// In messages to the approver and the history (approval database).
	Name, PluralName string

	Table, NumberColumn string
	// Requests to unlock an approved document (status W request, A unlocked, D done).
	UnlockTable, UnlockIDColumn string
	// Column of process_logs that points to the document.
	LogColumn string
}

var CostingApproval = MarketingDocumentKind{
	ID:             "costing",
	MenuCode:       "costing-approval",
	UnlockMenuCode: "costing-unlock",
	Label:          "Costing",
	Name:           "Costing",
	PluralName:     "Costings",
	Table:          "costings",
	NumberColumn:   "costing_no",
	UnlockTable:    "unlock_cost",
	UnlockIDColumn: "id_cost",
	LogColumn:      "costing_id",
}

var BomApproval = MarketingDocumentKind{
	ID:             "bom",
	MenuCode:       "bom-approval",
	UnlockMenuCode: "bom-unlock",
	Label:          "BOM",
	Name:           "BOM",
	PluralName:     "BOMs",
	Table:          "bom",
	NumberColumn:   "bom_no",
	UnlockTable:    "unlock_bom",
	UnlockIDColumn: "id_bom",
	LogColumn:      "bom_id",
}

// MarketingApprovalKinds are Costing and BOM, in the order of the NDS page.
var MarketingApprovalKinds = []MarketingDocumentKind{CostingApproval, BomApproval}

// Statuses of a Costing or BOM in the Approval Center, as NDS names them.
const (
	MarketingStatusAwaiting = "awaiting"
	MarketingStatusReturn   = "return"
	MarketingStatusCancel   = "cancel"
	MarketingStatusApproved = "approved"
	MarketingStatusUnlocked = "unlocked"
)

// MarketingStatuses are the status tabs of the page, in the order NDS shows them.
var MarketingStatuses = []string{
	MarketingStatusReturn, MarketingStatusAwaiting, MarketingStatusCancel, MarketingStatusApproved, MarketingStatusUnlocked,
}

// Actions of the Approval Center, and the approval value each one writes.
const (
	MarketingActionApprove = "approve"
	MarketingActionReturn  = "return"
	MarketingActionCancel  = "cancel"
)

var marketingActionValues = map[string]string{
	MarketingActionApprove: "Y", MarketingActionReturn: "R", MarketingActionCancel: "C",
}

// Status after Return to Staff / Cancel (process_logs.to_status).
var marketingStatusOfAction = map[string]string{
	MarketingActionReturn: MarketingStatusReturn, MarketingActionCancel: MarketingStatusCancel,
}

// unlockApproved and unlockWaiting are statuses of the unlock tables.
const (
	unlockWaiting  = "W"
	unlockApproved = "A"
)

// MarketingSearchColumns are the "Search by" choices of the page (keys used by the frontend).
var MarketingSearchColumns = map[string]string{
	"number":    "a.doc_no",
	"worksheet": "a.kpno",
	"buyer":     "a.buyer",
	"brand":     "a.brand",
	"style":     "a.styleno",
}

// marketingSearchOrder is the order the columns are searched when none is chosen.
var marketingSearchOrder = []string{"number", "worksheet", "buyer", "brand", "style"}

// unlockReady reports whether the unlock table of the kind exists (NDS: ApprovalService::unlockReady). Without it no
// document is Unlocked and there are no unlock requests.
func (k MarketingDocumentKind) unlockReady(db *gorm.DB) (bool, error) {
	var count int64
	err := db.Raw(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?`,
		k.UnlockTable).Scan(&count).Error
	return count > 0, err
}

// statusSQL is the SQL expression of the status: awaiting | return | cancel | approved | unlocked
// (NDS: ApprovalService::statusSql).
func (k MarketingDocumentKind) statusSQL(alias string, unlockReady bool) string {
	cancel := ""
	if k.ID == CostingApproval.ID {
		cancel = "UPPER(TRIM(COALESCE(" + alias + ".status, ''))) = 'CANCEL' OR "
	}
	unlocked := "0"
	if unlockReady {
		unlocked = `EXISTS(
			SELECT 1 FROM ` + k.UnlockTable + ` u
			WHERE u.` + k.UnlockIDColumn + ` = ` + alias + `.id
				AND u.status = '` + unlockApproved + `'
				AND COALESCE(u.approved_at, u.dateinput) >= COALESCE(` + alias + `.approved_at, '1970-01-01')
		)`
	}
	return `(CASE
			WHEN ` + cancel + alias + `.approval = 'C' THEN 'cancel'
			WHEN ` + alias + `.approval = 'R' THEN 'return'
			WHEN UPPER(TRIM(COALESCE(` + alias + `.approval, ''))) IN ('A', 'Y') THEN IF(` + unlocked + `, 'unlocked', 'approved')
			ELSE 'awaiting'
		END)`
}

// pendingUnlockSQL: the document has an unlock request (status W) not yet decided.
func (k MarketingDocumentKind) pendingUnlockSQL(idExpression string, unlockReady bool) string {
	if !unlockReady {
		return "(0 = 1)"
	}
	return "(" + idExpression + " IN (SELECT " + k.UnlockIDColumn + " FROM " + k.UnlockTable +
		" WHERE status = '" + unlockWaiting + "'))"
}

// requestColumnSQL: a column of the latest unlock request (status W) of the document.
func (k MarketingDocumentKind) requestColumnSQL(idExpression, column string, unlockReady bool) string {
	if !unlockReady {
		return "NULL"
	}
	return `(SELECT u.` + column + ` FROM ` + k.UnlockTable + ` u
		WHERE u.` + k.UnlockIDColumn + ` = ` + idExpression + ` AND u.status = '` + unlockWaiting + `'
		ORDER BY u.dateinput DESC LIMIT 1)`
}

// poLinesSQL sums up the active POs (delivery, worksheet, market) per key: l.id = per worksheet, so.id = per SO
// (NDS: ApprovalCenterService::poLinesSql).
func poLinesSQL(key string) string {
	return `SELECT
			` + key + `,
			MIN(p.delivery_date) AS deldate,
			GROUP_CONCAT(DISTINCT l.no_ws ORDER BY l.no_ws SEPARATOR ', ') AS kpno,
			GROUP_CONCAT(DISTINCT COALESCE(d.destination_name, mc.country_name)
				ORDER BY COALESCE(d.destination_name, mc.country_name) SEPARATOR ', ') AS market
		FROM
			so_line l
			JOIN so_production sp ON sp.so_line_id = l.id
			JOIN so_po p ON p.so_production_id = sp.id
			LEFT JOIN master_destinations d ON d.id = p.destination_id
			LEFT JOIN master_countries mc ON mc.id = p.country_id
			JOIN sales_orders so ON so.id = l.sales_order_id
		WHERE
			(p.cancel IS NULL OR p.cancel != 'Y')
			AND (sp.cancel IS NULL OR sp.cancel != 'Y')
		GROUP BY
			` + key
}

// documentSQL is the table of the page: Costing = one row per SO, BOM = one row per worksheet
// (NDS: ApprovalCenterService::documentSql). Used as a subquery with alias "a".
func (k MarketingDocumentKind) documentSQL(unlockReady bool) string {
	alias, id := "c", "c.id"
	if k.ID == BomApproval.ID {
		alias, id = "bm", "bm.id"
	}
	status := k.statusSQL(alias, unlockReady)
	common := `
			b.name AS buyer,
			br.brand_name AS brand,
			c.style AS styleno,
			c.fob_price AS cfm_price,
			UPPER(cu.currency_code) AS currency,
			it.product_group,
			it.product_item,
			` + status + ` AS approval_status,
			IF(` + k.pendingUnlockSQL(id, unlockReady) + `, 1, 0) AS unlock_pending,
			` + k.requestColumnSQL(id, "reason", unlockReady) + ` AS reason,
			` + k.requestColumnSQL(id, "username", unlockReady) + ` AS requested_by,
			` + k.requestColumnSQL(id, "dateinput", unlockReady) + ` AS requested_at`
	commonJoins := `
			LEFT JOIN master_partners b ON b.id = c.buyer_id
			LEFT JOIN master_brands br ON br.id = c.brand_id
			LEFT JOIN master_currencies cu ON cu.id = c.currency_id
			LEFT JOIN (
				SELECT
					cs.costing_id,
					GROUP_CONCAT(DISTINCT pi.product_item_name ORDER BY cs.id SEPARATOR ', ') AS product_item,
					MIN(g.product_group_name) AS product_group
				FROM
					costing_set cs
					LEFT JOIN master_product_items pi ON pi.id = cs.product_item_id
					LEFT JOIN master_product_group g ON g.id = pi.product_group_id
				WHERE
					(cs.cancel IS NULL OR cs.cancel != 'Y')
				GROUP BY
					cs.costing_id
			) it ON it.costing_id = c.id`

	if k.ID == BomApproval.ID {
		return `SELECT
				bm.id,
				c.id AS id_costing,
				c.costing_no,
				wl.sales_order_id AS so_id,
				NULL AS so_no,
				wl.id AS line_id,
				bm.bom_no AS doc_no,
				bm.bom_date AS doc_date,
				ln.deldate,
				wl.no_ws AS kpno,
				ln.market,
				q.qty,
				COALESCE(bm.updated_at, bm.created_at) AS waiting_since,` + common + `
			FROM
				bom bm
				JOIN costings c ON c.id = bm.costing_id
				JOIN so_line wl ON wl.id = bm.so_line_id
				LEFT JOIN (` + poLinesSQL("l.id") + `) ln ON ln.id = wl.id
				LEFT JOIN (
					SELECT so_line_id, SUM(qty) AS qty
					FROM so_production
					WHERE (cancel IS NULL OR cancel != 'Y')
					GROUP BY so_line_id
				) q ON q.so_line_id = wl.id` + commonJoins + `
			WHERE
				(bm.cancel IS NULL OR bm.cancel != 'Y')`
	}
	return `SELECT
			c.id,
			c.id AS id_costing,
			c.costing_no,
			cso.id AS so_id,
			cso.so_no,
			NULL AS line_id,
			c.costing_no AS doc_no,
			c.costing_date AS doc_date,
			ln.deldate,
			ln.kpno,
			COALESCE(ln.market, md.destination_name) AS market,
			c.planned_qty AS qty,
			COALESCE(c.updated_at, c.created_at) AS waiting_since,` + common + `
		FROM
			costings c
			LEFT JOIN sales_orders cso ON cso.costing_id = c.id AND (cso.cancel IS NULL OR cso.cancel != 'Y')
			LEFT JOIN (` + poLinesSQL("so.id") + `) ln ON ln.id = cso.id
			LEFT JOIN master_destinations md ON md.id = c.main_destination_id` + commonJoins + `
		WHERE
			(c.cancel IS NULL OR c.cancel != 'Y')`
}

// MarketingDocument is one row of the Approval Costing / Approval BOM table.
type MarketingDocument struct {
	ID        int64   `json:"id"`
	CostingID int64   `json:"costing_id" gorm:"column:id_costing"`
	CostingNo *string `json:"costing_no"`
	// The Sales Order (Costing: one row per active SO) and, for BOM, the worksheet line.
	SoID   *int64  `json:"so_id"`
	SoNo   *string `json:"so_no"`
	LineID *int64  `json:"line_id"`
	// Costing or BOM number and date (YYYY-MM-DD).
	Number string  `json:"number" gorm:"column:doc_no"`
	Date   *string `json:"date" gorm:"column:doc_date"`
	// Due date: the first delivery of the active POs (YYYY-MM-DD).
	DueDate   *string  `json:"due_date" gorm:"column:deldate"`
	Worksheet *string  `json:"worksheet" gorm:"column:kpno"`
	Market    *string  `json:"market"`
	Qty       *float64 `json:"qty"`
	Buyer     *string  `json:"buyer"`
	Brand     *string  `json:"brand"`
	Style     *string  `json:"style" gorm:"column:styleno"`
	// Confirm price (costings.fob_price) and the currency of the Costing.
	ConfirmPrice *float64 `json:"confirm_price" gorm:"column:cfm_price"`
	Currency     *string  `json:"currency"`
	ProductGroup *string  `json:"product_group"`
	ProductItems *string  `json:"product_items" gorm:"column:product_item"`
	Status       string   `json:"status" gorm:"column:approval_status"`
	// An unlock request is waiting, and that request: its reason, who asked (NDS username) and when
	// (YYYY-MM-DD HH:MM:SS).
	UnlockPending     bool    `json:"unlock_pending"`
	UnlockReason      *string `json:"unlock_reason" gorm:"column:reason"`
	UnlockRequestedBy *string `json:"unlock_requested_by" gorm:"column:requested_by"`
	UnlockRequestedAt *string `json:"unlock_requested_at" gorm:"column:requested_at"`
	// Last time the document was saved (YYYY-MM-DD HH:MM:SS): for an Awaiting Approval document, since when it waits.
	WaitingSince *string `json:"waiting_since"`
	// The latest Return to Staff / Cancel note (process_logs).
	Note *string `json:"note" gorm:"-"`
}

// MarketingListFilter are the filters of the page. Both dates (YYYY-MM-DD) or none.
type MarketingListFilter struct {
	Status   string
	Keyword  string
	SearchBy []string
	DateFrom string
	DateTo   string
	Page     int
	PerPage  int
	// One row per document (the Sales Orders of a Costing joined in one row) instead of one row per SO as NDS.
	PerDocument bool
	// Oldest first (id ascending) instead of newest first.
	OldestFirst bool
	// Only the documents with a waiting unlock request (Request Unlock table), ordered by the time of the request;
	// Status is not used.
	UnlockRequests bool
}

// MarketingDocumentPage is one page of rows, the number of documents per status (with the same filters) and the time
// the list was read: sent back with Approve so a document changed after that is not approved unseen.
type MarketingDocumentPage struct {
	Documents    []MarketingDocument `json:"documents"`
	TotalRows    int64               `json:"total_rows"`
	Page         int                 `json:"page"`
	PerPage      int                 `json:"per_page"`
	StatusCounts map[string]int64    `json:"status_counts"`
	// The number of documents per status without the search and dates.
	StatusTotals map[string]int64 `json:"status_totals"`
	// The document that waits for approval the longest (without the search and dates); null when none waits.
	OldestAwaiting *MarketingOldestAwaiting `json:"oldest_awaiting"`
	// Unlock requests only: the number of documents with a waiting request and the oldest request (without the search
	// and dates). StatusCounts and StatusTotals are not counted then.
	RequestTotal  int64                    `json:"request_total"`
	OldestRequest *MarketingOldestAwaiting `json:"oldest_request"`
	SeenAt        string                   `json:"seen_at"`
}

// MarketingOldestAwaiting is the number of a document waiting for approval and since when it waits.
type MarketingOldestAwaiting struct {
	Number       string `json:"number" gorm:"column:doc_no"`
	WaitingSince string `json:"waiting_since"`
}

// whereFilters adds the date and keyword filters of the page (NDS: ApprovalCenterService::filtered).
func whereFilters(filter MarketingListFilter) (string, []any) {
	conditions, values := []string{"1 = 1"}, []any{}
	if filter.DateFrom != "" && filter.DateTo != "" {
		conditions = append(conditions, "DATE(a.doc_date) >= ?", "DATE(a.doc_date) <= ?")
		values = append(values, filter.DateFrom, filter.DateTo)
	}
	if keyword := strings.TrimSpace(filter.Keyword); keyword != "" {
		columns := []string{}
		for _, key := range marketingSearchOrder {
			if len(filter.SearchBy) == 0 || slices.Contains(filter.SearchBy, key) {
				columns = append(columns, MarketingSearchColumns[key])
			}
		}
		if len(columns) == 0 {
			for _, key := range marketingSearchOrder {
				columns = append(columns, MarketingSearchColumns[key])
			}
		}
		likes := make([]string, len(columns))
		for i, column := range columns {
			likes[i] = column + " LIKE ?"
			values = append(values, "%"+keyword+"%")
		}
		conditions = append(conditions, "("+strings.Join(likes, " OR ")+")")
	}
	return strings.Join(conditions, " AND "), values
}

// ListDocuments reads one page of the Approval Costing / Approval BOM table (NDS: ApprovalCenterService::documents),
// newest first. now is the current time in Asia/Jakarta, "YYYY-MM-DD HH:MM:SS".
func (k MarketingDocumentKind) ListDocuments(db *gorm.DB, filter MarketingListFilter, now string) (MarketingDocumentPage, error) {
	page := MarketingDocumentPage{
		Page: filter.Page, PerPage: filter.PerPage, SeenAt: now,
		StatusCounts: map[string]int64{}, StatusTotals: map[string]int64{},
	}
	ready, err := k.unlockReady(db)
	if err != nil {
		return page, err
	}
	from := "(" + k.documentSQL(ready) + ") a"
	where, values := whereFilters(filter)
	if filter.UnlockRequests {
		where = "a.unlock_pending = 1 AND " + where
	}

	countPerStatus := func(where string, values []any) (map[string]int64, error) {
		var counts []struct {
			Status string `gorm:"column:approval_status"`
			Total  int64
		}
		perStatus := map[string]int64{}
		for _, status := range MarketingStatuses {
			perStatus[status] = 0
		}
		err := db.Raw(`SELECT a.approval_status, COUNT(DISTINCT a.id) AS total FROM `+from+` WHERE `+where+
			` GROUP BY a.approval_status`, values...).Scan(&counts).Error
		for _, count := range counts {
			perStatus[count.Status] = count.Total
		}
		return perStatus, err
	}
	if filter.UnlockRequests {
		if err := db.Raw(`SELECT COUNT(DISTINCT a.id) FROM ` + from + ` WHERE a.unlock_pending = 1`).
			Scan(&page.RequestTotal).Error; err != nil {
			return page, err
		}
		var oldest []MarketingOldestAwaiting
		if err := db.Raw(`SELECT a.doc_no, DATE_FORMAT(a.requested_at, '%Y-%m-%d %H:%i:%s') AS waiting_since
			FROM ` + from + `
			WHERE a.unlock_pending = 1 AND a.requested_at IS NOT NULL
			ORDER BY a.requested_at, a.id
			LIMIT 1`).Scan(&oldest).Error; err != nil {
			return page, err
		}
		if len(oldest) > 0 {
			page.OldestRequest = &oldest[0]
		}
	} else {
		if page.StatusCounts, err = countPerStatus(where, values); err != nil {
			return page, err
		}
		if page.StatusTotals, err = countPerStatus("1 = 1", nil); err != nil {
			return page, err
		}
		var oldest []MarketingOldestAwaiting
		if err := db.Raw(`SELECT a.doc_no, DATE_FORMAT(a.waiting_since, '%Y-%m-%d %H:%i:%s') AS waiting_since
			FROM `+from+`
			WHERE a.approval_status = ? AND a.waiting_since IS NOT NULL
			ORDER BY a.waiting_since, a.id
			LIMIT 1`, MarketingStatusAwaiting).Scan(&oldest).Error; err != nil {
			return page, err
		}
		if len(oldest) > 0 {
			page.OldestAwaiting = &oldest[0]
		}
	}

	if !filter.UnlockRequests && slices.Contains(MarketingStatuses, filter.Status) {
		where += " AND a.approval_status = ?"
		values = append(values, filter.Status)
	}
	countSQL := `SELECT COUNT(*) FROM ` + from + ` WHERE ` + where
	if filter.PerDocument {
		countSQL = `SELECT COUNT(DISTINCT a.id) FROM ` + from + ` WHERE ` + where
	}
	if err := db.Raw(countSQL, values...).Scan(&page.TotalRows).Error; err != nil {
		return page, err
	}

	direction := "DESC"
	if filter.OldestFirst {
		direction = "ASC"
	}
	columns := `a.id, a.id_costing, a.costing_no, a.so_id, a.so_no, a.line_id, a.doc_no,
			DATE_FORMAT(a.doc_date, '%Y-%m-%d') AS doc_date,
			DATE_FORMAT(a.deldate, '%Y-%m-%d') AS deldate,
			a.kpno, a.market, a.qty, a.buyer, a.brand, a.styleno, a.cfm_price, a.currency, a.product_group,
			a.product_item, a.approval_status, a.unlock_pending, a.reason, a.requested_by,
			DATE_FORMAT(a.requested_at, '%Y-%m-%d %H:%i:%s') AS requested_at,
			DATE_FORMAT(a.waiting_since, '%Y-%m-%d %H:%i:%s') AS waiting_since`
	groupAndOrder := `ORDER BY a.id ` + direction + `, a.so_id ` + direction
	if filter.UnlockRequests {
		groupAndOrder = `ORDER BY a.requested_at ` + direction + `, a.id ` + direction + `, a.so_id ` + direction
	}
	if filter.PerDocument {
		// Satu baris per dokumen: kolom SO digabung; kolom lain sama di semua baris dokumen itu.
		columns = `a.id, MIN(a.id_costing) AS id_costing, MIN(a.costing_no) AS costing_no, MIN(a.so_id) AS so_id,
			GROUP_CONCAT(DISTINCT a.so_no ORDER BY a.so_id SEPARATOR ', ') AS so_no, MIN(a.line_id) AS line_id,
			MIN(a.doc_no) AS doc_no,
			DATE_FORMAT(MIN(a.doc_date), '%Y-%m-%d') AS doc_date,
			DATE_FORMAT(MIN(a.deldate), '%Y-%m-%d') AS deldate,
			GROUP_CONCAT(DISTINCT a.kpno ORDER BY a.so_id SEPARATOR ', ') AS kpno,
			GROUP_CONCAT(DISTINCT a.market ORDER BY a.so_id SEPARATOR ', ') AS market,
			MAX(a.qty) AS qty, MIN(a.buyer) AS buyer, MIN(a.brand) AS brand, MIN(a.styleno) AS styleno,
			MIN(a.cfm_price) AS cfm_price, MIN(a.currency) AS currency, MIN(a.product_group) AS product_group,
			MIN(a.product_item) AS product_item,
			MIN(a.approval_status) AS approval_status, MAX(a.unlock_pending) AS unlock_pending,
			MIN(a.reason) AS reason, MIN(a.requested_by) AS requested_by,
			DATE_FORMAT(MIN(a.requested_at), '%Y-%m-%d %H:%i:%s') AS requested_at,
			DATE_FORMAT(MIN(a.waiting_since), '%Y-%m-%d %H:%i:%s') AS waiting_since`
		groupAndOrder = `GROUP BY a.id ORDER BY a.id ` + direction
		if filter.UnlockRequests {
			groupAndOrder = `GROUP BY a.id ORDER BY MIN(a.requested_at) ` + direction + `, a.id ` + direction
		}
	}

	page.Documents = []MarketingDocument{}
	err = db.Raw(`SELECT `+columns+`
		FROM `+from+`
		WHERE `+where+`
		`+groupAndOrder+`
		LIMIT ? OFFSET ?`, append(values, filter.PerPage, (filter.Page-1)*filter.PerPage)...).Scan(&page.Documents).Error
	if err != nil {
		return page, err
	}

	ids := make([]int64, len(page.Documents))
	for i, document := range page.Documents {
		ids[i] = document.ID
	}
	notes, err := k.latestNotes(db, ids)
	if err != nil {
		return page, err
	}
	for i := range page.Documents {
		if note, found := notes[page.Documents[i].ID]; found {
			page.Documents[i].Note = note
		}
	}
	return page, nil
}

// CountAwaiting is the number of documents waiting for approval (NDS: summary cards of the page).
func (k MarketingDocumentKind) CountAwaiting(db *gorm.DB) (int64, error) {
	ready, err := k.unlockReady(db)
	if err != nil {
		return 0, err
	}
	var count int64
	err = db.Raw(`SELECT COUNT(DISTINCT a.id) FROM (`+k.documentSQL(ready)+`) a WHERE a.approval_status = ?`,
		MarketingStatusAwaiting).Scan(&count).Error
	return count, err
}

// AwaitingSince is, per document waiting for approval, the time it was last saved (YYYY-MM-DD HH:MM:SS), oldest
// first: the waiting dates the Modules page counts late and new documents from.
func (k MarketingDocumentKind) AwaitingSince(db *gorm.DB) ([]string, error) {
	ready, err := k.unlockReady(db)
	if err != nil {
		return nil, err
	}
	dates := []string{}
	err = db.Raw(`SELECT DATE_FORMAT(MIN(a.waiting_since), '%Y-%m-%d %H:%i:%s') AS waiting_since
		FROM (`+k.documentSQL(ready)+`) a
		WHERE a.approval_status = ? AND a.waiting_since IS NOT NULL
		GROUP BY a.id
		ORDER BY waiting_since`, MarketingStatusAwaiting).Scan(&dates).Error
	return dates, err
}

// UnlockRequestedSince is, per document with a waiting unlock request, the time of that request
// (YYYY-MM-DD HH:MM:SS), oldest first: the number of requests and the dates the Modules page counts late and new ones
// from.
func (k MarketingDocumentKind) UnlockRequestedSince(db *gorm.DB) ([]string, error) {
	ready, err := k.unlockReady(db)
	if err != nil || !ready {
		return []string{}, err
	}
	dates := []string{}
	err = db.Raw(`SELECT DATE_FORMAT(MIN(a.requested_at), '%Y-%m-%d %H:%i:%s') AS requested_at
		FROM (` + k.documentSQL(ready) + `) a
		WHERE a.unlock_pending = 1
		GROUP BY a.id
		ORDER BY requested_at`).Scan(&dates).Error
	return dates, err
}

// latestNotes are the latest Return to Staff / Cancel note per document (NDS: ApprovalService::latestNotes).
func (k MarketingDocumentKind) latestNotes(db *gorm.DB, ids []int64) (map[int64]*string, error) {
	notes := map[int64]*string{}
	if len(ids) == 0 {
		return notes, nil
	}
	var rows []struct {
		DocumentID int64 `gorm:"column:doc_id"`
		Note       *string
	}
	err := db.Raw(`SELECT `+k.LogColumn+` AS doc_id, note FROM process_logs
		WHERE `+k.LogColumn+` IN ? AND doc_type = ? AND action IN ('return', 'cancel')
		ORDER BY id`, ids, k.ID).Scan(&rows).Error
	for _, row := range rows {
		notes[row.DocumentID] = row.Note
	}
	return notes, err
}

// MarketingApprover is the signed-in user who decides: the NDS user (laravel_nds.users), whose id NDS writes in
// approved_by and process_logs.action_by, and whose username it writes in the notes. Unlock writes the name
// (else the username) in the approved_by of the unlock table.
type MarketingApprover struct {
	ID       int64
	Username string
	Name     string
}

// MarketingDecisionResult is what happened to one document of a decision.
type MarketingDecisionResult struct {
	ID      int64  `json:"id"`
	Number  string `json:"number"`
	Success bool   `json:"success"`
	Message string `json:"message"`
}

// Decide approves, returns to staff or cancels the documents (NDS: ApprovalService::decide), in one transaction like
// NDS. Only Awaiting documents are processed; the others, and those a check blocks, come back with the reason.
// seenAt is the time the approver's list was read (a document changed after it is skipped), now the current time in
// Asia/Jakarta ("YYYY-MM-DD HH:MM:SS").
func (k MarketingDocumentKind) Decide(
	db *gorm.DB, ids []int64, action, note, seenAt string, approver MarketingApprover, now time.Time,
) ([]MarketingDecisionResult, error) {
	value, known := marketingActionValues[action]
	if !known {
		return nil, ActionError{Message: "Unknown action " + action}
	}
	note = strings.TrimSpace(note)
	if action != MarketingActionApprove && note == "" {
		return nil, ActionError{Message: "A note is required for Return to Staff and Cancel"}
	}
	// NDS processes them in the order the database returns them: by id.
	ids = uniqueIDs(ids)
	slices.Sort(ids)
	at := now.Format("2006-01-02 15:04:05")
	// HistoryService::stamp(): "23 Oct 2026 @ 2:05 PM".
	stamp := now.Format("2 Jan 2006 @ 3:04 PM")

	results := []MarketingDecisionResult{}
	err := db.Transaction(func(tx *gorm.DB) error {
		ready, err := k.unlockReady(tx)
		if err != nil {
			return err
		}
		var documents []struct {
			ID     int64
			Number string
			Status string
		}
		if err := tx.Raw(`SELECT x.id, x.`+k.NumberColumn+` AS number, `+k.statusSQL("x", ready)+` AS status
			FROM `+k.Table+` x WHERE x.id IN ? FOR UPDATE`, ids).Scan(&documents).Error; err != nil {
			return err
		}
		found := map[int64]int{}
		for i, document := range documents {
			found[document.ID] = i
		}

		eligible := []int64{}
		for _, id := range ids {
			index, exists := found[id]
			if !exists {
				results = append(results, MarketingDecisionResult{ID: id, Message: k.Name + " not found"})
				continue
			}
			document := documents[index]
			result := MarketingDecisionResult{ID: id, Number: document.Number}
			if document.Status != MarketingStatusAwaiting {
				result.Message = "Status is " + MarketingStatusLabel(document.Status) +
					", only Awaiting Approval " + k.PluralName + " can be processed"
				results = append(results, result)
				continue
			}
			reason, err := k.decideBlock(tx, id, action, seenAt, ready)
			if err != nil {
				return err
			}
			if reason != "" {
				result.Message = reason
				results = append(results, result)
				continue
			}
			result.Success = true
			result.Message = map[string]string{
				MarketingActionApprove: "Approved", MarketingActionReturn: "Returned to staff", MarketingActionCancel: "Cancelled",
			}[action]
			results = append(results, result)
			eligible = append(eligible, id)
		}
		if len(eligible) == 0 {
			return nil
		}

		set := map[string]any{"approval": value}
		if action == MarketingActionApprove {
			set["approved_by"] = approver.ID
			set["approved_at"] = at
		}
		if err := tx.Table(k.Table).Where("id IN ?", eligible).UpdateColumns(set).Error; err != nil {
			return err
		}
		for _, result := range results {
			if !result.Success {
				continue
			}
			if action != MarketingActionApprove {
				if err := k.log(tx, result.ID, action, MarketingStatusAwaiting, marketingStatusOfAction[action], note,
					&approver.ID, at); err != nil {
					return err
				}
				continue
			}
			if err := k.log(tx, result.ID, "approved", MarketingStatusAwaiting, MarketingStatusApproved,
				approver.Username+" changed status from Awaiting Approval to Approved on "+stamp+
					". This request has been approved.", &approver.ID, at); err != nil {
				return err
			}
			// Costing is ready for a Sales Order; BOM is only recorded as Approved.
			readyNote := "BOM " + result.Number + " is Approved on " + stamp + "."
			if k.ID == CostingApproval.ID {
				readyNote = "Costing " + result.Number + " is Approved and ready to be created as a Sales Order on " + stamp + "."
			}
			if err := k.log(tx, result.ID, "ready", "", "", readyNote, nil, at); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return results, nil
}

// Unlock opens the documents whose unlock request is waiting (NDS: ApprovalService::unlock), in one transaction like
// NDS: the waiting request becomes A with today's unlock date, the approver's name and the time, and the timeline
// gets "unlocked". NDS checks nothing else. A document without a waiting request comes back with the reason.
// now is the current time in Asia/Jakarta.
func (k MarketingDocumentKind) Unlock(
	db *gorm.DB, ids []int64, approver MarketingApprover, now time.Time,
) ([]MarketingDecisionResult, error) {
	// NDS: array_unique(array_map('intval', $ids)), in the order they were sent.
	ids = uniqueIDs(ids)
	at := now.Format("2006-01-02 15:04:05")
	// NDS userName(): name, else username; the column is 50 characters wide.
	approvedBy := strings.TrimSpace(approver.Name)
	if approvedBy == "" {
		approvedBy = approver.Username
	}
	if runes := []rune(approvedBy); len(runes) > 50 {
		approvedBy = string(runes[:50])
	}

	results := []MarketingDecisionResult{}
	err := db.Transaction(func(tx *gorm.DB) error {
		ready, err := k.unlockReady(tx)
		if err != nil {
			return err
		}
		if !ready {
			return ActionError{Message: "Unlock is not active yet: the " + k.UnlockTable + " table does not exist in NDS"}
		}
		var documents []struct {
			ID     int64
			Number string
		}
		if err := tx.Raw(`SELECT x.id, x.`+k.NumberColumn+` AS number FROM `+k.Table+` x WHERE x.id IN ?`, ids).
			Scan(&documents).Error; err != nil {
			return err
		}
		numbers := map[int64]string{}
		for _, document := range documents {
			numbers[document.ID] = document.Number
		}

		for _, id := range ids {
			number, exists := numbers[id]
			if !exists {
				results = append(results, MarketingDecisionResult{ID: id, Message: k.Name + " not found"})
				continue
			}
			result := MarketingDecisionResult{ID: id, Number: number}
			update := tx.Exec(`UPDATE `+k.UnlockTable+`
				SET status = ?, unlock_date = ?, approved_by = ?, approved_at = ?
				WHERE `+k.UnlockIDColumn+` = ? AND status = ?`,
				unlockApproved, now.Format("2006-01-02"), approvedBy, at, id, unlockWaiting)
			if update.Error != nil {
				return update.Error
			}
			if update.RowsAffected == 0 {
				result.Message = "There is no waiting unlock request any more (it was cancelled or already unlocked)"
				results = append(results, result)
				continue
			}
			if err := k.log(tx, id, "unlocked", MarketingStatusApproved, MarketingStatusUnlocked,
				k.Label+" "+number+" di-unlock sampai disimpan (setelah Save menunggu approval lagi).",
				&approver.ID, at); err != nil {
				return err
			}
			result.Success = true
			result.Message = "Unlocked"
			results = append(results, result)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return results, nil
}

// decideBlock is why an Awaiting document may not get the action; "" = it may (NDS: ApprovalService::decideBlock).
func (k MarketingDocumentKind) decideBlock(tx *gorm.DB, id int64, action, seenAt string, ready bool) (string, error) {
	if k.ID == CostingApproval.ID && action == MarketingActionCancel {
		var hasActiveSo bool
		if err := tx.Raw(`SELECT EXISTS(SELECT 1 FROM sales_orders WHERE costing_id = ? AND (cancel IS NULL OR cancel != 'Y'))`,
			id).Scan(&hasActiveSo).Error; err != nil {
			return "", err
		}
		if hasActiveSo {
			return "It already has an active Sales Order. Cancel or change the SO first.", nil
		}
	}
	// A BOM whose worksheet already has a (non general) PO may not be cancelled.
	if k.ID == BomApproval.ID && action == MarketingActionCancel {
		var poNumbers *string
		if err := tx.Raw(`SELECT GROUP_CONCAT(DISTINCT h.po_no SEPARATOR ', ')
			FROM bom b
				JOIN po_items i ON i.so_line_id = b.so_line_id AND (i.cancel IS NULL OR i.cancel != 'Y')
				JOIN po_header h ON h.id = i.purchase_order_id AND LOWER(COALESCE(h.status, '')) != 'cancel'
			WHERE b.id = ?`, id).Scan(&poNumbers).Error; err != nil {
			return "", err
		}
		if poNumbers != nil && *poNumbers != "" {
			return "It cannot be cancelled because its materials are already ordered from the supplier (" + *poNumbers +
				"). If the BOM really has to be cancelled, ask Purchasing to cancel the PO first.", nil
		}
	}
	if seenAt != "" {
		changed, err := k.changedSince(tx, id, seenAt)
		if err != nil {
			return "", err
		}
		if changed {
			return "It was changed after your list was loaded. Check it again, then try again.", nil
		}
	}
	if k.ID == BomApproval.ID && action == MarketingActionApprove {
		var costingStatus *string
		if err := tx.Raw(`SELECT `+CostingApproval.statusSQL("x", ready)+` FROM costings x
			WHERE x.id = (SELECT costing_id FROM bom WHERE id = ?) LIMIT 1`, id).Scan(&costingStatus).Error; err != nil {
			return "", err
		}
		if costingStatus == nil || *costingStatus != MarketingStatusApproved {
			return "Its Costing is not Approved yet.", nil
		}
		missing, err := bomIncomplete(tx, id)
		if err != nil {
			return "", err
		}
		if len(missing) > 0 {
			return "Material " + strings.Join(missing, ", ") + " has no item / cons yet.", nil
		}
	}
	return "", nil
}

// changedSince: the document (header or its rows) was changed after since (NDS: ApprovalService::changedSince).
func (k MarketingDocumentKind) changedSince(tx *gorm.DB, id int64, since string) (bool, error) {
	newer := func(table, key string) (bool, error) {
		var exists bool
		err := tx.Raw(`SELECT EXISTS(SELECT 1 FROM `+table+` WHERE `+key+` = ? AND updated_at > ?)`, id, since).
			Scan(&exists).Error
		return exists, err
	}
	checks := [][2]string{{"costings", "id"}, {"costing_materials", "costing_id"}, {"costing_charges", "costing_id"}}
	if k.ID == BomApproval.ID {
		checks = [][2]string{{"bom", "id"}, {"bom_materials", "bom_id"}}
	}
	for _, check := range checks {
		changed, err := newer(check[0], check[1])
		if err != nil || changed {
			return changed, err
		}
	}
	if k.ID != BomApproval.ID {
		return false, nil
	}
	var changed bool
	err := tx.Raw(`SELECT EXISTS(
			SELECT 1 FROM bom_material_details d JOIN bom_materials m ON m.id = d.bom_materials_id
			WHERE m.bom_id = ? AND d.updated_at > ?
		)`, id, since).Scan(&changed).Error
	return changed, err
}

// bomIncomplete are the content names of the active BOM materials whose item or cons is empty
// (NDS: ApprovalService::bomIncomplete).
func bomIncomplete(tx *gorm.DB, bomID int64) ([]string, error) {
	var materials []struct {
		ID          int64
		ItemID      *int64
		Cons        *float64
		ContentName *string
	}
	if err := tx.Raw(`SELECT m.id, m.item_id, m.cons, ct.content_name
		FROM bom_materials m
			LEFT JOIN costing_materials cm ON cm.id = m.costing_materials_id
			LEFT JOIN master_contents ct ON ct.id = cm.content_id
		WHERE (m.cancel IS NULL OR m.cancel != 'Y') AND m.bom_id = ?
		ORDER BY m.id`, bomID).Scan(&materials).Error; err != nil {
		return nil, err
	}
	type detail struct {
		MaterialID   int64 `gorm:"column:bom_materials_id"`
		MasterItemID *int64
		Cons         *float64
	}
	details := map[int64][]detail{}
	if len(materials) > 0 {
		ids := make([]int64, len(materials))
		for i, material := range materials {
			ids[i] = material.ID
		}
		var rows []detail
		if err := tx.Raw(`SELECT bom_materials_id, master_item_id, cons FROM bom_material_details
			WHERE (cancel IS NULL OR cancel != 'Y') AND bom_materials_id IN ?`, ids).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, row := range rows {
			details[row.MaterialID] = append(details[row.MaterialID], row)
		}
	}
	missing := []string{}
	for _, material := range materials {
		rows, found := details[material.ID]
		if !found {
			rows = []detail{{}}
		}
		for _, row := range rows {
			// PHP: !($d->master_item_id ?: $m->item_id) || (float) ($d->cons ?? $m->cons) <= 0
			itemID := row.MasterItemID
			if itemID == nil || *itemID == 0 {
				itemID = material.ItemID
			}
			cons := row.Cons
			if cons == nil {
				cons = material.Cons
			}
			if itemID == nil || *itemID == 0 || cons == nil || *cons <= 0 {
				name := "tanpa content"
				if material.ContentName != nil && *material.ContentName != "" {
					name = *material.ContentName
				}
				missing = append(missing, name)
				break
			}
		}
	}
	return missing, nil
}

// log adds a row to process_logs, the timeline NDS shows (NDS: ApprovalService::log). actionBy nil = by the system.
// Empty from / to = NULL.
func (k MarketingDocumentKind) log(tx *gorm.DB, id int64, action, from, to, note string, actionBy *int64, at string) error {
	var costingID, salesOrderID, bomID *int64
	if k.ID == CostingApproval.ID {
		costingID = &id
	} else {
		bomID = &id
		var bom struct {
			CostingID    *int64
			SalesOrderID *int64
		}
		if err := tx.Raw(`SELECT b.costing_id, l.sales_order_id FROM bom b LEFT JOIN so_line l ON l.id = b.so_line_id
			WHERE b.id = ? LIMIT 1`, id).Scan(&bom).Error; err != nil {
			return err
		}
		costingID, salesOrderID = bom.CostingID, bom.SalesOrderID
	}
	nullable := func(text string) *string {
		if text == "" {
			return nil
		}
		return &text
	}
	return tx.Exec(`INSERT INTO process_logs
			(costing_id, sales_orders_id, bom_id, doc_type, action, from_status, to_status, note, action_by,
			action_at, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		costingID, salesOrderID, bomID, k.ID, action, nullable(from), nullable(to), note, actionBy, at, at, at).Error
}

// MarketingStatusLabel is the status as the NDS page names it.
func MarketingStatusLabel(status string) string {
	switch status {
	case MarketingStatusAwaiting:
		return "Awaiting Approval"
	case MarketingStatusReturn:
		return "Return to Staff"
	case MarketingStatusCancel:
		return "Cancel"
	case MarketingStatusApproved:
		return "Approved"
	case MarketingStatusUnlocked:
		return "Unlocked"
	}
	return status
}

// MarketingTimelineEntry is one line of the timeline of a Costing (process_logs), oldest first.
type MarketingTimelineEntry struct {
	ID          int64   `json:"id"`
	Type        *string `json:"type" gorm:"column:log_type"`
	Action      *string `json:"action"`
	Description *string `json:"description" gorm:"column:log_note"`
	// Username of process_logs.action_by; empty when the user is not found (NDS shows no name then).
	User *string `json:"user" gorm:"column:log_user"`
	// true when process_logs.action_by is empty: written by NDS itself, e.g. "ready".
	BySystem bool    `json:"by_system" gorm:"-"`
	At       *string `json:"at" gorm:"column:log_at"`
}

// CostingTimeline is the timeline of a Costing, with its BOMs and SOs (NDS: HistoryService::timeline): all
// process_logs of the costings with this costing number. Usernames come from the users of nds, else from the NDS
// login users (ndsDB, laravel_nds), where the users of this app are.
func CostingTimeline(db, ndsDB *gorm.DB, costingID int64) (string, []MarketingTimelineEntry, error) {
	var number *string
	if err := db.Raw(`SELECT costing_no FROM costings WHERE id = ?`, costingID).Scan(&number).Error; err != nil {
		return "", nil, err
	}
	if number == nil {
		return "", nil, ActionError{Message: "Costing not found"}
	}
	var rows []struct {
		MarketingTimelineEntry
		ActionBy *int64
	}
	if err := db.Raw(`SELECT
			l.id, l.doc_type AS log_type, l.action, l.note AS log_note, u.username AS log_user, l.action_by,
			DATE_FORMAT(l.action_at, '%Y-%m-%d %H:%i:%s') AS log_at
		FROM process_logs l
			JOIN costings c ON c.id = l.costing_id
			LEFT JOIN users u ON u.id = l.action_by
		WHERE c.costing_no = ?
		ORDER BY l.action_at, l.id`, *number).Scan(&rows).Error; err != nil {
		return "", nil, err
	}

	unknown := []int64{}
	for _, row := range rows {
		if row.User == nil && row.ActionBy != nil {
			unknown = append(unknown, *row.ActionBy)
		}
	}
	names := map[int64]string{}
	if len(unknown) > 0 {
		var users []struct {
			ID       int64
			Username string
		}
		if err := ndsDB.Raw(`SELECT id, username FROM users WHERE id IN ?`, uniqueIDs(unknown)).Scan(&users).Error; err != nil {
			return "", nil, err
		}
		for _, user := range users {
			names[user.ID] = user.Username
		}
	}

	entries := make([]MarketingTimelineEntry, len(rows))
	for i, row := range rows {
		entries[i] = row.MarketingTimelineEntry
		entries[i].BySystem = row.ActionBy == nil
		if name, found := names[valueOr(row.ActionBy, 0)]; entries[i].User == nil && found {
			entries[i].User = &name
		}
	}
	return *number, entries, nil
}

// FindMarketingKind is the kind with this ID ("costing" or "bom").
func FindMarketingKind(id string) (MarketingDocumentKind, bool) {
	for _, kind := range MarketingApprovalKinds {
		if kind.ID == id {
			return kind, true
		}
	}
	return MarketingDocumentKind{}, false
}

func uniqueIDs(ids []int64) []int64 {
	unique := []int64{}
	for _, id := range ids {
		if !slices.Contains(unique, id) {
			unique = append(unique, id)
		}
	}
	return unique
}

// String is for log lines.
func (k MarketingDocumentKind) String() string { return fmt.Sprintf("%s approval", k.Label) }

func valueOr(value *int64, fallback int64) int64 {
	if value == nil {
		return fallback
	}
	return *value
}
