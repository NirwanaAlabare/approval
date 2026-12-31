package models

import (
	"context"
	"log"
	"math"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// PO General approval = the NDS pages Purchase Order > Approval PO General - Manager and - Director, ported from
// nds/app/Http/Controllers/Purchasing/PoGeneralController.php (halamanApproval, ubahStatus, daftarPo) and
// nds/app/Services/Purchasing/PoGeneralSbSync.php (kirim, simpanIdSb, termin, reqnon).
//
// Tables (database nds, the Marketing connection):
//
//   - po_general: the PO header (one supplier), status Draft -> Awaiting Manager -> Awaiting Director -> Approved,
//     or Returned / Cancel. manager_approved_by / approved_by = users.id (laravel_nds) of the Manager / Director.
//   - po_general_items: the PO rows, each one row of a General Request (general_request_item_id).
//   - po_general_other_cost: other costs; master_cost_category.sign_multiplier tells whether one lowers the total.
//   - po_payment_term: the payment terms of the PO (copied to Signalbit when the PO is approved).
//
// Every user with the stage's menu sees every PO that waits for that stage (no per-user approver like the General
// Request), plus the POs they approved at that stage. Approve and Return are checked again on the locked PO row.
// When the Director approves and the NDS switch General Tools > Sinkron Signalbit > PO General is ON, the PO is
// written to Signalbit in the same way NDS does it; if that fails, the approval is undone.

// Statuses exactly as NDS writes them (PoGeneralController constants).
const (
	poGeneralDraft            = "Draft"
	poGeneralAwaitingManager  = "Awaiting Manager"
	poGeneralAwaitingDirector = "Awaiting Director"
	poGeneralReturned         = "Returned"
	poGeneralCancel           = "Cancel"
	poGeneralApproved         = "Approved"
)

// poGeneralHistoryLimit is the number of POs in My Approval History (NDS RIWAYAT_APPROVAL), the newest first.
const poGeneralHistoryLimit = 100

// PoGeneralStage is one of the two approval pages: Manager or Director.
type PoGeneralStage struct {
	// approval_menus.code that opens the page; also the approval type in the approval history.
	MenuCode string
	// Manager or Director.
	Name string
	// Status of the POs that wait for this stage.
	Status string
	// Column of po_general with the users.id of who approved at this stage (My Approval History).
	approvedByColumn string
}

var (
	PoGeneralManagerStage = PoGeneralStage{
		MenuCode: "po-general-approval-manager", Name: "Manager",
		Status: poGeneralAwaitingManager, approvedByColumn: "manager_approved_by",
	}
	PoGeneralDirectorStage = PoGeneralStage{
		MenuCode: "po-general-approval-director", Name: "Director",
		Status: poGeneralAwaitingDirector, approvedByColumn: "approved_by",
	}
	PoGeneralStages = []PoGeneralStage{PoGeneralManagerStage, PoGeneralDirectorStage}
)

// PoGeneralStageApproval is who approved a PO at a stage and when ("YYYY-MM-DD HH:MM:SS", Asia/Jakarta).
type PoGeneralStageApproval struct {
	Name string  `json:"name"`
	At   *string `json:"at"`
}

// PoGeneralItem is one row of a PO.
type PoGeneralItem struct {
	ID            uint64  `json:"id"`
	Name          string  `json:"name"`
	Code          *string `json:"code"`
	Type          *string `json:"type"` // the item's subgroup
	RequestNumber *string `json:"request_number"`
	Department    *string `json:"department"`
	Qty           float64 `json:"qty"`
	Unit          *string `json:"unit"`
	Price         float64 `json:"price"`

	PoID uint64 `json:"-" gorm:"column:po_general_id"`
}

// PoGeneralForApproval is one PO on an approval page.
type PoGeneralForApproval struct {
	ID     uint64  `json:"id"`
	Number string  `json:"number"`
	Date   *string `json:"date"` // PO date, YYYY-MM-DD
	// Supplier name from Signalbit, "-" when not found.
	Supplier string `json:"supplier" gorm:"-"`
	// Departments of the General Requests of its rows, in row order.
	Departments  []string `json:"departments" gorm:"-"`
	ExpectedDate *string  `json:"expected_date"` // YYYY-MM-DD
	Status       string   `json:"status"`
	Currency     string   `json:"currency"`
	// PPN rate of the items in percent (0 = no PPN).
	PpnRate float64 `json:"ppn_rate" gorm:"column:ppn"`
	// Total = items + other costs (signed) + PPN of the items and of the other costs with PPN.
	ItemsTotal     float64 `json:"items_total" gorm:"-"`
	OtherCostTotal float64 `json:"other_cost_total" gorm:"-"`
	PpnTotal       float64 `json:"ppn_total" gorm:"-"`
	Total          float64 `json:"total" gorm:"-"`
	// Who made the PO: the name, or the username when not found.
	SubmittedBy         string  `json:"submitted_by" gorm:"-"`
	SubmittedByUsername *string `json:"submitted_by_username" gorm:"column:created_by"`
	Notes               *string `json:"notes"`
	// How many times it was submitted again after Returned.
	Revision         int                     `json:"revision" gorm:"-"`
	SavedInSignalbit bool                    `json:"saved_in_signalbit" gorm:"-"`
	Manager          *PoGeneralStageApproval `json:"manager" gorm:"-"`
	Director         *PoGeneralStageApproval `json:"director" gorm:"-"`
	// Last change: for a PO that waits, since when it waits at this stage (NDS sets it on submit and approve).
	UpdatedAt *string         `json:"updated_at"`
	Items     []PoGeneralItem `json:"items" gorm:"-"`

	SupplierID        *uint64 `json:"-"`
	RevisionNo        *string `json:"-"`
	ManagerApprovedBy *uint64 `json:"-"`
	ManagerApprovedAt *string `json:"-"`
	ApprovedBy        *uint64 `json:"-"`
	ApprovedAt        *string `json:"-"`
	SbPoID            *int64  `json:"-"`
}

// PoGeneralApprovalPage is what an approval page shows: the POs waiting for the stage, and the POs the signed-in
// user approved at this stage (the newest HistoryLimit).
type PoGeneralApprovalPage struct {
	Waiting      []PoGeneralForApproval `json:"waiting"`
	History      []PoGeneralForApproval `json:"history"`
	HistoryLimit int                    `json:"history_limit"`
}

// poGeneralTablesExist tells whether the PO General tables are in the nds database (NDS adaTabelPo). Without them
// the pages are empty, like in NDS.
func poGeneralTablesExist(ndsDB *gorm.DB) bool {
	migrator := ndsDB.Migrator()
	return migrator.HasTable("po_general") && migrator.HasTable("po_general_items") &&
		migrator.HasTable("po_general_other_cost")
}

// ListPoGeneralForApproval returns the approval page of a stage for the signed-in user (halamanApproval).
func ListPoGeneralForApproval(
	ndsDB, usersDB, signalBitDB *gorm.DB, stage PoGeneralStage, userID uint64,
) (PoGeneralApprovalPage, error) {
	page := PoGeneralApprovalPage{
		Waiting: []PoGeneralForApproval{}, History: []PoGeneralForApproval{}, HistoryLimit: poGeneralHistoryLimit,
	}
	if !poGeneralTablesExist(ndsDB) {
		return page, nil
	}

	var err error
	page.Waiting, err = readPoGenerals(ndsDB, usersDB, signalBitDB, "p.status = ?", []any{stage.Status}, 0)
	if err != nil {
		return page, err
	}
	page.History, err = readPoGenerals(ndsDB, usersDB, signalBitDB,
		"p."+stage.approvedByColumn+" = ?", []any{userID}, poGeneralHistoryLimit)
	return page, err
}

// poGeneralLowersTotal is the SQL test "this cost category lowers the total" on master_cost_category.sign_multiplier
// (sqlMin): text (Min / Plus) as well as numbers (-1 / 1).
func poGeneralLowersTotal(column string) string {
	return "(LOWER(TRIM(" + column + ")) IN ('min', 'minus', '-') OR TRIM(" + column + ") LIKE '-%')"
}

// readPoGenerals reads the POs that match the condition, the newest PO date first, at most limit (0 = all), with
// their rows, totals, supplier and the names of the people (daftarPo).
func readPoGenerals(
	ndsDB, usersDB, signalBitDB *gorm.DB, condition string, args []any, limit int,
) ([]PoGeneralForApproval, error) {
	pos := []PoGeneralForApproval{}
	query := `
		SELECT p.id, COALESCE(p.po_no, '') AS number, DATE_FORMAT(p.po_date, '%Y-%m-%d') AS date, p.supplier_id,
			DATE_FORMAT(p.expected_date, '%Y-%m-%d') AS expected_date,
			COALESCE(NULLIF(p.status, ''), '` + poGeneralDraft + `') AS status,
			COALESCE(NULLIF(c.currency_code, ''), 'IDR') AS currency, p.ppn, p.created_by, p.notes, p.revision_no,
			p.manager_approved_by, DATE_FORMAT(p.manager_approved_at, '%Y-%m-%d %H:%i:%s') AS manager_approved_at,
			p.approved_by, DATE_FORMAT(p.approved_at, '%Y-%m-%d %H:%i:%s') AS approved_at, p.sb_po_id,
			DATE_FORMAT(COALESCE(p.updated_at, p.created_at), '%Y-%m-%d %H:%i:%s') AS updated_at
		FROM po_general p
		LEFT JOIN master_currencies c ON c.id = p.currency_id
		WHERE ` + condition + `
		ORDER BY p.po_date DESC, p.id DESC`
	if limit > 0 {
		query += " LIMIT " + strconv.Itoa(limit)
	}
	if err := ndsDB.Raw(query, args...).Scan(&pos).Error; err != nil || len(pos) == 0 {
		return pos, err
	}

	poIDs := make([]uint64, 0, len(pos))
	supplierIDs := map[uint64]bool{}
	userIDs := map[uint64]bool{}
	usernames := map[string]bool{}
	for _, po := range pos {
		poIDs = append(poIDs, po.ID)
		if po.SupplierID != nil {
			supplierIDs[*po.SupplierID] = true
		}
		for _, id := range []*uint64{po.ManagerApprovedBy, po.ApprovedBy} {
			if id != nil && *id != 0 {
				userIDs[*id] = true
			}
		}
		if po.SubmittedByUsername != nil && *po.SubmittedByUsername != "" {
			usernames[*po.SubmittedByUsername] = true
		}
	}

	items := []PoGeneralItem{}
	if err := ndsDB.Raw(`
		SELECT pi.id, pi.po_general_id, COALESCE(pi.qty, 0) AS qty, COALESCE(pi.price, 0) AS price,
			COALESCE(i.general_name, '(item not found)') AS name, i.general_code AS code,
			s.general_subgroup_name AS type, u.unit_code AS unit, g.request_no AS request_number,
			COALESCE(NULLIF(d.department_code, ''), d.department_name) AS department
		FROM po_general_items pi
		LEFT JOIN master_item_generals i ON i.id_item = pi.id_item
		LEFT JOIN master_general_subgroups s ON s.id = i.general_subgroup_id
		LEFT JOIN master_units u ON u.id = pi.unit_id
		LEFT JOIN general_request_items r ON r.id = pi.general_request_item_id
		LEFT JOIN general_requests g ON g.id = r.general_request_id
		LEFT JOIN master_departments d ON d.id = g.department_id
		WHERE COALESCE(pi.cancel, '') <> 'Y' AND pi.po_general_id IN ?
		ORDER BY pi.id`, poIDs,
	).Scan(&items).Error; err != nil {
		return nil, err
	}

	var costs []struct {
		PoGeneralID uint64
		Total       float64
		PpnCost     float64
	}
	if err := ndsDB.Raw(`
		SELECT o.po_general_id,
			COALESCE(SUM(o.amount * CASE WHEN `+poGeneralLowersTotal("m.sign_multiplier")+` THEN -1 ELSE 1 END), 0) AS total,
			COALESCE(SUM(CASE WHEN o.ppn > 0
				THEN o.amount * (CASE WHEN `+poGeneralLowersTotal("m.sign_multiplier")+` THEN -1 ELSE 1 END) * o.ppn / 100
				ELSE 0 END), 0) AS ppn_cost
		FROM po_general_other_cost o
		LEFT JOIN master_cost_category m ON m.id = o.cost_category_id
		WHERE o.po_general_id IN ?
		GROUP BY o.po_general_id`, poIDs,
	).Scan(&costs).Error; err != nil {
		return nil, err
	}

	suppliers, err := signalBitSupplierNames(signalBitDB, supplierIDs)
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

	itemsOfPo := map[uint64][]PoGeneralItem{}
	for _, item := range items {
		itemsOfPo[item.PoID] = append(itemsOfPo[item.PoID], item)
	}
	costOfPo := map[uint64]struct{ total, ppn float64 }{}
	for _, cost := range costs {
		costOfPo[cost.PoGeneralID] = struct{ total, ppn float64 }{cost.Total, cost.PpnCost}
	}

	for index := range pos {
		po := &pos[index]
		po.Items = itemsOfPo[po.ID]
		if po.Items == nil {
			po.Items = []PoGeneralItem{}
		}

		po.Departments = []string{}
		seen := map[string]bool{}
		for _, item := range po.Items {
			po.ItemsTotal += item.Qty * item.Price
			if item.Department != nil && !phpEmpty(*item.Department) && !seen[*item.Department] {
				seen[*item.Department] = true
				po.Departments = append(po.Departments, *item.Department)
			}
		}
		cost := costOfPo[po.ID]
		po.OtherCostTotal = cost.total
		po.PpnTotal = po.ItemsTotal*po.PpnRate/100 + cost.ppn
		po.Total = po.ItemsTotal + po.OtherCostTotal + po.PpnTotal

		po.Supplier = "-"
		if po.SupplierID != nil {
			if name, found := suppliers[*po.SupplierID]; found {
				po.Supplier = name
			}
		}
		po.SubmittedBy = ""
		if po.SubmittedByUsername != nil {
			po.SubmittedBy = nameOrUsername(makerNames, *po.SubmittedByUsername)
		}
		po.Revision = int(phpInt(po.RevisionNo))
		po.SavedInSignalbit = po.SbPoID != nil && *po.SbPoID != 0
		po.Manager = poGeneralStageApproval(po.ManagerApprovedBy, po.ManagerApprovedAt, approverNames)
		po.Director = poGeneralStageApproval(po.ApprovedBy, po.ApprovedAt, approverNames)
	}
	return pos, nil
}

func poGeneralStageApproval(userID *uint64, at *string, names map[uint64]string) *PoGeneralStageApproval {
	if userID == nil || *userID == 0 {
		return nil
	}
	name, found := names[*userID]
	if !found {
		name = "#" + strconv.FormatUint(*userID, 10)
	}
	return &PoGeneralStageApproval{Name: name, At: at}
}

// signalBitSupplierNames reads the names of these suppliers (Signalbit mastersupplier).
func signalBitSupplierNames(signalBitDB *gorm.DB, ids map[uint64]bool) (map[uint64]string, error) {
	names := map[uint64]string{}
	if len(ids) == 0 {
		return names, nil
	}
	list := make([]uint64, 0, len(ids))
	for id := range ids {
		list = append(list, id)
	}
	var rows []struct {
		IDSupplier uint64 `gorm:"column:id_supplier"`
		Supplier   *string
	}
	if err := signalBitDB.Raw(`
		SELECT Id_Supplier AS id_supplier, Supplier AS supplier FROM mastersupplier WHERE Id_Supplier IN ?`, list).
		Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Supplier != nil {
			names[row.IDSupplier] = *row.Supplier
		}
	}
	return names, nil
}

// userNamesByID reads the names of the users (laravel_nds) with these ids.
func userNamesByID(usersDB *gorm.DB, ids map[uint64]bool) (map[uint64]string, error) {
	names := map[uint64]string{}
	if len(ids) == 0 {
		return names, nil
	}
	list := make([]uint64, 0, len(ids))
	for id := range ids {
		list = append(list, id)
	}
	var rows []struct {
		ID   uint64
		Name *string
	}
	if err := usersDB.Raw(`SELECT id, name FROM users WHERE id IN ?`, list).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Name != nil {
			names[row.ID] = *row.Name
		}
	}
	return names, nil
}

// poGeneralStatusName is the status for messages ("Cancel" reads as "Cancelled").
func poGeneralStatusName(status string) string {
	if status == poGeneralCancel {
		return "Cancelled"
	}
	return status
}

// PoGeneralDecision is one Approve or Return at a stage by the signed-in user.
type PoGeneralDecision struct {
	ID     uint64
	Stage  PoGeneralStage
	UserID uint64
	// Time of the decision, "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta like NDS (now()).
	At      string
	Approve bool
}

// PoGeneralDecisionResult is the outcome of one decision.
type PoGeneralDecisionResult struct {
	Number string
	// The new status of the PO.
	Status  string
	Message string
	// true when the Director approval also wrote the PO to Signalbit.
	SavedInSignalbit bool
}

// DecidePoGeneral approves or returns one PO at a stage, like ubahStatus in NDS. The PO is read again and locked,
// and must still wait for this stage. Approve at Manager: Awaiting Director with manager_approved_by / _at. Approve
// at Director: Approved with approved_by / _at, and written to Signalbit when the sync switch is ON (a failure there
// undoes the approval). Return: Returned. An ActionError is shown to the user as is.
func DecidePoGeneral(ndsDB, usersDB, signalBitDB *gorm.DB, decision PoGeneralDecision) (PoGeneralDecisionResult, error) {
	result := PoGeneralDecisionResult{}
	err := ndsDB.Transaction(func(tx *gorm.DB) error {
		var row struct {
			ID     uint64
			PoNo   *string
			Status *string
		}
		// Read the PO again here (the page may be old) and lock it until the end, so two people clicking at the
		// same time cannot both change it.
		found := tx.Raw(`SELECT id, po_no, status FROM po_general WHERE id = ? FOR UPDATE`, decision.ID).Scan(&row)
		if found.Error != nil {
			return found.Error
		}
		if found.RowsAffected == 0 {
			return ActionError{Message: "PO not found."}
		}
		if row.PoNo != nil {
			result.Number = *row.PoNo
		}
		status := poGeneralDraft
		if row.Status != nil && *row.Status != "" {
			status = *row.Status
		}
		if status != decision.Stage.Status {
			return ActionError{Message: "PO " + result.Number + " is now " + poGeneralStatusName(status) +
				", it no longer waits for the " + decision.Stage.Name + ". Reload the page."}
		}

		var update string
		var args []any
		switch {
		case !decision.Approve:
			result.Status, result.Message = poGeneralReturned, "Returned to the PO maker"
			update, args = `status = ?`, []any{poGeneralReturned}
		case decision.Stage.Status == poGeneralAwaitingManager:
			result.Status, result.Message = poGeneralAwaitingDirector, "Approved, now waiting for the Director"
			update = `status = ?, manager_approved_by = ?, manager_approved_at = ?`
			args = []any{poGeneralAwaitingDirector, decision.UserID, decision.At}
		default:
			result.Status, result.Message = poGeneralApproved, "Approved"
			update = `status = ?, approved_by = ?, approved_at = ?`
			args = []any{poGeneralApproved, decision.UserID, decision.At}
		}
		args = append(args, decision.At, decision.ID)
		if err := tx.Exec(`UPDATE po_general SET `+update+`, updated_at = ? WHERE id = ?`, args...).Error; err != nil {
			return err
		}
		if result.Status != poGeneralApproved {
			return nil
		}

		// Approved: also written to Signalbit when General Tools > Sinkron Signalbit > PO General is ON.
		syncOn, err := poGeneralSignalbitSyncOn(tx)
		if err != nil || !syncOn {
			return err
		}
		if err := sendPoGeneralToSignalbit(tx, usersDB, signalBitDB, decision.ID, decision.At); err != nil {
			if _, ok := IsActionError(err); ok {
				return err
			}
			log.Printf("writing PO General %d to Signalbit failed: %v", decision.ID, err)
			return ActionError{Message: "PO " + result.Number +
				" could not be saved to Signalbit, so it was not approved. Please try again or contact IT."}
		}
		result.SavedInSignalbit = true
		result.Message = "Approved and saved to Signalbit"
		return nil
	})
	return result, err
}

// poGeneralSignalbitSyncOn reads the NDS switch General Tools > Sinkron Signalbit > PO General
// (nds.sinkron_signalbit, key purchasing.po-general). Never changed, or no table yet = its start value, OFF.
func poGeneralSignalbitSyncOn(ndsDB *gorm.DB) (bool, error) {
	if !ndsDB.Migrator().HasTable("sinkron_signalbit") {
		return false, nil
	}
	var isOn []string
	if err := ndsDB.Raw(`SELECT COALESCE(is_on, '') FROM sinkron_signalbit WHERE fitur = ? LIMIT 1`,
		"purchasing.po-general").Scan(&isOn).Error; err != nil {
		return false, err
	}
	return len(isOn) > 0 && strings.ToUpper(isOn[0]) == "Y", nil
}

// Fixed values of a general PO in Signalbit (PoGeneralSbSync).
const (
	signalBitPoKind        = "N"
	signalBitPoBilledTo    = 799 // mastersupplier: PT. NIRWANA ALABARE GARMENT
	signalBitPoCommercial  = "REGULAR"
	signalBitRequestKind   = "PEMBELIAN"
	poPaymentTermTableName = "po_payment_term"
)

// signalBitDayTerms maps the NDS Days Terms to masterdayterms of Signalbit.
var signalBitDayTerms = map[string]int{"BPB": 1, "Kontra Bon": 2}

// sendPoGeneralToSignalbit writes one PO that was just approved to Signalbit exactly like PoGeneralSbSync::kirim:
// its General Requests to reqnon_header (once per request number), its rows to reqnon_item, po_item_draft and
// po_item, the PO to po_header_draft and po_header (pono = the NDS PO number), the other costs to po_add_biaya and
// the payment terms to po_payment_term. The Signalbit ids are saved back in NDS. A PO whose number is already in
// Signalbit is not sent again. ndsTx is the open NDS transaction.
func sendPoGeneralToSignalbit(ndsTx, usersDB, signalBitDB *gorm.DB, poID uint64, now string) error {
	var po struct {
		PoNo           string
		PoDate         *string
		SupplierID     int64
		PaymentTermID  int64
		Rate           *float64
		ExpectedDate   *string
		Notes          *string
		Ppn            float64
		ApprovedBy     *uint64
		ApprovedAt     *string
		RevisionNo     *string
		CreatedBy      *string
		PaymentDays    *string
		PaymentDayType *string
		CurrencyCode   *string
	}
	found := ndsTx.Raw(`
		SELECT COALESCE(p.po_no, '') AS po_no, DATE_FORMAT(p.po_date, '%Y-%m-%d') AS po_date, p.supplier_id,
			p.payment_term_id, p.rate, DATE_FORMAT(p.expected_date, '%Y-%m-%d') AS expected_date, p.notes, p.ppn,
			p.approved_by, DATE_FORMAT(p.approved_at, '%Y-%m-%d %H:%i:%s') AS approved_at, p.revision_no,
			p.created_by, p.payment_days, p.payment_day_type, c.currency_code
		FROM po_general p
		LEFT JOIN master_currencies c ON c.id = p.currency_id
		WHERE p.id = ?`, poID,
	).Scan(&po)
	if found.Error != nil {
		return found.Error
	}
	if found.RowsAffected == 0 {
		return ActionError{Message: "PO not found."}
	}

	// Already sent (e.g. approved again after a failure half way): not sent twice.
	var sentID []int64
	if err := signalBitDB.Raw(`SELECT id FROM po_header WHERE pono = ? LIMIT 1`, po.PoNo).Scan(&sentID).Error; err != nil {
		return err
	}
	if len(sentID) > 0 && sentID[0] != 0 {
		return savePoGeneralSignalbitIDs(ndsTx, signalBitDB, poID, sentID[0])
	}

	var rows []struct {
		ID          uint64
		IDItem      *int64 `gorm:"column:id_item"`
		Qty         *float64
		Price       *float64
		UnitCode    *string
		GrID        uint64 `gorm:"column:gr_id"`
		RequestNo   *string
		RequestDate *string
		GrNotes     *string `gorm:"column:gr_notes"`
		GrBy        *string `gorm:"column:gr_by"`
		Approver1   *string `gorm:"column:approver_1"`
		Approver2   *string `gorm:"column:approver_2"`
		Approve1At  *string `gorm:"column:approve_1_at"`
		Approve2At  *string `gorm:"column:approve_2_at"`
	}
	if err := ndsTx.Raw(`
		SELECT pi.id, pi.id_item, pi.qty, pi.price, u.unit_code,
			g.id AS gr_id, g.request_no, DATE_FORMAT(g.request_date, '%Y-%m-%d') AS request_date,
			g.notes AS gr_notes, g.created_by AS gr_by, g.approver_1, g.approver_2,
			DATE_FORMAT(g.approve_1_at, '%Y-%m-%d %H:%i:%s') AS approve_1_at,
			DATE_FORMAT(g.approve_2_at, '%Y-%m-%d %H:%i:%s') AS approve_2_at
		FROM po_general_items pi
		JOIN general_request_items r ON r.id = pi.general_request_item_id
		JOIN general_requests g ON g.id = r.general_request_id
		LEFT JOIN master_units u ON u.id = pi.unit_id
		WHERE pi.po_general_id = ? AND COALESCE(pi.cancel, '') <> 'Y'
		ORDER BY pi.id`, poID,
	).Scan(&rows).Error; err != nil {
		return err
	}
	if len(rows) == 0 {
		return ActionError{Message: "PO " + po.PoNo + " has no items to send to Signalbit."}
	}
	for _, row := range rows {
		if row.IDItem == nil || *row.IDItem == 0 {
			return ActionError{Message: "An item of PO " + po.PoNo + " has no Signalbit Item ID yet."}
		}
	}

	var costs []struct {
		CostCategoryID *uint64
		Amount         *float64
		Ppn            *float64
		Description    *string
	}
	if err := ndsTx.Raw(`
		SELECT cost_category_id, amount, ppn, description
		FROM po_general_other_cost WHERE po_general_id = ? ORDER BY id`, poID,
	).Scan(&costs).Error; err != nil {
		return err
	}
	terms, err := poGeneralPaymentTerms(ndsTx, signalBitDB, poID, po.PoNo)
	if err != nil {
		return err
	}

	approver := ""
	if po.ApprovedBy != nil && *po.ApprovedBy != 0 {
		var found []string
		if err := usersDB.Raw(`SELECT username FROM users WHERE id = ? LIMIT 1`, *po.ApprovedBy).
			Scan(&found).Error; err != nil {
			return err
		}
		if len(found) > 0 {
			approver = found[0]
		}
	}
	ppn := int(math.Round(po.Ppn))
	maker := phpCut(po.CreatedBy, 10)
	currency := phpOr(po.CurrencyCode, "IDR")
	rate := 0.0
	if po.Rate != nil {
		rate = *po.Rate
	}
	var dayTerms any
	if po.PaymentDayType != nil {
		if id, found := signalBitDayTerms[*po.PaymentDayType]; found {
			dayTerms = id
		}
	}
	pkp := ""
	if ppn > 0 {
		pkp = "1"
	}
	// Columns that po_header_draft and po_header share.
	header := []sqlColumn{
		{"id_supplier", po.SupplierID},
		{"id_terms", po.PaymentTermID},
		{"n_kurs", rate},
		{"etd", po.ExpectedDate},
		{"eta", po.ExpectedDate},
		{"expected_date", po.ExpectedDate},
		{"notes", phpCut(po.Notes, 200)},
		{"tax", ppn},
		{"jenis", signalBitPoKind},
		{"ppn", ppn},
		{"pph", 0},
		{"app", "A"},
		{"app_by", phpCut(&approver, 20)},
		{"app_date", phpOr(po.ApprovedAt, now)},
		{"revise", phpInt(po.RevisionNo)},
		{"username", maker},
		{"discount", 0},
		{"jml_pterms", phpInt(po.PaymentDays)},
		{"id_dayterms", dayTerms},
		{"pono_int", ""},
		{"fg_pkp", pkp},
		{"po_over", "N"},
		{"po_close", "N"},
		{"fg_installment", "0"},
		{"d_start_installment", "0000-00-00"},
		{"n_installment", 0},
		{"id_billed_to", signalBitPoBilledTo},
	}

	var signalBitPoID int64
	err = signalBitDB.Transaction(func(sb *gorm.DB) error {
		// 1. General Request NDS -> reqnon_header (once per request)
		requestOf := map[uint64]int64{}
		for _, row := range rows {
			if _, done := requestOf[row.GrID]; done {
				continue
			}
			var existing []int64
			if err := sb.Raw(`SELECT id FROM reqnon_header WHERE reqno = ? LIMIT 1`, row.RequestNo).
				Scan(&existing).Error; err != nil {
				return err
			}
			if len(existing) > 0 && existing[0] != 0 {
				requestOf[row.GrID] = existing[0]
				continue
			}
			// $b->approver_2 ?: $b->approver_1
			approver2 := row.Approver1
			if row.Approver2 != nil && !phpEmpty(*row.Approver2) {
				approver2 = row.Approver2
			}
			var approved2At any = row.Approve1At
			if row.Approve2At != nil && !phpEmpty(*row.Approve2At) {
				approved2At = *row.Approve2At
			}
			id, err := insertRow(sb, "reqnon_header", []sqlColumn{
				{"reqno", phpCut(row.RequestNo, 20)},
				{"reqdate", row.RequestDate},
				{"notes", phpCut(row.GrNotes, 150)},
				{"app", "A"},
				{"app_by", phpCut(row.Approver1, 20)},
				{"app_date", row.Approve1At},
				{"app_notes", ""},
				{"dateinput", now},
				{"username", phpCut(row.GrBy, 20)},
				{"app2", "A"},
				{"app_by2", phpCut(approver2, 20)},
				{"app_date2", approved2At},
				{"app_notes2", ""},
				{"cancel_h", "N"},
				{"jenis_po", signalBitRequestKind},
			})
			if err != nil {
				return err
			}
			requestOf[row.GrID] = id
		}

		// 2. Draft PO
		draftNumber := "DRAFT_PO/" + po.PoNo
		draftID, err := insertRow(sb, "po_header_draft", append(append([]sqlColumn{}, header...),
			sqlColumn{"draftno", phpCut(&draftNumber, 50)},
			sqlColumn{"draftdate", po.PoDate},
			sqlColumn{"tipe_com", signalBitPoCommercial},
			sqlColumn{"tipe_tagihan", ""},
		))
		if err != nil {
			return err
		}

		// 3. PO
		signalBitPoID, err = insertRow(sb, "po_header", append(append([]sqlColumn{}, header...),
			sqlColumn{"pono", po.PoNo},
			sqlColumn{"podate", po.PoDate},
			sqlColumn{"id_draft", draftID},
		))
		if err != nil {
			return err
		}

		// 4. Rows: reqnon_item + po_item_draft + po_item
		for _, row := range rows {
			unit := phpOr(row.UnitCode, "PCS")
			values := []sqlColumn{
				{"qty", floatOrZero(row.Qty)},
				{"unit", phpCut(&unit, 10)},
				{"curr", currency},
				{"price", floatOrZero(row.Price)},
				{"cancel", "N"},
			}
			request := requestOf[row.GrID]
			if _, err := insertRow(sb, "reqnon_item", append(append([]sqlColumn{}, values...),
				sqlColumn{"id_reqno", request},
				sqlColumn{"id_supplier", po.SupplierID},
				sqlColumn{"id_item", *row.IDItem},
			)); err != nil {
				return err
			}
			if _, err := insertRow(sb, "po_item_draft", append(append([]sqlColumn{}, values...),
				sqlColumn{"id_po_draft", draftID},
				sqlColumn{"id_jo", request},
				sqlColumn{"id_gen", *row.IDItem},
			)); err != nil {
				return err
			}
			if _, err := insertRow(sb, "po_item", append(append([]sqlColumn{}, values...),
				sqlColumn{"id_po", signalBitPoID},
				sqlColumn{"id_jo", request},
				sqlColumn{"id_gen", *row.IDItem},
			)); err != nil {
				return err
			}
		}

		// 5. Other costs (the amount is always positive; the category tells + or -, like Signalbit)
		for _, cost := range costs {
			category := ""
			if cost.CostCategoryID != nil {
				category = strconv.FormatUint(*cost.CostCategoryID, 10)
			}
			description := phpOr(cost.Description, "-")
			if _, err := insertRow(sb, "po_add_biaya", []sqlColumn{
				{"id_po_draft", strconv.FormatInt(draftID, 10)},
				{"id_kategori", category},
				{"total", floatOrZero(cost.Amount)},
				{"ppn", floatOrZero(cost.Ppn)},
				{"keterangan", phpCut(&description, 255)},
				{"status", "Y"},
				{"created_by", maker},
				{"created_at", now},
			}); err != nil {
				return err
			}
		}

		// 6. Payment terms: copied as they are, only id_po and id_po_draft point to the Signalbit ids
		for _, term := range terms {
			if _, err := insertRow(sb, poPaymentTermTableName, append([]sqlColumn{
				{"id_po", signalBitPoID}, {"id_po_draft", draftID},
			}, term...)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return savePoGeneralSignalbitIDs(ndsTx, signalBitDB, poID, signalBitPoID)
}

// poGeneralPaymentTerms reads the active payment terms of the PO from NDS, ready to copy to Signalbit (without
// id, id_po and id_po_draft). Empty when NDS has no terms table or the PO no terms. When Signalbit has no terms
// table yet, the PO is sent without its terms and a line is logged, like NDS.
func poGeneralPaymentTerms(ndsTx, signalBitDB *gorm.DB, poID uint64, poNo string) ([][]sqlColumn, error) {
	if !ndsTx.Migrator().HasTable(poPaymentTermTableName) {
		return nil, nil
	}
	var rows []struct {
		TermNo     int64
		Component  string
		QtyBasis   string
		Percentage string
		Amount     string
		DueMethod  string
		DueDate    *string
		DueDays    *int64
		Remarks    *string
		Status     string
		CreatedBy  *string
		CreatedAt  *string
		UpdatedBy  *string
		UpdatedAt  *string
	}
	if err := ndsTx.Raw(`
		SELECT term_no, component, qty_basis, CAST(percentage AS CHAR) AS percentage, CAST(amount AS CHAR) AS amount,
			due_method, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, due_days, remarks, status, created_by,
			DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at, updated_by,
			DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
		FROM po_payment_term WHERE id_po = ? AND status = 'Y' ORDER BY term_no`, poID,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	if !signalBitDB.Migrator().HasTable(poPaymentTermTableName) {
		log.Printf("PO General %s sync: Signalbit has no po_payment_term table yet, the payment terms were not copied.",
			poNo)
		return nil, nil
	}

	terms := make([][]sqlColumn, 0, len(rows))
	for _, row := range rows {
		terms = append(terms, []sqlColumn{
			{"term_no", row.TermNo},
			{"component", row.Component},
			{"qty_basis", row.QtyBasis},
			{"percentage", row.Percentage},
			{"amount", row.Amount},
			{"due_method", row.DueMethod},
			{"due_date", row.DueDate},
			{"due_days", row.DueDays},
			{"remarks", row.Remarks},
			{"status", row.Status},
			{"created_by", row.CreatedBy},
			{"created_at", row.CreatedAt},
			{"updated_by", row.UpdatedBy},
			{"updated_at", row.UpdatedAt},
		})
	}
	return terms, nil
}

// savePoGeneralSignalbitIDs saves the Signalbit ids in NDS (simpanIdSb): po_general.sb_po_id = po_header.id,
// po_payment_term.id_po_draft = po_header_draft.id, and po_general_items.sb_po_item_id = po_item.id, pairing the
// rows in id order (both were written in that order) when they are the same item.
func savePoGeneralSignalbitIDs(ndsTx, signalBitDB *gorm.DB, poID uint64, signalBitPoID int64) error {
	if err := ndsTx.Exec(`UPDATE po_general SET sb_po_id = ? WHERE id = ?`, signalBitPoID, poID).Error; err != nil {
		return err
	}

	var draftID []int64
	if err := signalBitDB.Raw(`SELECT COALESCE(id_draft, 0) FROM po_header WHERE id = ?`, signalBitPoID).
		Scan(&draftID).Error; err != nil {
		return err
	}
	if len(draftID) > 0 && draftID[0] > 0 && ndsTx.Migrator().HasTable(poPaymentTermTableName) {
		if err := ndsTx.Exec(`UPDATE po_payment_term SET id_po_draft = ? WHERE id_po = ?`, draftID[0], poID).
			Error; err != nil {
			return err
		}
	}

	var ndsRows []struct {
		ID     uint64
		IDItem *int64 `gorm:"column:id_item"`
	}
	if err := ndsTx.Raw(`
		SELECT id, id_item FROM po_general_items
		WHERE po_general_id = ? AND COALESCE(cancel, '') <> 'Y' ORDER BY id`, poID,
	).Scan(&ndsRows).Error; err != nil {
		return err
	}
	var signalBitRows []struct {
		ID    int64
		IDGen *int64 `gorm:"column:id_gen"`
	}
	if err := signalBitDB.Raw(`SELECT id, id_gen FROM po_item WHERE id_po = ? AND cancel = 'N' ORDER BY id`,
		signalBitPoID).Scan(&signalBitRows).Error; err != nil {
		return err
	}
	for index, row := range ndsRows {
		if index >= len(signalBitRows) {
			break
		}
		pair := signalBitRows[index]
		if int64Value(pair.IDGen) != int64Value(row.IDItem) {
			continue
		}
		if err := ndsTx.Exec(`UPDATE po_general_items SET sb_po_item_id = ? WHERE id = ?`, pair.ID, row.ID).
			Error; err != nil {
			return err
		}
	}
	return nil
}

// PoGeneralWaitingSince returns, for every PO that waits for this stage, since when it waits (last change), the
// oldest first. For the overview counts.
func PoGeneralWaitingSince(ndsDB *gorm.DB, stage PoGeneralStage) ([]string, error) {
	since := []string{}
	if !poGeneralTablesExist(ndsDB) {
		return since, nil
	}
	err := ndsDB.Raw(`
		SELECT COALESCE(DATE_FORMAT(COALESCE(updated_at, created_at, po_date), '%Y-%m-%d %H:%i:%s'), '')
		FROM po_general
		WHERE status = ?
		ORDER BY COALESCE(updated_at, created_at, po_date) ASC, id ASC`, stage.Status,
	).Scan(&since).Error
	return since, err
}

// sqlColumn is one column and its value for insertRow.
type sqlColumn struct {
	name  string
	value any
}

// insertRow inserts one row with the columns in their order and returns its new id (insertGetId).
func insertRow(tx *gorm.DB, table string, columns []sqlColumn) (int64, error) {
	names := make([]string, len(columns))
	marks := make([]string, len(columns))
	values := make([]any, len(columns))
	for index, column := range columns {
		names[index] = "`" + column.name + "`"
		marks[index] = "?"
		values[index] = column.value
	}
	ctx := tx.Statement.Context
	if ctx == nil {
		ctx = context.Background()
	}
	result, err := tx.Statement.ConnPool.ExecContext(ctx,
		"INSERT INTO `"+table+"` ("+strings.Join(names, ", ")+") VALUES ("+strings.Join(marks, ", ")+")", values...)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// phpEmpty tells whether PHP sees this text as false ("" and "0"), for the ?: of NDS.
func phpEmpty(text string) bool {
	return text == "" || text == "0"
}

// phpOr is PHP $text ?: $fallback.
func phpOr(text *string, fallback string) string {
	if text == nil || phpEmpty(*text) {
		return fallback
	}
	return *text
}

// phpCut is mb_substr(trim((string) $text), 0, $max) of NDS (potong).
func phpCut(text *string, max int) string {
	if text == nil {
		return ""
	}
	runes := []rune(strings.Trim(*text, " \t\n\r\x00\x0B"))
	if len(runes) > max {
		runes = runes[:max]
	}
	return string(runes)
}

// phpInt is PHP (int) of a text: the whole number at its start, 0 when there is none.
func phpInt(text *string) int64 {
	if text == nil {
		return 0
	}
	trimmed := strings.TrimLeft(*text, " \t\n\r\x0B\f")
	end := 0
	for end < len(trimmed) && (trimmed[end] >= '0' && trimmed[end] <= '9' || end == 0 && (trimmed[end] == '-' || trimmed[end] == '+')) {
		end++
	}
	number, err := strconv.ParseInt(trimmed[:end], 10, 64)
	if err != nil {
		return 0
	}
	return number
}

func floatOrZero(value *float64) float64 {
	if value == nil {
		return 0
	}
	return *value
}

func int64Value(value *int64) int64 {
	if value == nil {
		return 0
	}
	return *value
}
