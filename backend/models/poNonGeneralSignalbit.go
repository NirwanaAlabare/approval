package models

import (
	"math"
	"os"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// The Signalbit side of the PO Non General approval, ported from nds/app/Services/Purchasing/PoItemSbSync.php (with
// SbCostingSync::syncUser / username / syncedId / assertLocal and SbSoSync::findSo). It runs only when the NDS switch
// General Tools > Sinkron Signalbit > PO Non General is ON. The data has the shape of a production-material PO made
// in Signalbit (jenis M):
//
//	PO         -> po_header_draft + po_header (pono = the NDS PO number)
//	PO rows    -> po_item_draft + po_item (id_jo = the JO of the WS, id_gen = masteritem.id_gen)
//	Other cost -> po_add_biaya (on the draft)
//
// A PO sent before is updated in place (a revision): header and rows are changed, rows that were dropped are
// cancelled. The Signalbit ids are saved back in NDS (po_header.sb_po_id, po_items.sb_po_item_id).

const (
	poNonGeneralSyncFeature   = "purchasing.po-non-general"
	poNonGeneralSignalbitKind = "M"
)

// poNonGeneralSync is the Signalbit sync of one PO, inside the open NDS transaction of the decision.
type poNonGeneralSync struct {
	nds       *gorm.DB // the open NDS transaction
	users     *gorm.DB // laravel_nds, for usernames
	signalBit *gorm.DB
	poID      uint64
	// The signed-in user (SbCostingSync::syncUser) and the time of the decision.
	username string
	now      string
}

// poNonGeneralHeader is the part of the PO that locate needs.
type poNonGeneralHeader struct {
	ID     uint64
	PoNo   string
	SbPoID *int64
}

// poNonGeneralLine is one active row of the PO with its WS, SO, costing and unit (PoItemSbSync::lines).
type poNonGeneralLine struct {
	ID           uint64
	ItemID       *uint64
	Qty          float64
	Price        float64
	PriceCosting *float64
	SbPoItemID   *int64
	UnitCode     *string
	NoWs         *string
	SoNo         *string
	CostingID    *uint64
	ItemsName    *string

	idJo  int64
	idGen int64
}

// poNonGeneralReceipt is what the warehouse received in Signalbit for one po_item row (0 = matches no row).
type poNonGeneralReceipt struct {
	signalBitItemID int64
	qty             float64
	name            string
}

// ndsSignalbitSyncOn reads a switch of NDS General Tools > Sinkron Signalbit (nds.sinkron_signalbit, by key).
// Never changed, or no table yet = its start value, OFF for the purchasing features.
func ndsSignalbitSyncOn(ndsDB *gorm.DB, feature string) (bool, error) {
	if !ndsDB.Migrator().HasTable("sinkron_signalbit") {
		return false, nil
	}
	var isOn []string
	if err := ndsDB.Raw(`SELECT COALESCE(is_on, '') FROM sinkron_signalbit WHERE fitur = ? LIMIT 1`, feature).
		Scan(&isOn).Error; err != nil {
		return false, err
	}
	return len(isOn) > 0 && strings.ToUpper(isOn[0]) == "Y", nil
}

func (s poNonGeneralSync) enabled() (bool, error) {
	return ndsSignalbitSyncOn(s.nds, poNonGeneralSyncFeature)
}

// header reads the PO number and its saved Signalbit id.
func (s poNonGeneralSync) header() (*poNonGeneralHeader, error) {
	sbPoID := "NULL"
	if s.nds.Migrator().HasColumn("po_header", "sb_po_id") {
		sbPoID = "sb_po_id"
	}
	var rows []poNonGeneralHeader
	if err := s.nds.Raw(`SELECT id, COALESCE(po_no, '') AS po_no, `+sbPoID+` AS sb_po_id
		FROM po_header WHERE id = ? LIMIT 1`, s.poID).Scan(&rows).Error; err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return &rows[0], nil
}

// poNonGeneralDraftNumber is the draft number NDS gives the PO in Signalbit.
func poNonGeneralDraftNumber(poNo string) string {
	text := "DRAFT_PO/" + poNo
	return phpCut(&text, 50)
}

// locate returns the id of the PO in Signalbit: the saved id while that row still has this number, otherwise the PO
// with the same number that NDS sent (jenis M, draft DRAFT_PO/{number}). Another PO that happens to have the same
// number does not count; with strict that stops the approval. 0 = not in Signalbit.
func (s poNonGeneralSync) locate(sb *gorm.DB, po poNonGeneralHeader, strict bool) (int64, error) {
	if po.SbPoID != nil && *po.SbPoID != 0 {
		var found []int64
		if err := sb.Raw(`SELECT id FROM po_header WHERE id = ? AND pono = ? LIMIT 1`, *po.SbPoID, po.PoNo).
			Scan(&found).Error; err != nil {
			return 0, err
		}
		if len(found) > 0 {
			return *po.SbPoID, nil
		}
	}
	var same []struct {
		ID      int64
		Jenis   *string
		Draftno *string
	}
	if err := sb.Raw(`
		SELECT h.id, h.jenis, d.draftno
		FROM po_header h
		LEFT JOIN po_header_draft d ON d.id = h.id_draft
		WHERE h.pono = ?
		LIMIT 1`, po.PoNo,
	).Scan(&same).Error; err != nil {
		return 0, err
	}
	if len(same) == 0 {
		return 0, nil
	}
	if same[0].Jenis == nil || *same[0].Jenis != poNonGeneralSignalbitKind ||
		same[0].Draftno == nil || *same[0].Draftno != poNonGeneralDraftNumber(po.PoNo) {
		if strict {
			return 0, ActionError{Message: "PO " + po.PoNo + " was NOT approved: its number happens to be the same " +
				"as another PO already in Signalbit, so it must not be sent or that PO would be overwritten. Do not " +
				"change anything, contact IT to get a new number."}
		}
		return 0, nil
	}
	return same[0].ID, nil
}

// requireOn stops the decision when the sync is OFF but the PO is already in Signalbit, so Signalbit does not fall
// behind.
func (s poNonGeneralSync) requireOn(verb string) error {
	po, err := s.header()
	if err != nil || po == nil {
		return err
	}
	inSignalbit := po.SbPoID != nil && *po.SbPoID != 0
	if !inSignalbit {
		id, err := s.locate(s.signalBit, *po, false)
		if err != nil {
			return err
		}
		inSignalbit = id != 0
	}
	if inSignalbit {
		return ActionError{Message: "PO " + po.PoNo + " was NOT " + verb + ": this PO is already in Signalbit, but " +
			"the PO Non General sync to Signalbit is OFF, so Signalbit would not follow. Turn it on first in NDS " +
			"General Tools > Sinkron Signalbit, then try again. Nothing was changed."}
	}
	return nil
}

// ensureReady checks that Signalbit is the local database (NDS only syncs to a local Signalbit) and that NDS has the
// columns for the Signalbit ids.
func (s poNonGeneralSync) ensureReady() error {
	host := strings.ToLower(os.Getenv("DATABASE_HOST_SIGNALBIT"))
	if host == "" {
		host = "127.0.0.1"
	}
	if host != "127.0.0.1" && host != "localhost" && host != "::1" {
		return ActionError{Message: "Not processed: the Signalbit connection of this app points to " + host +
			", not a local database, and NDS only syncs to a local Signalbit. Nothing was changed, contact IT."}
	}
	migrator := s.nds.Migrator()
	if !migrator.HasColumn("po_header", "sb_po_id") || !migrator.HasColumn("po_items", "sb_po_item_id") {
		return ActionError{Message: "The PO cannot be processed yet because the Signalbit settings in NDS are not " +
			"complete. Do not try again, contact IT."}
	}
	return nil
}

// signalBitUser is the signed-in user as the owner of new Signalbit rows (SbCostingSync::syncUser): the user must be
// in Signalbit userpassword, otherwise the Signalbit lists (inner join on it) would not show the rows.
func (s poNonGeneralSync) signalBitUser(max int) (string, error) {
	username := strings.TrimSpace(s.username)
	if username == "" {
		return "", ActionError{Message: "Signalbit needs the signed-in user. Reload the page and sign in again."}
	}
	var found []string
	if err := s.signalBit.Raw(`SELECT username FROM userpassword WHERE username = ? LIMIT 1`, username).
		Scan(&found).Error; err != nil {
		return "", err
	}
	if len(found) == 0 {
		return "", ActionError{Message: "Not sent to Signalbit: user " + username + " is not registered in Signalbit " +
			"yet. Register this user in Signalbit first, or approve with a user that is registered. Nothing was changed."}
	}
	return phpSubstr(username, max), nil
}

// send writes the PO that was just approved to Signalbit, or updates it when it was sent before
// (PoItemSbSync::send). false = the sync is OFF.
func (s poNonGeneralSync) send() (bool, error) {
	on, err := s.enabled()
	if err != nil {
		return false, err
	}
	if !on {
		return false, s.requireOn("approved")
	}
	if err := s.ensureReady(); err != nil {
		return false, err
	}

	var po struct {
		PoNo           string
		PoDate         *string
		SupplierID     *uint64
		PaymentTermID  *uint64
		ExpectedDate   *string
		Notes          *string
		Ppn            *float64
		ApprovedBy     *uint64
		ApprovedAt     *string
		RevisionNo     *string
		PaymentDays    *string
		PaymentDayType *string
		CommercialType *string
		SbPoID         *int64
		CurrencyCode   *string
	}
	found := s.nds.Raw(`
		SELECT COALESCE(h.po_no, '') AS po_no, DATE_FORMAT(h.po_date, '%Y-%m-%d') AS po_date, h.supplier_id,
			h.payment_term_id, DATE_FORMAT(h.expected_date, '%Y-%m-%d') AS expected_date, h.notes, h.ppn,
			h.approved_by, DATE_FORMAT(h.approved_at, '%Y-%m-%d %H:%i:%s') AS approved_at, h.revision_no,
			h.payment_days, h.payment_day_type, h.commercial_type, h.sb_po_id, cu.currency_code
		FROM po_header h
		LEFT JOIN master_currencies cu ON cu.id = h.currency_id
		WHERE h.id = ?
		LIMIT 1`, s.poID,
	).Scan(&po)
	if found.Error != nil {
		return false, found.Error
	}
	if found.RowsAffected == 0 {
		return false, ActionError{Message: "PO not found."}
	}

	var lines []poNonGeneralLine
	if err := s.nds.Raw(`
		SELECT i.id, i.item_id, COALESCE(i.qty, 0) AS qty, COALESCE(i.price, 0) AS price, i.price_costing,
			i.sb_po_item_id, u.unit_code, l.no_ws, s.so_no, s.costing_id, mi.items_name
		FROM po_items i
		JOIN so_line l ON l.id = i.so_line_id
		JOIN sales_orders s ON s.id = l.sales_order_id
		LEFT JOIN master_units u ON u.id = i.unit_id
		LEFT JOIN master_items mi ON mi.id = i.item_id
		WHERE i.purchase_order_id = ? AND (i.cancel IS NULL OR i.cancel != 'Y')
		ORDER BY i.id`, s.poID,
	).Scan(&lines).Error; err != nil {
		return false, err
	}
	if len(lines) == 0 {
		return false, ActionError{Message: "PO " + po.PoNo + " was NOT approved because it has no items. Open the " +
			"PO, add items, then submit it again."}
	}
	if err := s.checkMasters(po.PoNo, po.SupplierID, po.PaymentTermID, lines); err != nil {
		return false, err
	}

	// Active other costs and their master category (the same ids as po_add_biaya.id_kategori of Signalbit).
	var costs []struct {
		CostCategoryID   *uint64
		MasterCategoryID *uint64
		Amount           *float64
		Ppn              *float64
		Description      *string
	}
	if err := s.nds.Raw(`
		SELECT c.cost_category_id, m.id AS master_category_id, c.amount, c.ppn, c.description
		FROM po_other_costs c
		LEFT JOIN master_cost_category m ON m.id = c.cost_category_id
			OR (c.cost_category_id IS NULL AND UPPER(TRIM(m.cost_category_name)) = UPPER(TRIM(c.cost_category)))
		WHERE c.purchase_order_id = ? AND (c.cancel IS NULL OR c.cancel != 'Y')
		ORDER BY c.id`, s.poID,
	).Scan(&costs).Error; err != nil {
		return false, err
	}
	username, err := s.signalBitUser(10)
	if err != nil {
		return false, err
	}
	ppn := int(math.Round(floatOrZero(po.Ppn)))
	currency := phpOr(po.CurrencyCode, "IDR")

	// SbCostingSync::username: the username of the Director (max 20), NULL when not found.
	var approver any
	if po.ApprovedBy != nil && *po.ApprovedBy != 0 {
		var found []string
		if err := s.users.Raw(`SELECT COALESCE(username, '') FROM users WHERE id = ? LIMIT 1`, *po.ApprovedBy).
			Scan(&found).Error; err != nil {
			return false, err
		}
		if len(found) > 0 && found[0] != "" {
			approver = phpSubstr(found[0], 20)
		}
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
	uintValue := func(value *uint64) int64 {
		if value == nil {
			return 0
		}
		return int64(*value)
	}
	// Columns that po_header_draft and po_header share.
	header := []sqlColumn{
		{"id_supplier", uintValue(po.SupplierID)},
		{"id_terms", uintValue(po.PaymentTermID)},
		{"n_kurs", 0},
		{"etd", po.ExpectedDate},
		{"eta", po.ExpectedDate},
		{"expected_date", po.ExpectedDate},
		{"notes", phpCut(po.Notes, 200)},
		{"tax", ppn},
		{"jenis", poNonGeneralSignalbitKind},
		{"ppn", ppn},
		{"pph", 0},
		{"app", "A"},
		{"app_by", approver},
		{"app_date", phpOr(po.ApprovedAt, s.now)},
		{"revise", phpInt(po.RevisionNo)},
		{"discount", 0},
		{"jml_pterms", phpInt(po.PaymentDays)},
		{"id_dayterms", dayTerms},
		{"fg_pkp", pkp},
	}
	// Commercial Type: tipe_commercial in po_header, tipe_com in po_header_draft.
	commercial := phpOr(po.CommercialType, "REGULAR")
	located := poNonGeneralHeader{ID: s.poID, PoNo: po.PoNo, SbPoID: po.SbPoID}

	var signalBitPoID int64
	var pairs map[uint64]int64
	err = s.signalBit.Transaction(func(sb *gorm.DB) error {
		var err error
		if signalBitPoID, err = s.locate(sb, located, true); err != nil {
			return err
		}
		var draftID int64
		if signalBitPoID != 0 {
			var found []int64
			if err := sb.Raw(`SELECT COALESCE(id_draft, 0) FROM po_header WHERE id = ?`, signalBitPoID).
				Scan(&found).Error; err != nil {
				return err
			}
			if len(found) > 0 {
				draftID = found[0]
			}
			if err := updateRow(sb, "po_header", append(append([]sqlColumn{}, header...),
				sqlColumn{"tipe_commercial", commercial}), "id = ?", signalBitPoID); err != nil {
				return err
			}
			if draftID != 0 {
				if err := updateRow(sb, "po_header_draft", append(append([]sqlColumn{}, header...),
					sqlColumn{"tipe_com", commercial}), "id = ?", draftID); err != nil {
					return err
				}
			}
		} else {
			// Close / over only on a new PO; a revision does not open again a PO that was closed in Signalbit.
			newOnly := []sqlColumn{
				{"username", username},
				{"pono_int", ""},
				{"fg_installment", "0"},
				{"d_start_installment", "0000-00-00"},
				{"n_installment", 0},
				{"po_over", "N"},
				{"po_close", "N"},
			}
			draft := append(append([]sqlColumn{}, header...), newOnly...)
			if draftID, err = insertRow(sb, "po_header_draft", append(draft,
				sqlColumn{"draftno", poNonGeneralDraftNumber(po.PoNo)},
				sqlColumn{"draftdate", po.PoDate},
				sqlColumn{"tipe_com", commercial},
			)); err != nil {
				return err
			}
			headerRow := append(append([]sqlColumn{}, header...), newOnly...)
			if signalBitPoID, err = insertRow(sb, "po_header", append(headerRow,
				sqlColumn{"pono", po.PoNo},
				sqlColumn{"podate", po.PoDate},
				sqlColumn{"id_draft", draftID},
				sqlColumn{"tipe_commercial", commercial},
			)); err != nil {
				return err
			}
		}

		if pairs, err = writePoNonGeneralLines(sb, "po_item", "id_po", signalBitPoID, lines, currency); err != nil {
			return err
		}
		if err := checkPoNonGeneralReceived(sb, po.PoNo, signalBitPoID, lines, pairs); err != nil {
			return err
		}
		if draftID != 0 {
			if _, err := writePoNonGeneralLines(sb, "po_item_draft", "id_po_draft", draftID, lines, currency); err != nil {
				return err
			}
			// Other costs (PoItemSbSync::writeCosts): in id order, overwritten in place; unused ones get status N.
			var old []int64
			if err := sb.Raw(`SELECT id FROM po_add_biaya WHERE id_po_draft = ? ORDER BY id`,
				strconv.FormatInt(draftID, 10)).Scan(&old).Error; err != nil {
				return err
			}
			for index, cost := range costs {
				category := ""
				if cost.CostCategoryID != nil && *cost.CostCategoryID != 0 {
					category = strconv.FormatUint(*cost.CostCategoryID, 10)
				} else if cost.MasterCategoryID != nil {
					category = strconv.FormatUint(*cost.MasterCategoryID, 10)
				}
				description := phpOr(cost.Description, "-")
				// The amount is always positive; the category tells + or - (like Signalbit).
				row := []sqlColumn{
					{"id_kategori", category},
					{"total", math.Abs(floatOrZero(cost.Amount))},
					{"ppn", floatOrZero(cost.Ppn)},
					{"keterangan", phpCut(&description, 255)},
					{"status", "Y"},
				}
				if index < len(old) {
					if err := updateRow(sb, "po_add_biaya", row, "id = ?", old[index]); err != nil {
						return err
					}
					continue
				}
				if _, err := insertRow(sb, "po_add_biaya", append(row,
					sqlColumn{"id_po_draft", strconv.FormatInt(draftID, 10)},
					sqlColumn{"created_by", username},
					sqlColumn{"created_at", s.now},
				)); err != nil {
					return err
				}
			}
			if len(old) > len(costs) {
				if err := sb.Exec(`UPDATE po_add_biaya SET status = 'N' WHERE id IN ?`, old[len(costs):]).
					Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return false, err
	}

	// The Signalbit ids back in NDS (in the NDS transaction of the approval).
	if err := s.nds.Exec(`UPDATE po_header SET sb_po_id = ? WHERE id = ?`, signalBitPoID, s.poID).Error; err != nil {
		return false, err
	}
	for _, line := range lines {
		if err := s.nds.Exec(`UPDATE po_items SET sb_po_item_id = ? WHERE id = ?`, pairs[line.ID], line.ID).
			Error; err != nil {
			return false, err
		}
	}
	return true, nil
}

// checkMasters fills id_jo and id_gen of every row and stops the approval when the WS, item, supplier or payment
// term is not in Signalbit yet (PoItemSbSync::checkMasters), listing everything to fix.
func (s poNonGeneralSync) checkMasters(poNo string, supplierID, paymentTermID *uint64, lines []poNonGeneralLine) error {
	sb := s.signalBit
	missing := []string{}
	exists := func(query string, args ...any) (bool, error) {
		var found []int
		err := sb.Raw(query, args...).Scan(&found).Error
		return len(found) > 0, err
	}
	id := func(value *uint64) int64 {
		if value == nil {
			return 0
		}
		return int64(*value)
	}

	found, err := exists(`SELECT 1 FROM mastersupplier WHERE Id_Supplier = ? LIMIT 1`, id(supplierID))
	if err != nil {
		return err
	}
	if !found {
		missing = append(missing, "The supplier of this PO is not registered in Signalbit yet (ask the Master Data "+
			"team to register it).")
	}
	if id(paymentTermID) == 0 {
		missing = append(missing, "The Payment Terms of this PO are empty.")
	} else {
		found, err := exists(`SELECT 1 FROM masterpterms WHERE id = ? LIMIT 1`, id(paymentTermID))
		if err != nil {
			return err
		}
		if !found {
			missing = append(missing, "The Payment Term of this PO is not registered in Signalbit yet (ask the "+
				"Master Data team to register it).")
		}
	}

	jobOrders := map[string]int64{}
	for index := range lines {
		line := &lines[index]
		key := strconv.FormatInt(id(line.CostingID), 10) + "|" + poNonGeneralText(line.SoNo) + "|" +
			poNonGeneralText(line.NoWs)
		if line.CostingID == nil {
			key = "|" + poNonGeneralText(line.SoNo) + "|" + poNonGeneralText(line.NoWs)
		}
		jobOrder, cached := jobOrders[key]
		if !cached {
			if jobOrder, err = s.findJobOrder(id(line.CostingID), poNonGeneralText(line.SoNo),
				poNonGeneralText(line.NoWs)); err != nil {
				return err
			}
			jobOrders[key] = jobOrder
		}
		line.idJo = jobOrder

		var idGen []*int64
		if err := sb.Raw(`SELECT id_gen FROM masteritem WHERE id_item = ? LIMIT 1`, id(line.ItemID)).
			Scan(&idGen).Error; err != nil {
			return err
		}
		if len(idGen) > 0 && idGen[0] != nil {
			line.idGen = *idGen[0]
		}
		name := phpOr(line.ItemsName, "-")
		if line.idJo == 0 {
			missing = append(missing, "WS "+poNonGeneralText(line.NoWs)+" has not been sent to Signalbit yet (ask "+
				"the Marketing team to click Sync in the Marketing List for the costing of this WS).")
		}
		if line.idGen == 0 {
			missing = append(missing, `Item "`+name+`" is not registered in Signalbit yet (ask the Master Data `+
				"team to register it).")
		}
		// The item must be in the BOM of the JO in Signalbit (the NDS BOM is synced up to its last revision).
		if line.idJo != 0 && line.idGen != 0 {
			found, err := exists(`
				SELECT 1 FROM bom_jo_item WHERE id_jo = ? AND id_item = ? AND (cancel IS NULL OR cancel != 'Y') LIMIT 1`,
				line.idJo, line.idGen)
			if err != nil {
				return err
			}
			if !found {
				missing = append(missing, `Item "`+name+`" is in the BOM of WS `+poNonGeneralText(line.NoWs)+
					" in NDS but not in Signalbit, usually because the BOM was revised after the last Sync (ask the "+
					"Marketing team to click Sync again).")
			}
		}
	}
	if len(missing) == 0 {
		return nil
	}

	unique := []string{}
	seen := map[string]bool{}
	for _, text := range missing {
		if !seen[text] {
			seen[text] = true
			unique = append(unique, text)
		}
	}
	list := make([]string, len(unique))
	for index, text := range unique {
		list[index] = strconv.Itoa(index+1) + ") " + text
	}
	return ActionError{Message: "PO " + poNo + " was NOT approved, because it must be sent to Signalbit but its " +
		"data is not complete there yet. To fix: " + strings.Join(list, " ") + " When that is done, approve this PO " +
		"again. The PO was not changed."}
}

// findJobOrder returns the Signalbit JO of an NDS SO (PoItemSbSync::findJo): the act_costing of this WS made by the
// Costing sync -> so (the same so_no first) -> jo_det. 0 = not synced yet.
func (s poNonGeneralSync) findJobOrder(costingID int64, soNo, ws string) (int64, error) {
	sb := s.signalBit
	var costID []int64
	if err := sb.Raw(`
		SELECT id FROM act_costing WHERE id_pre_cost = ? ORDER BY kpno <=> ? DESC, id DESC LIMIT 1`, -costingID, ws,
	).Scan(&costID).Error; err != nil {
		return 0, err
	}
	if len(costID) == 0 || costID[0] == 0 {
		return 0, nil
	}
	var soID []int64
	if err := sb.Raw(`SELECT id FROM so WHERE id_cost = ? ORDER BY so_no = ? DESC, id DESC LIMIT 1`,
		costID[0], phpSubstr(soNo, 20)).Scan(&soID).Error; err != nil {
		return 0, err
	}
	if len(soID) == 0 || soID[0] == 0 {
		return 0, nil
	}
	var jobOrder []*int64
	if err := sb.Raw(`
		SELECT id_jo FROM jo_det WHERE id_so = ? AND (cancel IS NULL OR cancel != 'Y') ORDER BY id LIMIT 1`, soID[0],
	).Scan(&jobOrder).Error; err != nil {
		return 0, err
	}
	if len(jobOrder) == 0 || jobOrder[0] == nil {
		return 0, nil
	}
	return *jobOrder[0], nil
}

// writePoNonGeneralLines writes the rows to po_item / po_item_draft in place (PoItemSbSync::writeLines): an old row
// is used again (the saved id first for po_item, else the same JO and item), the rest are added, old rows left over
// are cancelled. It returns [NDS po_items.id => Signalbit row id].
func writePoNonGeneralLines(
	sb *gorm.DB, table, parentColumn string, parentID int64, lines []poNonGeneralLine, currency string,
) (map[uint64]int64, error) {
	var old []struct {
		ID    int64
		IDJo  *int64 `gorm:"column:id_jo"`
		IDGen *int64 `gorm:"column:id_gen"`
	}
	if err := sb.Raw("SELECT id, id_jo, id_gen FROM `"+table+"` WHERE `"+parentColumn+"` = ? ORDER BY id", parentID).
		Scan(&old).Error; err != nil {
		return nil, err
	}
	used := map[int64]bool{}
	result := map[uint64]int64{}
	for _, line := range lines {
		unit := phpOr(line.UnitCode, "PCS")
		row := []sqlColumn{
			{"id_jo", line.idJo},
			{"id_gen", line.idGen},
			{"qty", line.Qty},
			{"unit", phpCut(&unit, 10)},
			{"curr", currency},
			{"price", line.Price},
			{"price_costing", floatOrZero(line.PriceCosting)},
			{"cancel", "N"},
		}
		id := int64(0)
		if table == "po_item" && line.SbPoItemID != nil && *line.SbPoItemID != 0 && !used[*line.SbPoItemID] {
			for _, candidate := range old {
				if candidate.ID == *line.SbPoItemID {
					id = candidate.ID
					break
				}
			}
		}
		if id == 0 {
			for _, candidate := range old {
				if !used[candidate.ID] && int64Value(candidate.IDJo) == line.idJo && int64Value(candidate.IDGen) == line.idGen {
					id = candidate.ID
					break
				}
			}
		}
		if id != 0 {
			if err := updateRow(sb, table, row, "id = ?", id); err != nil {
				return nil, err
			}
		} else {
			var err error
			if id, err = insertRow(sb, table, append(row, sqlColumn{parentColumn, parentID})); err != nil {
				return nil, err
			}
		}
		used[id] = true
		result[line.ID] = id
	}
	unused := []int64{}
	for _, row := range old {
		if !used[row.ID] {
			unused = append(unused, row.ID)
		}
	}
	if len(unused) > 0 {
		if err := sb.Exec("UPDATE `"+table+"` SET cancel = 'Y' WHERE id IN ?", unused).Error; err != nil {
			return nil, err
		}
	}
	return result, nil
}

// checkPoNonGeneralReceived stops a revision that drops a row already received in Signalbit or lowers its qty below
// what was received (PoItemSbSync::checkReceived).
func checkPoNonGeneralReceived(
	sb *gorm.DB, poNo string, signalBitPoID int64, lines []poNonGeneralLine, pairs map[uint64]int64,
) error {
	qty := map[int64]float64{}
	for _, line := range lines {
		qty[pairs[line.ID]] += line.Qty
	}
	received, err := poNonGeneralReceivedBySignalbitItem(sb, signalBitPoID, poNo)
	if err != nil {
		return err
	}
	number := func(value float64) string { return strconv.FormatFloat(value, 'f', -1, 64) }
	for _, receipt := range received {
		if receipt.signalBitItemID == 0 {
			return ActionError{Message: "PO " + poNo + ` was NOT approved: Signalbit has a receipt of "` + receipt.name +
				`" (` + number(receipt.qty) + `) that matches no item of this PO, so the revision cannot be checked ` +
				"safely. Do not change anything, contact IT."}
		}
		ordered, found := qty[receipt.signalBitItemID]
		if !found {
			return ActionError{Message: "PO " + poNo + ` was NOT approved: "` + receipt.name + `" was already ` +
				"received by the warehouse in Signalbit (" + number(receipt.qty) + "), but this revision removes it " +
				"from the PO. The PO must be revised so the item is put back (qty at least " + number(receipt.qty) + ")."}
		}
		if ordered+1e-9 < receipt.qty {
			return ActionError{Message: "PO " + poNo + ` was NOT approved: the PO qty of "` + receipt.name + `" (` +
				number(ordered) + ") is lower than what the warehouse already received in Signalbit (" +
				number(receipt.qty) + "). The PO must be revised so the qty is at least " + number(receipt.qty) + "."}
		}
	}
	return nil
}

// poNonGeneralReceivedBySignalbitItem returns what the warehouse received in Signalbit (active BPB with this PO
// number) per po_item row of the PO, in the order found (PoItemSbSync::receivedBySbItem). A BPB without id_po_item
// is matched by WS (id_jo) and item (id_gen); one that matches no row has row id 0.
func poNonGeneralReceivedBySignalbitItem(sb *gorm.DB, signalBitPoID int64, poNo string) ([]poNonGeneralReceipt, error) {
	var rows []struct {
		IDPoItem *int64 `gorm:"column:id_po_item"`
		IDJo     *int64 `gorm:"column:id_jo"`
		IDGen    *int64 `gorm:"column:id_gen"`
		Name     *string
		Qty      float64
	}
	if err := sb.Raw(`
		SELECT b.id_po_item, b.id_jo, m.id_gen, MAX(m.itemdesc) AS name, SUM(b.qty) AS qty
		FROM bpb b
		LEFT JOIN masteritem m ON m.id_item = b.id_item
		WHERE b.pono = ? AND (b.cancel IS NULL OR b.cancel != 'Y') AND (b.is_cancel IS NULL OR b.is_cancel != 'Y')
		GROUP BY b.id_po_item, b.id_jo, m.id_gen
		HAVING SUM(b.qty) > 0`, poNo,
	).Scan(&rows).Error; err != nil || len(rows) == 0 {
		return nil, err
	}
	var items []struct {
		ID    int64
		IDJo  *int64 `gorm:"column:id_jo"`
		IDGen *int64 `gorm:"column:id_gen"`
	}
	if err := sb.Raw(`SELECT id, id_jo, id_gen FROM po_item WHERE id_po = ? ORDER BY id`, signalBitPoID).
		Scan(&items).Error; err != nil {
		return nil, err
	}

	result := []poNonGeneralReceipt{}
	position := map[int64]int{}
	for _, row := range rows {
		key := int64(0)
		for _, item := range items {
			if item.ID == int64Value(row.IDPoItem) {
				key = item.ID
				break
			}
		}
		if key == 0 {
			for _, item := range items {
				if int64Value(item.IDJo) == int64Value(row.IDJo) && int64Value(item.IDGen) == int64Value(row.IDGen) {
					key = item.ID
					break
				}
			}
		}
		index, seen := position[key]
		if !seen {
			position[key] = len(result)
			index = len(result)
			result = append(result, poNonGeneralReceipt{signalBitItemID: key, name: phpOr(row.Name, "-")})
		}
		result[index].qty += row.Qty
	}
	return result, nil
}

// signalBitPoID returns the Signalbit id of the PO (a missing id in NDS is saved again), 0 when the PO was never
// sent or the sync is OFF (PoItemSbSync::sbPoId). When the sync is OFF but the PO is in Signalbit, the decision stops.
func (s poNonGeneralSync) signalBitPoID(verb string) (int64, error) {
	on, err := s.enabled()
	if err != nil {
		return 0, err
	}
	if !on {
		return 0, s.requireOn(verb)
	}
	if err := s.ensureReady(); err != nil {
		return 0, err
	}
	po, err := s.header()
	if err != nil || po == nil {
		return 0, err
	}
	id, err := s.locate(s.signalBit, *po, false)
	if err != nil {
		return 0, err
	}
	if id != 0 && (po.SbPoID == nil || *po.SbPoID != id) {
		if err := s.nds.Exec(`UPDATE po_header SET sb_po_id = ? WHERE id = ?`, id, s.poID).Error; err != nil {
			return 0, err
		}
	}
	return id, nil
}

// recall sets an unlocked Approved PO back to Waiting (app W) in Signalbit, so no BPB is made for it until its
// revision is approved again (PoItemSbSync::recall). false = not in Signalbit or the sync is OFF.
func (s poNonGeneralSync) recall() (bool, error) {
	id, err := s.signalBitPoID("unlocked")
	if err != nil || id == 0 {
		return false, err
	}
	err = s.signalBit.Transaction(func(sb *gorm.DB) error {
		draftID, err := poNonGeneralDraftID(sb, id)
		if err != nil {
			return err
		}
		if err := sb.Exec(`UPDATE po_header SET app = 'W' WHERE id = ?`, id).Error; err != nil {
			return err
		}
		if draftID != 0 {
			return sb.Exec(`UPDATE po_header_draft SET app = 'W' WHERE id = ?`, draftID).Error
		}
		return nil
	})
	return err == nil, err
}

// cancel cancels all rows of the PO in Signalbit, unless goods were received there (PoItemSbSync::cancel).
// false = not in Signalbit or the sync is OFF.
func (s poNonGeneralSync) cancel() (bool, error) {
	id, err := s.signalBitPoID("cancelled")
	if err != nil || id == 0 {
		return false, err
	}
	var poNo []string
	if err := s.signalBit.Raw(`SELECT COALESCE(pono, '') FROM po_header WHERE id = ?`, id).Scan(&poNo).Error; err != nil {
		return false, err
	}
	number := ""
	if len(poNo) > 0 {
		number = poNo[0]
	}
	err = s.signalBit.Transaction(func(sb *gorm.DB) error {
		received, err := poNonGeneralReceivedBySignalbitItem(sb, id, number)
		if err != nil {
			return err
		}
		if len(received) > 0 {
			return ActionError{Message: "PO " + number + " was NOT cancelled because the warehouse already started " +
				"receiving its goods in Signalbit (BPB). If the PO really must be cancelled, ask the warehouse to " +
				"cancel the BPB in Signalbit first. Nothing was changed."}
		}
		draftID, err := poNonGeneralDraftID(sb, id)
		if err != nil {
			return err
		}
		if err := sb.Exec(`UPDATE po_header SET app = 'W' WHERE id = ?`, id).Error; err != nil {
			return err
		}
		if err := sb.Exec(`UPDATE po_item SET cancel = 'Y' WHERE id_po = ?`, id).Error; err != nil {
			return err
		}
		if draftID != 0 {
			if err := sb.Exec(`UPDATE po_header_draft SET app = 'W' WHERE id = ?`, draftID).Error; err != nil {
				return err
			}
			return sb.Exec(`UPDATE po_item_draft SET cancel = 'Y' WHERE id_po_draft = ?`, draftID).Error
		}
		return nil
	})
	return err == nil, err
}

// poNonGeneralDraftID is po_header.id_draft of a Signalbit PO, 0 when it has none.
func poNonGeneralDraftID(sb *gorm.DB, signalBitPoID int64) (int64, error) {
	var draftID []*int64
	if err := sb.Raw(`SELECT id_draft FROM po_header WHERE id = ?`, signalBitPoID).Scan(&draftID).Error; err != nil {
		return 0, err
	}
	if len(draftID) == 0 || draftID[0] == nil {
		return 0, nil
	}
	return *draftID[0], nil
}

// updateRow updates the columns (in their order) of the rows that match where.
func updateRow(tx *gorm.DB, table string, columns []sqlColumn, where string, args ...any) error {
	sets := make([]string, len(columns))
	values := make([]any, 0, len(columns)+len(args))
	for index, column := range columns {
		sets[index] = "`" + column.name + "` = ?"
		values = append(values, column.value)
	}
	values = append(values, args...)
	return tx.Exec("UPDATE `"+table+"` SET "+strings.Join(sets, ", ")+" WHERE "+where, values...).Error
}
