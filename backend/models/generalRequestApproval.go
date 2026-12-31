package models

import (
	"sort"
	"strings"

	"gorm.io/gorm"
)

// General Request approval = the approval page of the NDS Purchasing General Request, ported from
// nds/app/Http/Controllers/Purchasing/GeneralRequestApprovalController.php and Concerns/GeneralRequestSupport.php
// (ambilRequest, putusSatu, departemenHris, namaSubDept, sqlJoinTerima, sqlStatusTampil).
//
// Tables (database nds, the Marketing connection):
//
//   - general_requests: request_no, request_date, department_id -> master_departments.id, created_by (the
//     requester's username), status, approver_1 / approver_2 (usernames chosen by the requester), approve_1_at /
//     approve_2_at, cancel ('Y' = deleted).
//   - general_request_items: the items of a request; id_item -> master_item_generals.id_item, unit from the item.
//
// The requester picks the approvers, so each user sees only the requests where they are approver 1 or 2. Both
// approvers decide at the same time: a request with two approvers goes to Proses PO when both approved. One
// rejection makes it Ditolak. Names come from users (laravel_nds), departments and sub departments from HRIS.

// GeneralRequestApprovalMenuCode is the menu (approval_menus.code) that opens this approval. Also the approval
// type in the approval history and the key in the overview.
const GeneralRequestApprovalMenuCode = "general-request-approval"

// Statuses exactly as NDS writes them (App\Enums\GeneralRequestStatus). Sudah PO, Diterima Sebagian and Selesai
// are never saved: they are worked out from the PO General and the posted BPB General (generalRequestShownStatus).
const (
	generalRequestDraft          = "Draft"
	generalRequestWaiting        = "Menunggu Approval"
	generalRequestProcessPO      = "Proses PO"
	generalRequestRejected       = "Ditolak"
	generalRequestCancelled      = "Dibatalkan"
	generalRequestPoCreated      = "Sudah PO"
	generalRequestPartlyReceived = "Diterima Sebagian"
	generalRequestCompleted      = "Selesai"
)

// generalRequestStatusNames are the English names of the statuses, for messages to the approver.
var generalRequestStatusNames = map[string]string{
	generalRequestDraft:          "Draft",
	generalRequestWaiting:        "Waiting for approval",
	generalRequestProcessPO:      "PO in process",
	generalRequestRejected:       "Rejected",
	generalRequestCancelled:      "Cancelled",
	generalRequestPoCreated:      "PO created",
	generalRequestPartlyReceived: "Partly received",
	generalRequestCompleted:      "Completed",
}

func generalRequestStatusName(status string) string {
	if name, found := generalRequestStatusNames[status]; found {
		return name
	}
	return status
}

// Tabs of the approval page, like the NDS tabs Menunggu Saya, Disetujui, Ditolak and Dibatalkan.
const (
	GeneralRequestTabWaiting   = "waiting"
	GeneralRequestTabApproved  = "approved"
	GeneralRequestTabRejected  = "rejected"
	GeneralRequestTabCancelled = "cancelled"
)

// GeneralRequestApprover is approver 1 or 2 of a request.
type GeneralRequestApprover struct {
	Slot     int    `json:"slot"`
	Username string `json:"username"`
	Name     string `json:"name"`
	// When this approver approved (YYYY-MM-DD HH:MM:SS), null while not approved. NDS does not save who rejected.
	ApprovedAt *string `json:"approved_at"`
	IsMe       bool    `json:"is_me"`
}

// GeneralRequestItem is one item row of a request (not merged; the page merges equal items like NDS does).
type GeneralRequestItem struct {
	ID uint64 `json:"id"`
	// master_item_generals.id, null when the item no longer exists.
	ItemID          *uint64 `json:"item_id"`
	Code            *string `json:"code"`
	Name            string  `json:"name"`
	Notes           *string `json:"notes"`
	SubDepartmentID *string `json:"-"`
	SubDepartment   *string `json:"sub_department" gorm:"-"`
	Qty             int64   `json:"qty"`
	UnitID          *uint64 `json:"unit_id"`
	Unit            string  `json:"unit"`
	CurrencyID      *uint64 `json:"currency_id"`
	Currency        *string `json:"currency"`
	// null = the requester did not fill in a price.
	Price      *float64 `json:"price"`
	NeededDate *string  `json:"needed_date"` // YYYY-MM-DD

	RequestID uint64 `json:"-" gorm:"column:general_request_id"`
}

// GeneralRequestForApproval is one request on the approval page.
type GeneralRequestForApproval struct {
	ID     uint64  `json:"id"`
	Number string  `json:"number"`
	Date   *string `json:"date"` // YYYY-MM-DD
	// department_id of HRIS, and its name (with the site when NAG and NAK have a department of that name).
	DepartmentID      *string `json:"department_id" gorm:"column:hris_department_id"`
	Department        string  `json:"department" gorm:"-"`
	Requester         string  `json:"requester" gorm:"-"`
	RequesterUsername *string `json:"requester_username"`
	// Status as NDS shows it, Indonesian like in NDS (Menunggu Approval, Proses PO, Sudah PO, ...).
	Status    string  `json:"status"`
	Notes     *string `json:"notes"`
	CreatedAt *string `json:"created_at"` // YYYY-MM-DD HH:MM:SS
	// Last change: for a request that waits, since when it waits (NDS sets it when the request is submitted).
	UpdatedAt *string `json:"updated_at"`
	// The earliest needed date of its items.
	NeededDate *string `json:"needed_date" gorm:"-"`
	// One of the GeneralRequestTab constants.
	Tab string `json:"tab" gorm:"-"`
	// true when the signed-in user may still approve or reject it (waiting and not approved by them yet).
	CanDecide bool                     `json:"can_decide" gorm:"-"`
	Approvers []GeneralRequestApprover `json:"approvers" gorm:"-"`
	Items     []GeneralRequestItem     `json:"items" gorm:"-"`

	Approver1          *string `json:"-" gorm:"column:approver_1"`
	Approver2          *string `json:"-" gorm:"column:approver_2"`
	Approve1At         *string `json:"-" gorm:"column:approve_1_at"`
	Approve2At         *string `json:"-" gorm:"column:approve_2_at"`
	MasterDepartmentNm *string `json:"-" gorm:"column:master_department_name"`
}

// generalRequestReceivedJoin adds "tr": per request the quantity asked, the quantity in PO Generals that are not
// cancelled and the quantity received in posted BPB Generals, each at most the quantity asked per item
// (sqlJoinTerima).
const generalRequestReceivedJoin = `
	LEFT JOIN (
		SELECT r.general_request_id AS gid, SUM(r.qty) AS qty,
			SUM(LEAST(COALESCE(po.qty, 0), r.qty)) AS po,
			SUM(LEAST(COALESCE(t.terima, 0), r.qty)) AS terima
		FROM general_request_items r
		LEFT JOIN (
			SELECT pi.general_request_item_id AS rid, SUM(pi.qty) AS qty
			FROM po_general_items pi
			JOIN po_general p ON p.id = pi.po_general_id AND COALESCE(p.status, '') <> 'Cancel'
			WHERE COALESCE(pi.cancel, '') <> 'Y'
			GROUP BY pi.general_request_item_id
		) po ON po.rid = r.id
		LEFT JOIN (
			SELECT pi.general_request_item_id AS rid, SUM(bi.qty - bi.qty_reject) AS terima
			FROM bpb_general_items bi
			JOIN bpb_general b ON b.id = bi.id_bpb_general AND b.status = 'Posted' AND COALESCE(b.cancel, '') <> 'Y'
			JOIN po_general_items pi ON pi.id = bi.id_po_general_items
			GROUP BY pi.general_request_item_id
		) t ON t.rid = r.id
		WHERE COALESCE(r.cancel, '') <> 'Y'
		GROUP BY r.general_request_id
	) tr ON tr.gid = g.id`

// generalRequestShownStatus is the status NDS shows (sqlStatusTampil): Proses PO becomes Sudah PO when every
// quantity is in a PO, Diterima Sebagian or Selesai when the goods arrive; other statuses as saved, empty = Draft.
const generalRequestShownStatus = `CASE
		WHEN g.status = '` + generalRequestProcessPO + `' AND tr.qty > 0 AND tr.terima >= tr.qty - 0.000001 THEN '` + generalRequestCompleted + `'
		WHEN g.status = '` + generalRequestProcessPO + `' AND tr.terima > 0 THEN '` + generalRequestPartlyReceived + `'
		WHEN g.status = '` + generalRequestProcessPO + `' AND tr.qty > 0 AND tr.po >= tr.qty - 0.000001 THEN '` + generalRequestPoCreated + `'
		ELSE COALESCE(NULLIF(g.status, ''), '` + generalRequestDraft + `')
	END`

// ListGeneralRequestsForApprover returns the requests where username is approver 1 or 2, like the NDS approval
// page: every request that waits for approval, and the others (not Draft) with a request date from fromDate to
// toDate (YYYY-MM-DD). Waiting requests first, then the newest request date.
func ListGeneralRequestsForApprover(
	ndsDB, usersDB, hrisDB *gorm.DB, username, fromDate, toDate string,
) ([]GeneralRequestForApproval, error) {
	requests := []GeneralRequestForApproval{}
	err := ndsDB.Raw(`
		SELECT g.id, g.request_no AS number,
			DATE_FORMAT(g.request_date, '%Y-%m-%d') AS date,
			`+generalRequestShownStatus+` AS status,
			g.notes, g.approver_1, g.approver_2,
			DATE_FORMAT(g.approve_1_at, '%Y-%m-%d %H:%i:%s') AS approve_1_at,
			DATE_FORMAT(g.approve_2_at, '%Y-%m-%d %H:%i:%s') AS approve_2_at,
			DATE_FORMAT(g.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
			DATE_FORMAT(g.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
			g.created_by AS requester_username,
			d.department_id AS hris_department_id, d.department_name AS master_department_name
		FROM general_requests g
		LEFT JOIN master_departments d ON d.id = g.department_id
		`+generalRequestReceivedJoin+`
		WHERE COALESCE(g.cancel, '') <> 'Y'
			AND (g.approver_1 = ? OR g.approver_2 = ?) AND COALESCE(g.status, '') <> ?
			AND (g.status = ? OR g.request_date BETWEEN ? AND ?)
		ORDER BY (g.status = ?) DESC, g.request_date DESC, g.id DESC`,
		username, username, generalRequestDraft, generalRequestWaiting, fromDate, toDate, generalRequestWaiting,
	).Scan(&requests).Error
	if err != nil || len(requests) == 0 {
		return requests, err
	}

	requestIDs := make([]uint64, 0, len(requests))
	usernames := map[string]bool{}
	for _, request := range requests {
		requestIDs = append(requestIDs, request.ID)
		for _, name := range []*string{request.RequesterUsername, request.Approver1, request.Approver2} {
			if name != nil && *name != "" {
				usernames[*name] = true
			}
		}
	}

	items := []GeneralRequestItem{}
	if err := ndsDB.Raw(`
		SELECT r.id, r.general_request_id, r.sub_dept_id AS sub_department_id, i.id AS item_id,
			COALESCE(r.qty, 0) AS qty, i.unit_id,
			r.notes, r.currency_id, r.price, DATE_FORMAT(r.required_date, '%Y-%m-%d') AS needed_date,
			i.general_code AS code, COALESCE(i.general_name, '(item not found)') AS name,
			COALESCE(u.unit_code, '-') AS unit, c.currency_code AS currency
		FROM general_request_items r
		LEFT JOIN master_item_generals i ON i.id_item = r.id_item
		LEFT JOIN master_units u ON u.id = i.unit_id
		LEFT JOIN master_currencies c ON c.id = r.currency_id
		WHERE COALESCE(r.cancel, '') <> 'Y' AND r.general_request_id IN ?
		ORDER BY r.id`, requestIDs,
	).Scan(&items).Error; err != nil {
		return nil, err
	}

	names, err := userNames(usersDB, usernames)
	if err != nil {
		return nil, err
	}
	departments, err := hrisDepartmentLabels(hrisDB)
	if err != nil {
		return nil, err
	}
	subDepartmentIDs := map[string]bool{}
	for _, item := range items {
		if item.SubDepartmentID != nil && *item.SubDepartmentID != "" {
			subDepartmentIDs[*item.SubDepartmentID] = true
		}
	}
	subDepartments, err := hrisSubDepartmentNames(hrisDB, subDepartmentIDs)
	if err != nil {
		return nil, err
	}

	itemsOfRequest := map[uint64][]GeneralRequestItem{}
	for _, item := range items {
		if item.SubDepartmentID != nil && *item.SubDepartmentID != "" {
			name := *item.SubDepartmentID
			if found, ok := subDepartments[name]; ok {
				name = found
			}
			item.SubDepartment = &name
		}
		itemsOfRequest[item.RequestID] = append(itemsOfRequest[item.RequestID], item)
	}

	for index := range requests {
		request := &requests[index]
		request.Items = itemsOfRequest[request.ID]
		if request.Items == nil {
			request.Items = []GeneralRequestItem{}
		}
		for _, item := range request.Items {
			if item.NeededDate != nil && (request.NeededDate == nil || *item.NeededDate < *request.NeededDate) {
				request.NeededDate = item.NeededDate
			}
		}

		request.Department = generalRequestDepartmentLabel(request, departments)
		request.Requester = "-"
		if request.RequesterUsername != nil {
			request.Requester = nameOrUsername(names, *request.RequesterUsername)
		}

		request.Approvers = []GeneralRequestApprover{}
		for slot, approver := range []struct{ username, approvedAt *string }{
			{request.Approver1, request.Approve1At}, {request.Approver2, request.Approve2At},
		} {
			if approver.username == nil || *approver.username == "" {
				continue
			}
			request.Approvers = append(request.Approvers, GeneralRequestApprover{
				Slot:       slot + 1,
				Username:   *approver.username,
				Name:       nameOrUsername(names, *approver.username),
				ApprovedAt: approver.approvedAt,
				IsMe:       *approver.username == username,
			})
		}
		request.Tab, request.CanDecide = generalRequestTab(request)
	}

	// The waiting tab shows the earliest needed date first (no date last); the order of the others stays.
	sort.SliceStable(requests, func(i, j int) bool {
		first, second := requests[i], requests[j]
		firstWaits, secondWaits := first.Tab == GeneralRequestTabWaiting, second.Tab == GeneralRequestTabWaiting
		if firstWaits != secondWaits {
			return firstWaits
		}
		if !firstWaits {
			return false
		}
		return neededDateForSorting(first.NeededDate) < neededDateForSorting(second.NeededDate)
	})
	return requests, nil
}

func neededDateForSorting(date *string) string {
	if date == nil || *date == "" {
		return "9999-12-31"
	}
	return *date
}

// generalRequestTab puts a request in a tab like the NDS page ($tabOf) and tells whether the signed-in user may
// still decide it. "My result" is the result of the first approver slot that is the signed-in user.
func generalRequestTab(request *GeneralRequestForApproval) (tab string, canDecide bool) {
	approvedByMe := false
	for _, approver := range request.Approvers {
		if approver.IsMe {
			approvedByMe = approver.ApprovedAt != nil
			break
		}
	}

	switch {
	case request.Status == generalRequestCancelled:
		return GeneralRequestTabCancelled, false
	case approvedByMe:
		return GeneralRequestTabApproved, false
	case request.Status == generalRequestRejected:
		return GeneralRequestTabRejected, false
	case request.Status == generalRequestWaiting:
		return GeneralRequestTabWaiting, true
	default:
		return GeneralRequestTabApproved, false
	}
}

func generalRequestDepartmentLabel(request *GeneralRequestForApproval, labels map[string]string) string {
	if request.DepartmentID != nil && *request.DepartmentID != "" {
		if label, found := labels[*request.DepartmentID]; found {
			return label
		}
	}
	if request.MasterDepartmentNm != nil && *request.MasterDepartmentNm != "" {
		return *request.MasterDepartmentNm
	}
	if request.DepartmentID != nil && *request.DepartmentID != "" {
		return *request.DepartmentID
	}
	return "-"
}

// userNames reads the names of the users (laravel_nds) with these usernames.
func userNames(usersDB *gorm.DB, usernames map[string]bool) (map[string]string, error) {
	names := map[string]string{}
	if len(usernames) == 0 {
		return names, nil
	}
	list := make([]string, 0, len(usernames))
	for username := range usernames {
		list = append(list, username)
	}

	var rows []struct {
		Username string
		Name     *string
	}
	if err := usersDB.Raw(`SELECT username, name FROM users WHERE username IN ?`, list).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Name != nil {
			names[row.Username] = *row.Name
		}
	}
	return names, nil
}

func nameOrUsername(names map[string]string, username string) string {
	if name, found := names[username]; found {
		return name
	}
	return username
}

// hrisSites are the short names of the HRIS sites, to tell apart departments with the same name in NAG and NAK.
var hrisSites = map[string]string{
	"PT. NIRWANA ALABARE GARMENT":  "NAG",
	"PT. NIRWANA ALABARE KNITTING": "NAK",
}

// hrisDepartmentLabels returns the label of every active NAG / NAK department of HRIS by department_id: its name,
// with the site added when NAG and NAK both have a department of that name (departemenHris).
func hrisDepartmentLabels(hrisDB *gorm.DB) (map[string]string, error) {
	var rows []struct {
		SiteNirwanaName string
		DepartmentID    string
		DepartmentName  string
	}
	if err := hrisDB.Raw(`
		SELECT COALESCE(site_nirwana_name, '') AS site_nirwana_name, department_id,
			COALESCE(department_name, '') AS department_name
		FROM department_all
		WHERE site_nirwana_id IN ('NAG', 'NAK') AND status = 'AKTIF' AND department_id IS NOT NULL
		GROUP BY department_id`,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}

	nameCount := map[string]int{}
	for index := range rows {
		rows[index].DepartmentName = strings.TrimSpace(rows[index].DepartmentName)
		nameCount[strings.ToUpper(rows[index].DepartmentName)]++
	}

	labels := make(map[string]string, len(rows))
	for _, row := range rows {
		label := row.DepartmentName
		if nameCount[strings.ToUpper(row.DepartmentName)] > 1 {
			site, found := hrisSites[strings.ToUpper(strings.TrimSpace(row.SiteNirwanaName))]
			if !found {
				site = row.SiteNirwanaName
			}
			label += " (" + site + ")"
		}
		labels[row.DepartmentID] = label
	}
	return labels, nil
}

// hrisSubDepartmentNames returns the names of these sub departments, also the ones that are no longer active
// (namaSubDept).
func hrisSubDepartmentNames(hrisDB *gorm.DB, ids map[string]bool) (map[string]string, error) {
	names := map[string]string{}
	if len(ids) == 0 {
		return names, nil
	}
	list := make([]string, 0, len(ids))
	for id := range ids {
		list = append(list, id)
	}

	var rows []struct {
		SubDeptID   string
		SubDeptName *string
	}
	if err := hrisDB.Raw(`SELECT sub_dept_id, sub_dept_name FROM department_all WHERE sub_dept_id IN ?`, list).
		Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		if _, found := names[row.SubDeptID]; !found && row.SubDeptName != nil {
			names[row.SubDeptID] = strings.TrimSpace(*row.SubDeptName)
		}
	}
	return names, nil
}

// GeneralRequestDecision is one approve or reject by the signed-in approver.
type GeneralRequestDecision struct {
	ID       uint64
	Username string
	// Time of the decision, "YYYY-MM-DD HH:MM:SS" in Asia/Jakarta like NDS (now()).
	At      string
	Approve bool
}

// DecideGeneralRequest approves or rejects one request for the signed-in approver, exactly like putusSatu in NDS:
// the approver's approve_x_at is set and the request goes to Proses PO when every approver approved; a rejection
// makes it Ditolak. Returns the request number and the message for the approver. An ActionError is shown as is.
func DecideGeneralRequest(ndsDB *gorm.DB, decision GeneralRequestDecision) (number, message string, err error) {
	err = ndsDB.Transaction(func(tx *gorm.DB) error {
		var row struct {
			ID         uint64
			RequestNo  *string
			Status     *string
			Approver1  *string `gorm:"column:approver_1"`
			Approver2  *string `gorm:"column:approver_2"`
			Approve1At *string `gorm:"column:approve_1_at"`
			Approve2At *string `gorm:"column:approve_2_at"`
			Cancel     *string
		}
		// Read the request again here (the page may be old) and lock it until the end, so two approvers clicking
		// at the same time cannot both decide it.
		result := tx.Raw(`
			SELECT id, request_no, status, approver_1, approver_2,
				DATE_FORMAT(approve_1_at, '%Y-%m-%d %H:%i:%s') AS approve_1_at,
				DATE_FORMAT(approve_2_at, '%Y-%m-%d %H:%i:%s') AS approve_2_at,
				cancel
			FROM general_requests WHERE id = ? FOR UPDATE`, decision.ID,
		).Scan(&row)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || (row.Cancel != nil && *row.Cancel == "Y") {
			return ActionError{Message: "Request not found."}
		}
		if row.RequestNo != nil {
			number = *row.RequestNo
		}

		slot := 0
		if row.Approver1 != nil && *row.Approver1 == decision.Username {
			slot = 1
		} else if row.Approver2 != nil && *row.Approver2 == decision.Username {
			slot = 2
		}
		if slot == 0 {
			return ActionError{Message: "You are not an approver of request " + number + "."}
		}
		status := ""
		if row.Status != nil {
			status = *row.Status
		}
		if status != generalRequestWaiting {
			return ActionError{Message: "Request " + number + " is already " + generalRequestStatusName(status) +
				". Reload the page."}
		}
		myApprovedAt := row.Approve1At
		if slot == 2 {
			myApprovedAt = row.Approve2At
		}
		if myApprovedAt != nil {
			return ActionError{Message: "You already approved request " + number + ". Reload the page."}
		}

		if !decision.Approve {
			message = "Rejected"
			return tx.Exec(`UPDATE general_requests SET status = ?, updated_at = ? WHERE id = ?`,
				generalRequestRejected, decision.At, decision.ID).Error
		}

		firstDone := slot == 1 || row.Approve1At != nil
		// PHP !$row->approver_2: no second approver when it is null, empty or "0".
		hasSecondApprover := row.Approver2 != nil && *row.Approver2 != "" && *row.Approver2 != "0"
		secondDone := !hasSecondApprover || slot == 2 || row.Approve2At != nil
		newStatus := generalRequestWaiting
		message = "Approved, waiting for the other approver"
		if firstDone && secondDone {
			newStatus, message = generalRequestProcessPO, "Approved"
		}
		approvedAtColumn := "approve_1_at"
		if slot == 2 {
			approvedAtColumn = "approve_2_at"
		}
		return tx.Exec(`UPDATE general_requests SET status = ?, `+approvedAtColumn+` = ?, updated_at = ? WHERE id = ?`,
			newStatus, decision.At, decision.At, decision.ID).Error
	})
	return number, message, err
}

// GeneralRequestsWaitingSince returns, for every request that waits for this approver's decision (the waiting
// tab), since when it waits (last change), the oldest first. For the side menu counts.
func GeneralRequestsWaitingSince(ndsDB *gorm.DB, username string) ([]string, error) {
	since := []string{}
	err := ndsDB.Raw(`
		SELECT COALESCE(DATE_FORMAT(COALESCE(updated_at, created_at), '%Y-%m-%d %H:%i:%s'), '')
		FROM general_requests
		WHERE COALESCE(cancel, '') <> 'Y' AND status = ?
			AND ((approver_1 = ? AND approve_1_at IS NULL)
				OR (COALESCE(approver_1, '') <> ? AND approver_2 = ? AND approve_2_at IS NULL))
		ORDER BY COALESCE(updated_at, created_at) ASC, id ASC`,
		generalRequestWaiting, username, username, username,
	).Scan(&since).Error
	return since, err
}
