package models

import (
	"sort"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// PO Non General approval = the NDS pages Purchasing > PO Non General > Approval - Manager and Approval - Director,
// ported from nds/app/Services/Purchasing/PoApprovalService.php (listing, decide, log), PoItemFormService.php (find,
// items, costs, totals, timeline, receivedQty), PoUnlockService.php (Request Unlock) and PoItemSbSync.php (the
// Signalbit sync, in poNonGeneralSignalbit.go).
//
// Tables (database nds, the Marketing connection):
//
//   - po_header: the PO (one supplier). Its status is not one column but follows from status, approved_at and
//     manager_approved_at (poNonGeneralStatusSQL). manager_approved_by / approved_by = users.id of the approvers.
//   - po_items: the PO rows, each one item of a WS (so_line); cancel = 'Y' rows are left out.
//   - po_other_costs: other costs; master_cost_category.sign_multiplier tells whether one lowers the total.
//   - process_logs (doc_type po_item, po_header_id): the PO history; every decision adds one row, as in NDS.
//   - unlock_po: Request Unlock of an Approved PO (only when the table exists, like NDS PoUnlockService::ready).
//
// What NDS shows on these pages, and so what is here: Approve and Cancel for the POs that wait for the stage, and
// at the Manager also Unlock for an Approved PO with a waiting Request Unlock. Return to Staff and Reject Unlock are
// hidden in NDS, so they are not here either. NDS sends no note with a decision, so none is written to NDS here.

// Statuses as NDS names them (PoItemService::STATUS_SQL).
const (
	poNonGeneralAwaitingManager  = "awaiting_manager"
	poNonGeneralAwaitingDirector = "awaiting_director"
	poNonGeneralCancel           = "cancel"
	poNonGeneralApproved         = "approved"
	poNonGeneralReturn           = "return"
)

// poNonGeneralStatusSQL is the status of the PO h, exactly as NDS works it out: cancel > return > approved (by the
// Director) > awaiting director (approved by the Manager) > awaiting manager.
const poNonGeneralStatusSQL = `(CASE
		WHEN LOWER(h.status) = 'cancel' THEN 'cancel'
		WHEN LOWER(h.status) = 'return' THEN 'return'
		WHEN h.approved_at IS NOT NULL THEN 'approved'
		WHEN h.manager_approved_at IS NOT NULL THEN 'awaiting_director'
		ELSE 'awaiting_manager'
	END)`

// poNonGeneralListLimit is the number of POs shown in the Approved and Cancelled tabs, the newest first. NDS pages
// these tabs; here only the newest are loaded, the tab still says how many there are.
const poNonGeneralListLimit = 100

// poNonGeneralPpnPercent is the PPN added to an other cost marked PPN (PoItemFormService::PPN_PERCENT).
const poNonGeneralPpnPercent = 11

// Actions of the approval pages (PoApprovalService::decide), and their names in process_logs (LOG_ACTIONS).
const (
	PoNonGeneralApprove = "approve"
	PoNonGeneralCancel  = "cancel"
	PoNonGeneralUnlock  = "unlock"
)

var poNonGeneralLogActions = map[string]string{
	PoNonGeneralApprove: "approved", PoNonGeneralCancel: "cancelled", PoNonGeneralUnlock: "unlocked",
}

// PoNonGeneralStage is one of the two approval pages: Manager or Director.
type PoNonGeneralStage struct {
	// approval_menus.code that opens the page; also the approval type in the approval history.
	MenuCode string
	// Manager or Director.
	Name string
	// Status of the POs that wait for this stage.
	Status string
}

var (
	PoNonGeneralManagerStage = PoNonGeneralStage{
		MenuCode: "po-non-general-approval-manager", Name: "Manager", Status: poNonGeneralAwaitingManager,
	}
	PoNonGeneralDirectorStage = PoNonGeneralStage{
		MenuCode: "po-non-general-approval-director", Name: "Director", Status: poNonGeneralAwaitingDirector,
	}
	PoNonGeneralStages = []PoNonGeneralStage{PoNonGeneralManagerStage, PoNonGeneralDirectorStage}
)

// PoNonGeneralItem is one row of a PO.
type PoNonGeneralItem struct {
	ID           uint64   `json:"id"`
	Worksheet    *string  `json:"worksheet"` // No WS
	Style        *string  `json:"style"`
	Buyer        *string  `json:"buyer"`
	Name         *string  `json:"name"`
	Qty          float64  `json:"qty"`
	Unit         *string  `json:"unit"`
	Price        float64  `json:"price"`
	PriceCosting *float64 `json:"price_costing"`

	PoID          uint64  `json:"-" gorm:"column:purchase_order_id"`
	SoLineID      *uint64 `json:"-"`
	ItemID        *uint64 `json:"-"`
	ConvertUnitID *uint64 `json:"-"`
}

// PoNonGeneralCost is one other cost of a PO.
type PoNonGeneralCost struct {
	Category *string `json:"category"`
	// Signed: negative when its category lowers the total (Discount and the like).
	Amount      float64 `json:"amount"`
	IsPpn       bool    `json:"is_ppn" gorm:"-"`
	Description *string `json:"description"`

	PoID         uint64   `json:"-" gorm:"column:purchase_order_id"`
	RawAmount    *float64 `json:"-"`
	SignedAmount *float64 `json:"-"`
	PpnFlag      *int64   `json:"-"`
}

// PoNonGeneralEvent is one line of the PO history (the NDS timeline): created, approved, cancelled, unlocked, ...
type PoNonGeneralEvent struct {
	Action   string  `json:"action"`
	Revision int     `json:"revision"`
	From     *string `json:"from"`
	To       *string `json:"to"`
	Note     *string `json:"note"`
	// Name of who did it (the username when the user is not found).
	User *string `json:"user"`
	At   *string `json:"at"` // "YYYY-MM-DD HH:MM:SS"

	PoID     uint64  `json:"-" gorm:"column:po_header_id"`
	ActionBy *uint64 `json:"-"`
}

// PoNonGeneralUnlockRequest is the waiting Request Unlock of an Approved PO.
type PoNonGeneralUnlockRequest struct {
	Reason      string  `json:"reason"`
	RequestedBy *string `json:"requested_by"`
	RequestedAt *string `json:"requested_at"`

	PoID uint64 `json:"-" gorm:"column:po_header_id"`
}

// PoNonGeneralForApproval is one PO on an approval page.
type PoNonGeneralForApproval struct {
	ID           uint64  `json:"id"`
	Number       string  `json:"number"`
	Date         *string `json:"date"`          // PO date, YYYY-MM-DD
	ExpectedDate *string `json:"expected_date"` // the due date, YYYY-MM-DD
	// Category type (master_group), the code when the group is not found.
	Type           *string `json:"type"`
	CommercialType *string `json:"commercial_type"`
	Supplier       *string `json:"supplier"`
	// Styles of the WS of its rows, "A, B".
	Styles         *string `json:"styles"`
	PaymentTerm    *string `json:"payment_term"`
	PaymentDays    *string `json:"payment_days"`
	PaymentDayType *string `json:"payment_day_type"`
	Currency       string  `json:"currency"`
	// PPN rate in percent (0 = no PPN).
	PpnRate float64 `json:"ppn_rate"`
	Notes   *string `json:"notes"`
	Status  string  `json:"status"`
	// Revision number: goes up each time an Approved PO is unlocked to be revised.
	Revision int `json:"revision" gorm:"-"`
	// Who made the PO: the name, or the username when not found.
	SubmittedBy         string  `json:"submitted_by" gorm:"-"`
	SubmittedByUsername *string `json:"submitted_by_username" gorm:"column:created_by"`
	CreatedAt           *string `json:"created_at"`
	// For a PO that waits: since when it waits for this stage (submitted or saved / approved by the Manager).
	WaitingSince     *string                    `json:"waiting_since" gorm:"-"`
	SavedInSignalbit bool                       `json:"saved_in_signalbit" gorm:"-"`
	Manager          *PoGeneralStageApproval    `json:"manager" gorm:"-"`
	Director         *PoGeneralStageApproval    `json:"director" gorm:"-"`
	UnlockRequest    *PoNonGeneralUnlockRequest `json:"unlock_request" gorm:"-"`
	// Totals as NDS works them out (PoItemFormService::totals).
	ItemsTotal     float64             `json:"items_total" gorm:"-"`
	OtherCostTotal float64             `json:"other_cost_total" gorm:"-"`
	DiscountTotal  float64             `json:"discount_total" gorm:"-"`
	PpnTotal       float64             `json:"ppn_total" gorm:"-"`
	Total          float64             `json:"total" gorm:"-"`
	Items          []PoNonGeneralItem  `json:"items" gorm:"-"`
	Costs          []PoNonGeneralCost  `json:"costs" gorm:"-"`
	History        []PoNonGeneralEvent `json:"history" gorm:"-"`

	RevisionNo        *string `json:"-"`
	ManagerApprovedBy *uint64 `json:"-"`
	ManagerApprovedAt *string `json:"-"`
	ApprovedBy        *uint64 `json:"-"`
	ApprovedAt        *string `json:"-"`
	UpdatedAt         *string `json:"-"`
	SbPoID            *int64  `json:"-"`
	SentAt            *string `json:"-"`
	SentBy            *string `json:"-"`
}

// PoNonGeneralApprovalPage is what an approval page shows, in the tabs of NDS.
type PoNonGeneralApprovalPage struct {
	// The POs that wait for this stage, all of them.
	Waiting []PoNonGeneralForApproval `json:"waiting"`
	// Approved POs with a waiting Request Unlock (Manager only, when the feature is ready in NDS).
	UnlockRequests []PoNonGeneralForApproval `json:"unlock_requests"`
	// The newest Approved and Cancelled POs (ListLimit), and how many there are in all.
	Approved       []PoNonGeneralForApproval `json:"approved"`
	ApprovedTotal  int64                     `json:"approved_total"`
	Cancelled      []PoNonGeneralForApproval `json:"cancelled"`
	CancelledTotal int64                     `json:"cancelled_total"`
	ListLimit      int                       `json:"list_limit"`
	// true when this page can Unlock (the Manager, with the unlock_po table in NDS).
	CanUnlock bool `json:"can_unlock"`
}

// poNonGeneralTablesExist tells whether the PO Non General tables are in the nds database. Without them the pages are
// empty.
func poNonGeneralTablesExist(ndsDB *gorm.DB) bool {
	migrator := ndsDB.Migrator()
	return migrator.HasTable("po_header") && migrator.HasTable("po_items") && migrator.HasTable("po_other_costs")
}

// poNonGeneralUnlockReady tells whether Request Unlock is on in NDS (PoUnlockService::ready: the table exists).
func poNonGeneralUnlockReady(ndsDB *gorm.DB) bool {
	return ndsDB.Migrator().HasTable("unlock_po")
}

// poNonGeneralLowersTotal is the SQL test "this cost category lowers the total" (PoItemFormService::sqlMin).
func poNonGeneralLowersTotal(column string) string {
	return "COALESCE(LOWER(TRIM(" + column + ")) IN ('min', 'minus', '-') OR TRIM(" + column + ") LIKE '-%', 0)"
}

// ListPoNonGeneralForApproval returns the approval page of a stage (PoApprovalService::listing, all tabs at once).
func ListPoNonGeneralForApproval(ndsDB, usersDB *gorm.DB, stage PoNonGeneralStage) (PoNonGeneralApprovalPage, error) {
	page := PoNonGeneralApprovalPage{
		Waiting: []PoNonGeneralForApproval{}, UnlockRequests: []PoNonGeneralForApproval{},
		Approved: []PoNonGeneralForApproval{}, Cancelled: []PoNonGeneralForApproval{}, ListLimit: poNonGeneralListLimit,
	}
	if !poNonGeneralTablesExist(ndsDB) {
		return page, nil
	}
	page.CanUnlock = stage == PoNonGeneralManagerStage && poNonGeneralUnlockReady(ndsDB)

	var err error
	if page.Waiting, err = readPoNonGenerals(ndsDB, usersDB, poNonGeneralStatusSQL+" = ?", []any{stage.Status}, 0); err != nil {
		return page, err
	}
	if page.CanUnlock {
		page.UnlockRequests, err = readPoNonGenerals(ndsDB, usersDB, poNonGeneralStatusSQL+` = 'approved'
			AND EXISTS (SELECT 1 FROM unlock_po ul WHERE ul.po_header_id = h.id AND ul.status = 'W')`, nil, 0)
		if err != nil {
			return page, err
		}
	}
	if page.Approved, err = readPoNonGenerals(ndsDB, usersDB, poNonGeneralStatusSQL+" = ?",
		[]any{poNonGeneralApproved}, poNonGeneralListLimit); err != nil {
		return page, err
	}
	if page.Cancelled, err = readPoNonGenerals(ndsDB, usersDB, poNonGeneralStatusSQL+" = ?",
		[]any{poNonGeneralCancel}, poNonGeneralListLimit); err != nil {
		return page, err
	}
	for status, total := range map[string]*int64{poNonGeneralApproved: &page.ApprovedTotal, poNonGeneralCancel: &page.CancelledTotal} {
		if err := ndsDB.Raw(`SELECT COUNT(*) FROM po_header h WHERE `+poNonGeneralStatusSQL+` = ?`, status).
			Scan(total).Error; err != nil {
			return page, err
		}
	}

	// Waiting since: for the Manager since it was submitted (or saved again), for the Director since the Manager
	// approved it; an unlock request since it was requested.
	for index := range page.Waiting {
		po := &page.Waiting[index]
		po.WaitingSince = po.UpdatedAt
		if po.WaitingSince == nil {
			po.WaitingSince = po.CreatedAt
		}
		if stage == PoNonGeneralDirectorStage && po.ManagerApprovedAt != nil {
			po.WaitingSince = po.ManagerApprovedAt
		}
	}
	for index := range page.UnlockRequests {
		po := &page.UnlockRequests[index]
		if po.UnlockRequest != nil {
			po.WaitingSince = po.UnlockRequest.RequestedAt
		}
	}
	return page, nil
}

// readPoNonGenerals reads the POs that match the condition, the newest first (NDS orders by id desc), at most limit
// (0 = all), with their rows, other costs, totals, history, waiting Request Unlock and the names of the people.
func readPoNonGenerals(
	ndsDB, usersDB *gorm.DB, condition string, args []any, limit int,
) ([]PoNonGeneralForApproval, error) {
	pos := []PoNonGeneralForApproval{}
	migrator := ndsDB.Migrator()
	sbPoID := "NULL"
	if migrator.HasColumn("po_header", "sb_po_id") {
		sbPoID = "h.sb_po_id"
	}
	// Sending the PO to the supplier is not in process_logs; NDS takes it from po_header when it has the columns.
	sent := "NULL AS sent_at, NULL AS sent_by"
	if migrator.HasColumn("po_header", "sent_at") && migrator.HasColumn("po_header", "sent_by") {
		sent = "DATE_FORMAT(h.sent_at, '%Y-%m-%d %H:%i:%s') AS sent_at, h.sent_by"
	}
	query := `
		SELECT h.id, COALESCE(h.po_no, '') AS number, DATE_FORMAT(h.po_date, '%Y-%m-%d') AS date,
			DATE_FORMAT(h.expected_date, '%Y-%m-%d') AS expected_date, COALESCE(g.group_name, h.po_type) AS type,
			h.commercial_type, sp.name AS supplier, st.styles, pt.term_code AS payment_term, h.payment_days,
			h.payment_day_type, COALESCE(NULLIF(cu.currency_code, ''), 'IDR') AS currency,
			COALESCE(h.ppn, 0) AS ppn_rate, h.notes, ` + poNonGeneralStatusSQL + ` AS status, h.revision_no,
			h.created_by, DATE_FORMAT(h.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
			DATE_FORMAT(h.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
			h.manager_approved_by, DATE_FORMAT(h.manager_approved_at, '%Y-%m-%d %H:%i:%s') AS manager_approved_at,
			h.approved_by, DATE_FORMAT(h.approved_at, '%Y-%m-%d %H:%i:%s') AS approved_at,
			` + sbPoID + ` AS sb_po_id, ` + sent + `
		FROM po_header h
		LEFT JOIN master_partners sp ON sp.id = h.supplier_id
		LEFT JOIN master_payment_terms pt ON pt.id = h.payment_term_id
		LEFT JOIN master_currencies cu ON cu.id = h.currency_id
		LEFT JOIN master_group g ON g.group_code = h.po_type
		LEFT JOIN (
			SELECT i.purchase_order_id, GROUP_CONCAT(DISTINCT c.style ORDER BY c.style SEPARATOR ', ') AS styles
			FROM po_items i
			JOIN so_line l ON l.id = i.so_line_id
			JOIN sales_orders s ON s.id = l.sales_order_id
			JOIN costings c ON c.id = s.costing_id
			WHERE (i.cancel IS NULL OR i.cancel != 'Y')
			GROUP BY i.purchase_order_id
		) st ON st.purchase_order_id = h.id
		WHERE ` + condition + `
		ORDER BY h.id DESC`
	if limit > 0 {
		query += " LIMIT " + strconv.Itoa(limit)
	}
	if err := ndsDB.Raw(query, args...).Scan(&pos).Error; err != nil || len(pos) == 0 {
		return pos, err
	}

	poIDs := make([]uint64, 0, len(pos))
	userIDs := map[uint64]bool{}
	usernames := map[string]bool{}
	for _, po := range pos {
		poIDs = append(poIDs, po.ID)
		for _, id := range []*uint64{po.ManagerApprovedBy, po.ApprovedBy} {
			if id != nil && *id != 0 {
				userIDs[*id] = true
			}
		}
		if po.SubmittedByUsername != nil && *po.SubmittedByUsername != "" {
			usernames[*po.SubmittedByUsername] = true
		}
	}

	itemsOfPo, err := poNonGeneralItems(ndsDB, poIDs)
	if err != nil {
		return nil, err
	}
	costsOfPo, err := poNonGeneralCosts(ndsDB, poIDs)
	if err != nil {
		return nil, err
	}
	historyOfPo, err := poNonGeneralHistory(ndsDB, poIDs)
	if err != nil {
		return nil, err
	}
	for _, events := range historyOfPo {
		for _, event := range events {
			if event.ActionBy != nil && *event.ActionBy != 0 {
				userIDs[*event.ActionBy] = true
			}
		}
	}
	unlockOfPo, err := poNonGeneralUnlockRequests(ndsDB, poIDs)
	if err != nil {
		return nil, err
	}
	approverNames, err := userNamesByID(usersDB, userIDs)
	if err != nil {
		return nil, err
	}
	makerNames, err := userNames(usersDB, usernames)
	if err != nil {
		return nil, err
	}

	for index := range pos {
		po := &pos[index]
		po.Items = itemsOfPo[po.ID]
		if po.Items == nil {
			po.Items = []PoNonGeneralItem{}
		}
		po.Costs = costsOfPo[po.ID]
		if po.Costs == nil {
			po.Costs = []PoNonGeneralCost{}
		}
		po.addTotals()

		po.SubmittedBy = ""
		if po.SubmittedByUsername != nil {
			po.SubmittedBy = nameOrUsername(makerNames, *po.SubmittedByUsername)
		}
		po.Revision = int(phpInt(po.RevisionNo))
		po.SavedInSignalbit = po.SbPoID != nil && *po.SbPoID != 0
		po.Manager = poGeneralStageApproval(po.ManagerApprovedBy, po.ManagerApprovedAt, approverNames)
		po.Director = poGeneralStageApproval(po.ApprovedBy, po.ApprovedAt, approverNames)
		if po.Status == poNonGeneralApproved {
			po.UnlockRequest = unlockOfPo[po.ID]
		}
		po.History = po.timeline(historyOfPo[po.ID], approverNames)
	}
	return pos, nil
}

// poNonGeneralItems reads the active rows of the POs (PoItemFormService::items): the same item of the same WS line
// in the same unit stays together, in the order the first of them was added.
func poNonGeneralItems(ndsDB *gorm.DB, poIDs []uint64) (map[uint64][]PoNonGeneralItem, error) {
	var rows []PoNonGeneralItem
	if err := ndsDB.Raw(`
		SELECT i.id, i.purchase_order_id, i.so_line_id, i.item_id, i.convert_unit_id, l.no_ws AS worksheet, c.style,
			bp.name AS buyer, mi.items_name AS name, COALESCE(i.qty, 0) AS qty, u.unit_code AS unit,
			COALESCE(i.price, 0) AS price, i.price_costing
		FROM po_items i
		LEFT JOIN so_line l ON l.id = i.so_line_id
		LEFT JOIN sales_orders s ON s.id = l.sales_order_id
		LEFT JOIN costings c ON c.id = s.costing_id
		LEFT JOIN master_partners bp ON bp.id = c.buyer_id
		LEFT JOIN master_items mi ON mi.id = i.item_id
		LEFT JOIN master_units u ON u.id = i.unit_id
		WHERE i.purchase_order_id IN ? AND (i.cancel IS NULL OR i.cancel != 'Y')
		ORDER BY i.id`, poIDs,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}

	idText := func(id *uint64) string {
		if id == nil {
			return ""
		}
		return strconv.FormatUint(*id, 10)
	}
	groups := map[uint64][]string{}
	groupRows := map[uint64]map[string][]PoNonGeneralItem{}
	for _, row := range rows {
		key := idText(row.SoLineID) + "|" + idText(row.ItemID) + "|" + idText(row.ConvertUnitID)
		if groupRows[row.PoID] == nil {
			groupRows[row.PoID] = map[string][]PoNonGeneralItem{}
		}
		if _, seen := groupRows[row.PoID][key]; !seen {
			groups[row.PoID] = append(groups[row.PoID], key)
		}
		groupRows[row.PoID][key] = append(groupRows[row.PoID][key], row)
	}
	items := map[uint64][]PoNonGeneralItem{}
	for poID, keys := range groups {
		for _, key := range keys {
			items[poID] = append(items[poID], groupRows[poID][key]...)
		}
	}
	return items, nil
}

// poNonGeneralCosts reads the active other costs of the POs (PoItemFormService::costs).
func poNonGeneralCosts(ndsDB *gorm.DB, poIDs []uint64) (map[uint64][]PoNonGeneralCost, error) {
	var rows []PoNonGeneralCost
	if err := ndsDB.Raw(`
		SELECT c.purchase_order_id, c.cost_category AS category, c.amount AS raw_amount, c.is_ppn AS ppn_flag,
			c.description,
			CASE WHEN `+poNonGeneralLowersTotal("m.sign_multiplier")+` THEN -ABS(c.amount) ELSE c.amount END AS signed_amount
		FROM po_other_costs c
		LEFT JOIN master_cost_category m ON m.id = c.cost_category_id
			OR (c.cost_category_id IS NULL AND UPPER(TRIM(m.cost_category_name)) = UPPER(TRIM(c.cost_category)))
		WHERE c.purchase_order_id IN ? AND (c.cancel IS NULL OR c.cancel != 'Y')
		ORDER BY c.purchase_order_id, c.id`, poIDs,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	costs := map[uint64][]PoNonGeneralCost{}
	for _, row := range rows {
		// (float) ($c->signed_amount ?? $c->amount)
		if row.SignedAmount != nil {
			row.Amount = *row.SignedAmount
		} else {
			row.Amount = floatOrZero(row.RawAmount)
		}
		row.IsPpn = row.PpnFlag != nil && *row.PpnFlag != 0
		costs[row.PoID] = append(costs[row.PoID], row)
	}
	return costs, nil
}

// addTotals works out the totals like PoItemFormService::totals: items, other costs (plus PPN 11% when marked PPN),
// discounts (categories that lower the total), then the PPN of the PO on items + other costs - discounts.
func (po *PoNonGeneralForApproval) addTotals() {
	for _, item := range po.Items {
		po.ItemsTotal += item.Qty * item.Price
	}
	for _, cost := range po.Costs {
		base := floatOrZero(cost.RawAmount)
		if base < 0 {
			base = -base
		}
		value := base
		if cost.IsPpn {
			value += base * poNonGeneralPpnPercent / 100
		}
		if cost.Amount < 0 {
			po.DiscountTotal += value
		} else {
			po.OtherCostTotal += value
		}
	}
	base := po.ItemsTotal + po.OtherCostTotal - po.DiscountTotal
	if base < 0 {
		base = 0
	}
	po.PpnTotal = base * po.PpnRate / 100
	po.Total = base + po.PpnTotal
}

// poNonGeneralHistory reads the history of the POs from process_logs, the oldest first (PoItemFormService::history,
// reversed). Empty when process_logs has no po_header_id yet, like NDS.
func poNonGeneralHistory(ndsDB *gorm.DB, poIDs []uint64) (map[uint64][]PoNonGeneralEvent, error) {
	history := map[uint64][]PoNonGeneralEvent{}
	if !ndsDB.Migrator().HasColumn("process_logs", "po_header_id") {
		return history, nil
	}
	var rows []PoNonGeneralEvent
	if err := ndsDB.Raw(`
		SELECT l.po_header_id, COALESCE(l.action, '') AS action, COALESCE(l.revision_no, 0) AS revision,
			l.from_status AS `+"`from`"+`, l.to_status AS `+"`to`"+`, l.note, l.action_by,
			DATE_FORMAT(l.action_at, '%Y-%m-%d %H:%i:%s') AS at
		FROM process_logs l
		WHERE l.po_header_id IN ? AND l.doc_type = 'po_item'
		ORDER BY l.id`, poIDs,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		history[row.PoID] = append(history[row.PoID], row)
	}
	return history, nil
}

// timeline is the PO history like PoItemFormService::timeline: the process_logs lines with the names of who did
// them, a "created" line from the PO itself when an old PO has none, and "sent" when the PO was sent to the supplier.
func (po *PoNonGeneralForApproval) timeline(events []PoNonGeneralEvent, approverNames map[uint64]string) []PoNonGeneralEvent {
	timeline := make([]PoNonGeneralEvent, 0, len(events)+2)
	hasCreated := false
	for _, event := range events {
		if event.ActionBy != nil {
			if name, found := approverNames[*event.ActionBy]; found {
				event.User = &name
			}
		}
		hasCreated = hasCreated || event.Action == "created"
		timeline = append(timeline, event)
	}
	// Like NDS, the "created" line shows created_by as it is stored (the username of the PO maker).
	if !hasCreated {
		timeline = append([]PoNonGeneralEvent{{Action: "created", User: po.SubmittedByUsername, At: po.CreatedAt}},
			timeline...)
	}
	if po.SentAt != nil && *po.SentAt != "" {
		timeline = append(timeline, PoNonGeneralEvent{Action: "sent", Revision: po.Revision, User: po.SentBy, At: po.SentAt})
		sort.SliceStable(timeline, func(a, b int) bool {
			return poNonGeneralText(timeline[a].At) < poNonGeneralText(timeline[b].At)
		})
	}
	return timeline
}

func poNonGeneralText(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

// poNonGeneralUnlockRequests reads the waiting Request Unlock of the POs (the newest per PO); empty when the
// feature is not ready in NDS.
func poNonGeneralUnlockRequests(ndsDB *gorm.DB, poIDs []uint64) (map[uint64]*PoNonGeneralUnlockRequest, error) {
	requests := map[uint64]*PoNonGeneralUnlockRequest{}
	if !poNonGeneralUnlockReady(ndsDB) {
		return requests, nil
	}
	var rows []PoNonGeneralUnlockRequest
	if err := ndsDB.Raw(`
		SELECT u.po_header_id, COALESCE(u.reason, '') AS reason, u.requested_by,
			DATE_FORMAT(u.requested_at, '%Y-%m-%d %H:%i:%s') AS requested_at
		FROM unlock_po u
		JOIN (SELECT po_header_id, MAX(id) AS id FROM unlock_po WHERE status = 'W' GROUP BY po_header_id) w ON w.id = u.id
		WHERE u.po_header_id IN ?`, poIDs,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for index := range rows {
		requests[rows[index].PoID] = &rows[index]
	}
	return requests, nil
}

// poNonGeneralStatusName is the status as the pages show it.
func poNonGeneralStatusName(status string) string {
	switch status {
	case poNonGeneralAwaitingManager:
		return "Awaiting Manager"
	case poNonGeneralAwaitingDirector:
		return "Awaiting Director"
	case poNonGeneralReturn:
		return "Return to Staff"
	case poNonGeneralCancel:
		return "Cancelled"
	case poNonGeneralApproved:
		return "Approved"
	}
	return status
}

// PoNonGeneralDecision is one Approve, Cancel or Unlock at a stage by the signed-in user.
type PoNonGeneralDecision struct {
	ID       uint64
	Stage    PoNonGeneralStage
	Action   string // PoNonGeneralApprove, PoNonGeneralCancel or PoNonGeneralUnlock
	UserID   uint64
	Username string
	// Time of the decision, "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta like NDS (now()).
	At string
}

// PoNonGeneralDecisionResult is the outcome of one decision.
type PoNonGeneralDecisionResult struct {
	Number string
	// The new status of the PO.
	Status  string
	Message string
	// true when Signalbit was changed too (sent, cancelled or set back to Waiting).
	SignalbitChanged bool
}

// poNonGeneralAllowed is the status a PO must have for the action at the stage (PoApprovalService::decidable, the
// actions NDS shows): Approve and Cancel the POs waiting for the stage, Unlock (Manager) an Approved PO.
func poNonGeneralAllowed(ndsDB *gorm.DB, stage PoNonGeneralStage, action string) (string, bool) {
	switch action {
	case PoNonGeneralApprove, PoNonGeneralCancel:
		return stage.Status, true
	case PoNonGeneralUnlock:
		return poNonGeneralApproved, stage == PoNonGeneralManagerStage && poNonGeneralUnlockReady(ndsDB)
	}
	return "", false
}

// DecidePoNonGeneral approves, cancels or unlocks one PO at a stage, like PoApprovalService::decideOne: the PO is
// read again and locked and must still have the status for the action; its status changes, a line is added to
// process_logs and, last, Signalbit follows (sent when approved by the Director, set back to Waiting when unlocked,
// its rows cancelled when cancelled). When Signalbit fails, nothing changes in NDS. An ActionError is shown to the
// user as is.
func DecidePoNonGeneral(
	ndsDB, usersDB, signalBitDB *gorm.DB, decision PoNonGeneralDecision,
) (PoNonGeneralDecisionResult, error) {
	result := PoNonGeneralDecisionResult{}
	allowed, ok := poNonGeneralAllowed(ndsDB, decision.Stage, decision.Action)
	if !ok {
		return result, ActionError{Message: "This page cannot do that action."}
	}

	err := ndsDB.Transaction(func(tx *gorm.DB) error {
		var po struct {
			ID         uint64
			PoNo       string
			RevisionNo *string
			Status     string
		}
		found := tx.Raw(`
			SELECT h.id, COALESCE(h.po_no, '') AS po_no, h.revision_no, `+poNonGeneralStatusSQL+` AS status
			FROM po_header h WHERE h.id = ? FOR UPDATE`, decision.ID,
		).Scan(&po)
		if found.Error != nil {
			return found.Error
		}
		if found.RowsAffected == 0 {
			return ActionError{Message: "PO not found."}
		}
		result.Number = po.PoNo
		if po.Status != allowed {
			waitsFor := "it no longer waits for the " + decision.Stage.Name
			if decision.Action == PoNonGeneralUnlock {
				waitsFor = "it cannot be unlocked"
			}
			return ActionError{Message: "PO " + po.PoNo + " is now " + poNonGeneralStatusName(po.Status) + ", " +
				waitsFor + ". Reload the page."}
		}

		// A PO whose goods the warehouse started receiving (Penerimaan Non General NDS / BPB Signalbit) cannot be
		// cancelled.
		if decision.Action == PoNonGeneralCancel {
			received, err := poNonGeneralHasReceipts(tx, signalBitDB, po.ID)
			if err != nil {
				return err
			}
			if received {
				return ActionError{Message: "PO " + po.PoNo + " was NOT cancelled because the warehouse already " +
					"started receiving its goods (BPB). If the PO really must be cancelled, ask the warehouse to " +
					"cancel the BPB first. Nothing was changed."}
			}
		}

		note := ""
		if decision.Action == PoNonGeneralUnlock {
			var request []struct {
				ID     uint64
				Reason *string
			}
			if err := tx.Raw(`
				SELECT id, reason FROM unlock_po WHERE po_header_id = ? AND status = 'W' ORDER BY id DESC LIMIT 1
				FOR UPDATE`, po.ID,
			).Scan(&request).Error; err != nil {
				return err
			}
			if len(request) == 0 {
				return ActionError{Message: "PO " + po.PoNo + " has no Request Unlock waiting any more. Reload the page."}
			}
			receipts, err := poNonGeneralReceiptNumbers(tx, signalBitDB, po.ID, po.PoNo)
			if err != nil {
				return err
			}
			if len(receipts) > 0 {
				return ActionError{Message: poNonGeneralReceivedMessage(po.PoNo, receipts)}
			}
			// NDS sends no note, so the reason of the request becomes the note.
			note = "Alasan unlock: " + poNonGeneralText(request[0].Reason)
			if err := tx.Exec(`
				UPDATE unlock_po SET status = 'A', decided_by = ?, decided_at = ?, decide_note = ?, updated_at = ?
				WHERE po_header_id = ? AND status = 'W'`,
				decision.Username, decision.At, phpSubstr(note, 255), decision.At, po.ID,
			).Error; err != nil {
				return err
			}
		}

		revision := phpInt(po.RevisionNo)
		var update string
		var args []any
		switch {
		case decision.Action == PoNonGeneralApprove && po.Status == poNonGeneralAwaitingManager:
			result.Status, result.Message = poNonGeneralAwaitingDirector, "Approved, now waiting for the Director"
			update, args = `manager_approved_by = ?, manager_approved_at = ?`, []any{decision.UserID, decision.At}
		case decision.Action == PoNonGeneralApprove:
			result.Status, result.Message = poNonGeneralApproved, "Approved"
			update = `approved_by = ?, approved_at = ?, status = ?`
			args = []any{decision.UserID, decision.At, poNonGeneralApproved}
		case decision.Action == PoNonGeneralUnlock:
			// Back to the staff to be revised: the approvals are removed and the revision number goes up.
			revision++
			result.Status, result.Message = poNonGeneralReturn, "Unlocked, back to the PO maker to be revised"
			update = `status = ?, manager_approved_by = NULL, manager_approved_at = NULL, approved_by = NULL,
				approved_at = NULL, revision_no = ?`
			args = []any{poNonGeneralReturn, revision}
		default:
			result.Status, result.Message = poNonGeneralCancel, "Cancelled"
			update, args = `status = ?`, []any{poNonGeneralCancel}
		}
		args = append(args, decision.At, po.ID)
		if err := tx.Exec(`UPDATE po_header SET `+update+`, updated_at = ? WHERE id = ?`, args...).Error; err != nil {
			return err
		}
		if err := logPoNonGeneral(tx, po.ID, poNonGeneralLogActions[decision.Action], po.Status, result.Status,
			revision, note, decision.UserID, decision.At); err != nil {
			return err
		}

		// Signalbit last, so no NDS step can fail after Signalbit changed. A failure undoes this decision.
		sync := poNonGeneralSync{nds: tx, users: usersDB, signalBit: signalBitDB, poID: po.ID, username: decision.Username, now: decision.At}
		var err error
		switch {
		case result.Status == poNonGeneralApproved:
			result.SignalbitChanged, err = sync.send()
			if result.SignalbitChanged {
				result.Message = "Approved and sent to Signalbit"
			}
		case decision.Action == PoNonGeneralUnlock:
			result.SignalbitChanged, err = sync.recall()
			if result.SignalbitChanged {
				result.Message += " (back to Waiting in Signalbit)"
			}
		case decision.Action == PoNonGeneralCancel:
			result.SignalbitChanged, err = sync.cancel()
			if result.SignalbitChanged {
				result.Message = "Cancelled, also in Signalbit"
			}
		}
		return err
	})
	return result, err
}

// logPoNonGeneral adds one line to the PO history in process_logs (PoApprovalService::log, doc_type po_item).
func logPoNonGeneral(
	tx *gorm.DB, poID uint64, action, from, to string, revision int64, note string, userID uint64, at string,
) error {
	if !tx.Migrator().HasColumn("process_logs", "po_header_id") {
		return ActionError{Message: "Not processed because the PO history log is not ready in NDS. Nothing was " +
			"changed, please contact IT."}
	}
	var noteValue any
	if note != "" {
		noteValue = note
	}
	return tx.Exec(`
		INSERT INTO process_logs (po_header_id, doc_type, revision_no, action, from_status, to_status, note, action_by,
			action_at, created_at, updated_at)
		VALUES (?, 'po_item', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		poID, revision, action, from, to, noteValue, userID, at, at, at,
	).Error
}

// poNonGeneralHasReceipts tells whether the warehouse received goods of the PO (PoItemFormService::receivedQty not
// empty): in Penerimaan Non General NDS (Draft or Posted) or in a BPB of Signalbit with this PO number.
func poNonGeneralHasReceipts(ndsTx, signalBitDB *gorm.DB, poID uint64) (bool, error) {
	migrator := ndsTx.Migrator()
	if migrator.HasTable("bpb_non_general_items") && migrator.HasTable("bpb_non_general") {
		var received []uint64
		if err := ndsTx.Raw(`
			SELECT bi.po_item_id
			FROM bpb_non_general_items bi
			JOIN bpb_non_general b ON b.id = bi.bpb_non_general_id AND b.status IN ('Draft', 'Posted')
			JOIN po_items pi ON pi.id = bi.po_item_id AND pi.purchase_order_id = ?
			WHERE bi.cancel = 'N'
			GROUP BY bi.po_item_id
			HAVING SUM(bi.qty - bi.qty_reject) > 0
			LIMIT 1`, poID,
		).Scan(&received).Error; err != nil {
			return false, err
		}
		if len(received) > 0 {
			return true, nil
		}
	}

	sync := poNonGeneralSync{nds: ndsTx, signalBit: signalBitDB, poID: poID}
	header, err := sync.header()
	if err != nil || header == nil {
		return false, err
	}
	signalBitPoID, err := sync.locate(signalBitDB, *header, false)
	if err != nil || signalBitPoID == 0 {
		return false, err
	}
	received, err := poNonGeneralReceivedBySignalbitItem(signalBitDB, signalBitPoID, header.PoNo)
	return len(received) > 0, err
}

// poNonGeneralReceiptNumbers returns the BPB numbers of the goods received for the PO (PoUnlockService::receipts),
// "-" when the goods were received but no BPB number is found; empty when nothing was received.
func poNonGeneralReceiptNumbers(ndsTx, signalBitDB *gorm.DB, poID uint64, poNo string) ([]string, error) {
	received, err := poNonGeneralHasReceipts(ndsTx, signalBitDB, poID)
	if err != nil || !received {
		return nil, err
	}
	var numbers []string
	if err := signalBitDB.Raw(`
		SELECT DISTINCT COALESCE(NULLIF(b.bpbno_int, ''), b.bpbno) AS no
		FROM bpb b
		WHERE b.pono = ? AND (b.cancel IS NULL OR b.cancel != 'Y') AND (b.is_cancel IS NULL OR b.is_cancel != 'Y')
		ORDER BY 1`, poNo,
	).Scan(&numbers).Error; err != nil {
		return nil, err
	}
	if len(numbers) == 0 {
		return []string{"-"}, nil
	}
	return numbers, nil
}

// poNonGeneralReceivedMessage is the message for a PO that cannot be unlocked because goods were received
// (PoUnlockService::receivedMessage).
func poNonGeneralReceivedMessage(poNo string, receipts []string) string {
	list := []string{}
	for _, number := range receipts {
		if number != "-" {
			list = append(list, number)
		}
	}
	text := "PO " + poNo + " already has goods received by the warehouse"
	if len(list) > 0 {
		shown := list
		if len(shown) > 5 {
			shown = shown[:5]
		}
		text += " (" + strings.Join(shown, ", ")
		if len(list) > 5 {
			text += ", ..."
		}
		text += ")"
	}
	return text + ", so it cannot be unlocked. Fix the qty or price through a BAP."
}

// PoNonGeneralWaitingSince returns since when each decision waits for this stage, the oldest first, for the overview
// counts: the POs waiting for the stage and, at the Manager, the waiting Request Unlock of Approved POs.
func PoNonGeneralWaitingSince(ndsDB *gorm.DB, stage PoNonGeneralStage) ([]string, error) {
	since := []string{}
	if !poNonGeneralTablesExist(ndsDB) {
		return since, nil
	}
	waitsFrom := "COALESCE(h.updated_at, h.created_at, h.po_date)"
	if stage == PoNonGeneralDirectorStage {
		waitsFrom = "COALESCE(h.manager_approved_at, h.updated_at, h.created_at, h.po_date)"
	}
	query := `SELECT COALESCE(DATE_FORMAT(` + waitsFrom + `, '%Y-%m-%d %H:%i:%s'), '') AS since
		FROM po_header h WHERE ` + poNonGeneralStatusSQL + ` = ?`
	args := []any{stage.Status}
	if stage == PoNonGeneralManagerStage && poNonGeneralUnlockReady(ndsDB) {
		query += ` UNION ALL
			SELECT COALESCE(DATE_FORMAT(MAX(ul.requested_at), '%Y-%m-%d %H:%i:%s'), '') AS since
			FROM po_header h JOIN unlock_po ul ON ul.po_header_id = h.id AND ul.status = 'W'
			WHERE ` + poNonGeneralStatusSQL + ` = 'approved'
			GROUP BY h.id`
	}
	if err := ndsDB.Raw(`SELECT since FROM (`+query+`) w ORDER BY since`, args...).Scan(&since).Error; err != nil {
		return nil, err
	}
	return since, nil
}

// phpSubstr is mb_substr($text, 0, $max) (without trim).
func phpSubstr(text string, max int) string {
	runes := []rune(text)
	if len(runes) > max {
		runes = runes[:max]
	}
	return string(runes)
}
