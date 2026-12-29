package models

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// Detail BOM = data halaman Detail BOM NDS (marketing/bom/detail.blade.php + bom/_table.blade.php), dihitung ulang di
// sini dari BomService (page, breakdown, masters, materialRows, consAndSubs, chargeRows, staleness, soQtyAt,
// lockState), DocumentService::bom + bomCells dan WorksheetService::orderRows. Satu BOM = satu worksheet (so_line).

// bomRules adalah pilihan Rule BOM NDS; yang pertama dipakai bila isinya bukan salah satu dari ini.
var bomRules = []string{
	"All Color All Size", "All Color Range Size", "Per Color All Size", "Per Color Range Size",
	"All Color All Size Per Destination", "All Color Range Size Per Destination", "Per Color All Size Per Destination",
	"Per Color Range Size Per Destination",
}

// Tab material BOM = kata kunci nama grup content, dicek berurutan (yang cocok pertama dipakai).
var bomMaterialTabs = [][2]string{{"FAB", "FABRIC"}, {"SEW", "SEWING"}, {"PACK", "PACKING"}}

// bomTabs adalah bagian BOM NDS, urut tampil (DocumentService::BOM_TABS).
var bomTabs = [][2]string{
	{"FAB", "Fabric"}, {"SEW", "Accessories Sewing"}, {"PACK", "Accessories Packing"}, {"MFG", "Manufacturing"},
	{"OTH", "Other Cost"},
}

func bomTabOf(groupName *string) string {
	for _, tab := range bomMaterialTabs {
		if strings.Contains(strings.ToUpper(textOf(groupName)), tab[1]) {
			return tab[0]
		}
	}
	return ""
}

func bomTabName(tab string) string {
	for _, pair := range bomTabs {
		if pair[0] == tab {
			return pair[1]
		}
	}
	return tab
}

type BomDetail struct {
	Header BomDetailHeader `json:"header"`
	// Status sama dengan daftar Approval Center: awaiting, return, cancel, approved, unlocked.
	Status string        `json:"status"`
	Lock   MarketingLock `json:"lock"`
	// "BOM perlu diperbarui": perubahan SO / Costing setelah BOM disimpan, teks dari NDS.
	StaleChanges []string `json:"stale_changes"`
	// Jumlah gambar Costing; gambarnya lewat /approval/boms/{id}/images/{index}.
	ImageCount int                `json:"image_count"`
	Breakdown  BomBreakdownTable  `json:"breakdown"`
	Sections   []BomDetailSection `json:"sections"`
	TotalValue float64            `json:"total_value"`
}

// BomDetailHeader: teks null = NDS menampilkan "-".
type BomDetailHeader struct {
	BomNo        *string `json:"bom_no"`
	CostingNo    *string `json:"costing_no"`
	NoWs         *string `json:"no_ws"`
	SoNo         *string `json:"so_no"`
	Buyer        *string `json:"buyer"`
	BuyerCode    *string `json:"buyer_code"`
	Brand        *string `json:"brand"`
	Season       *string `json:"season"`
	Style        *string `json:"style"`
	PlannedQty   *int64  `json:"planned_qty"`
	Unit         *string `json:"unit"`
	ProductGroup *string `json:"product_group"`
	ProductItem  *string `json:"product_item"`
	ProductSet   *string `json:"product_set"`
}

// BomBreakdownTable adalah tabel Breakdown Order: satu baris per No PO x Destination x Ship Mode x Color.
type BomBreakdownTable struct {
	Sizes      []string          `json:"sizes"`
	Rows       []BomBreakdownRow `json:"rows"`
	Totals     []int64           `json:"totals"`
	GrandTotal int64             `json:"grand_total"`
}

// BomBreakdownRow: teks null = NDS menampilkan "-".
type BomBreakdownRow struct {
	No          int     `json:"no"`
	Po          *string `json:"po"`
	Destination *string `json:"destination"`
	ShipMode    *string `json:"ship_mode"`
	Color       *string `json:"color"`
	Qty         []int64 `json:"qty"`
	Total       int64   `json:"total"`
}

// BomDetailSection adalah satu bagian (tab) BOM; Charge = Manufacturing / Other Cost (kolom charge saja).
type BomDetailSection struct {
	Label  string         `json:"label"`
	Charge bool           `json:"charge"`
	Value  float64        `json:"value"`
	Rows   []BomDetailRow `json:"rows"`
}

// BomDetailRow adalah satu baris tabel BOM. *_span: 0 = sel digabung ke baris di atasnya, >= 1 = rowspan sel ini
// (NO dan CONTENT memakai content_span, SHELL dan RULE BOM memakai rule_span). Color, Size, Destination null = NDS
// menulis "Semua"; teks lain null = "-".
type BomDetailRow struct {
	No           int      `json:"no"`
	Content      string   `json:"content"`
	ContentSpan  int      `json:"content_span"`
	Shell        *string  `json:"shell"`
	Parts        *string  `json:"parts"`
	Rule         *string  `json:"rule"`
	RuleSpan     int      `json:"rule_span"`
	Color        *string  `json:"color"`
	ColorSpan    int      `json:"color_span"`
	Size         *string  `json:"size"`
	Item         *string  `json:"item"`
	ItemSpan     int      `json:"item_span"`
	Destination  *string  `json:"destination"`
	Orig         *int64   `json:"orig"`
	Cons         *float64 `json:"cons"`
	Unit         *string  `json:"unit"`
	Req          *float64 `json:"req"`
	Loss         *float64 `json:"loss"`
	LossValue    *float64 `json:"loss_value"`
	Total        float64  `json:"total"`
	Supplier     *string  `json:"supplier"`
	Price        *float64 `json:"price"`
	PriceCosting *float64 `json:"price_costing"`
	Currency     string   `json:"currency"`
	Value        float64  `json:"value"`
}

// ===== Data dasar BOM satu worksheet

type bomNamed struct {
	ID   int64
	Name string
}

func bomIDs(list []bomNamed) []int64 {
	ids := make([]int64, len(list))
	for i, item := range list {
		ids[i] = item.ID
	}
	return ids
}

func bomNames(list []bomNamed) map[int64]string {
	names := map[int64]string{}
	for _, item := range list {
		names[item.ID] = item.Name
	}
	return names
}

// bomBreakdown = BomService::breakdown: color (urut kemunculan), size (urut master), destinasi dan qty
// [destinasi][color][indeks size].
type bomBreakdown struct {
	Colors, Sizes, Dests []bomNamed
	Qty                  map[int64]map[int64][]int64
}

func (bd bomBreakdown) qtyAt(dest, color int64, sizeIndex int) int64 {
	if perColor, found := bd.Qty[dest]; found {
		if sizes, found := perColor[color]; found && sizeIndex < len(sizes) {
			return sizes[sizeIndex]
		}
	}
	return 0
}

func bomBreakdownOf(db *gorm.DB, lineID int64) (bomBreakdown, error) {
	var rows []struct {
		DestKey         int64
		DestinationName *string
		ColorID         *int64
		ColorName       *string
		SizeID          *int64
		SizeName        *string
		Urutan          *string
		Qty             *int64
	}
	bd := bomBreakdown{Colors: []bomNamed{}, Sizes: []bomNamed{}, Dests: []bomNamed{}, Qty: map[int64]map[int64][]int64{}}
	if err := db.Raw(`SELECT
			CASE
				WHEN p.destination_id > 0 THEN CAST(p.destination_id AS SIGNED)
				WHEN p.country_id > 0 THEN -CAST(p.country_id AS SIGNED)
				ELSE 0
			END AS dest_key,
			CONCAT_WS(' - ', NULLIF(ct.country_name, ''), d.destination_name) AS destination_name,
			sp.color_id, c.color_name, sp.size_id, s.size_name, s.urutan,
			SUM(p.qty) AS qty
		FROM
			so_po AS p
			INNER JOIN so_production AS sp ON sp.id = p.so_production_id
			LEFT JOIN master_colors AS c ON c.id = sp.color_id
			LEFT JOIN master_sizes AS s ON s.id = sp.size_id
			LEFT JOIN master_destinations AS d ON d.id = p.destination_id
			LEFT JOIN master_countries AS ct ON ct.id = COALESCE(p.country_id, d.country_id)
		WHERE
			(p.cancel IS NULL OR p.cancel != 'Y')
			AND sp.so_line_id = ?
			AND (sp.cancel IS NULL OR sp.cancel != 'Y')
		GROUP BY
			p.destination_id, p.country_id, d.destination_name, ct.country_name, sp.color_id, c.color_name, sp.size_id,
			s.size_name, s.urutan
		ORDER BY
			MIN(sp.id)`, lineID).Scan(&rows).Error; err != nil {
		return bd, err
	}

	seenColor, seenSize := map[int64]bool{}, map[int64]bool{}
	type sizeRow struct {
		named bomNamed
		key   string
	}
	sizes := []sizeRow{}
	destIndex := map[int64]int{}
	destNames := [][]string{}
	for _, row := range rows {
		colorID, sizeID := valueOr(row.ColorID, 0), valueOr(row.SizeID, 0)
		if !seenColor[colorID] {
			seenColor[colorID] = true
			bd.Colors = append(bd.Colors, bomNamed{ID: colorID, Name: textOf(row.ColorName)})
		}
		if !seenSize[sizeID] {
			seenSize[sizeID] = true
			sizes = append(sizes, sizeRow{
				named: bomNamed{ID: sizeID, Name: textOf(row.SizeName)},
				key:   fmt.Sprintf("%08d|%s", phpIntOfText(row.Urutan), textOf(row.SizeName)),
			})
		}
		index, found := destIndex[row.DestKey]
		if !found {
			index = len(bd.Dests)
			destIndex[row.DestKey] = index
			bd.Dests = append(bd.Dests, bomNamed{ID: row.DestKey})
			destNames = append(destNames, []string{})
		}
		if name := textOf(row.DestinationName); !slices.Contains(destNames[index], name) {
			destNames[index] = append(destNames[index], name)
		}
	}
	slices.SortStableFunc(sizes, func(a, b sizeRow) int { return strings.Compare(a.key, b.key) })
	sizeIndex := map[int64]int{}
	for i, size := range sizes {
		bd.Sizes = append(bd.Sizes, size.named)
		sizeIndex[size.named.ID] = i
	}
	for i := range bd.Dests {
		bd.Dests[i].Name = strings.Join(destNames[i], ", ")
	}
	for _, dest := range bd.Dests {
		bd.Qty[dest.ID] = map[int64][]int64{}
		for _, color := range bd.Colors {
			bd.Qty[dest.ID][color.ID] = make([]int64, len(bd.Sizes))
		}
	}
	for _, row := range rows {
		bd.Qty[row.DestKey][valueOr(row.ColorID, 0)][sizeIndex[valueOr(row.SizeID, 0)]] += valueOr(row.Qty, 0)
	}
	return bd, nil
}

// bomOrderTable = WorksheetService::orderRows(line, breakdown, false) seperti tabel Breakdown Order Detail BOM.
func bomOrderTable(db *gorm.DB, lineID int64, bd bomBreakdown) (BomBreakdownTable, error) {
	var rows []struct {
		BuyerPoNo     *string
		DestinationID *int64
		CountryName   *string
		ShipModeName  *string
		ColorID       *int64
		SizeID        *int64
		Qty           *int64
	}
	table := BomBreakdownTable{Sizes: []string{}, Rows: []BomBreakdownRow{}, Totals: make([]int64, len(bd.Sizes))}
	for _, size := range bd.Sizes {
		table.Sizes = append(table.Sizes, size.Name)
	}
	if err := db.Raw(`SELECT
			p.buyer_po_no, p.destination_id, mc.country_name, sm.ship_mode_name, sp.color_id, sp.size_id,
			SUM(p.qty) AS qty
		FROM
			so_po AS p
			INNER JOIN so_production AS sp ON sp.id = p.so_production_id
			LEFT JOIN master_ship_modes AS sm ON sm.id = p.ship_mode_id
			LEFT JOIN master_countries AS mc ON mc.id = p.country_id
		WHERE
			(p.cancel IS NULL OR p.cancel != 'Y')
			AND sp.so_line_id = ?
			AND (sp.cancel IS NULL OR sp.cancel != 'Y')
		GROUP BY
			p.buyer_po_no, p.delivery_date, p.destination_id, mc.country_name, sm.ship_mode_name, sp.color_id, sp.size_id
		ORDER BY
			MIN(p.id)`, lineID).Scan(&rows).Error; err != nil {
		return table, err
	}
	sizeIndex := map[int64]int{}
	for i, size := range bd.Sizes {
		sizeIndex[size.ID] = i
	}
	colorNames, destNames := bomNames(bd.Colors), bomNames(bd.Dests)
	keys, byKey := []string{}, map[string]*BomBreakdownRow{}
	for _, row := range rows {
		index, found := sizeIndex[valueOr(row.SizeID, 0)]
		if !found || valueOr(row.Qty, 0) <= 0 {
			continue
		}
		key := strings.Join([]string{
			textOf(row.BuyerPoNo), optionalID(row.DestinationID), textOf(row.CountryName), textOf(row.ShipModeName),
			optionalID(row.ColorID),
		}, "|")
		line, found := byKey[key]
		if !found {
			line = &BomBreakdownRow{Po: elvisText(row.BuyerPoNo), ShipMode: elvisText(row.ShipModeName), Qty: make([]int64, len(bd.Sizes))}
			if valueOr(row.DestinationID, 0) != 0 {
				if name, known := destNames[*row.DestinationID]; known {
					line.Destination = dashText(&name)
				}
			} else {
				line.Destination = elvisText(row.CountryName)
			}
			if name, known := colorNames[valueOr(row.ColorID, 0)]; known {
				line.Color = &name
			}
			keys = append(keys, key)
			byKey[key] = line
		}
		line.Qty[index] += valueOr(row.Qty, 0)
	}
	// Baris tanpa qty tidak ditampilkan (blade: @continue).
	for _, key := range keys {
		line := byKey[key]
		for _, qty := range line.Qty {
			line.Total += qty
		}
		if line.Total == 0 {
			continue
		}
		line.No = len(table.Rows) + 1
		for i, qty := range line.Qty {
			table.Totals[i] += qty
		}
		table.GrandTotal += line.Total
		table.Rows = append(table.Rows, *line)
	}
	return table, nil
}

func optionalID(id *int64) string {
	if id == nil {
		return ""
	}
	return strconv.FormatInt(*id, 10)
}

// bomCell adalah satu sel qty SO: destinasi x color x size x ship mode (DocumentService::bomCells), urut color, size,
// nama destinasi, PO pertama.
type bomCell struct {
	Dest, Color                   int64
	SizeIndex                     int
	Qty                           int64
	DestName, ColorName, SizeName string
	Ord                           int
}

func bomCellsOf(db *gorm.DB, lineID int64, bd bomBreakdown) ([]bomCell, error) {
	var rows []struct {
		DestKey int64
		ColorID *int64
		SizeID  *int64
		Qty     *int64
		FirstID int64
	}
	if err := db.Raw(`SELECT
			CASE
				WHEN p.destination_id > 0 THEN CAST(p.destination_id AS SIGNED)
				WHEN p.country_id > 0 THEN -CAST(p.country_id AS SIGNED)
				ELSE 0
			END AS dest_key,
			sp.color_id, sp.size_id, SUM(p.qty) AS qty, MIN(p.id) AS first_id
		FROM
			so_po AS p
			INNER JOIN so_production AS sp ON sp.id = p.so_production_id
			LEFT JOIN master_ship_modes AS sm ON sm.id = p.ship_mode_id
			LEFT JOIN master_destinations AS md ON md.id = p.destination_id
			LEFT JOIN master_countries AS mc ON mc.id = COALESCE(p.country_id, md.country_id)
		WHERE
			(p.cancel IS NULL OR p.cancel != 'Y')
			AND sp.so_line_id = ?
			AND (sp.cancel IS NULL OR sp.cancel != 'Y')
		GROUP BY
			p.destination_id, p.country_id, sp.color_id, sp.size_id, p.ship_mode_id, sm.ship_mode_name,
			md.destination_name, md.destination_code, mc.country_name`, lineID).Scan(&rows).Error; err != nil {
		return nil, err
	}
	colorOrder, sizeOrder := map[int64]int{}, map[int64]int{}
	for i, color := range bd.Colors {
		colorOrder[color.ID] = i
	}
	for i, size := range bd.Sizes {
		sizeOrder[size.ID] = i
	}
	colorNames, sizeNames, destNames := bomNames(bd.Colors), bomNames(bd.Sizes), bomNames(bd.Dests)
	type sortedCell struct {
		cell bomCell
		key  string
	}
	sorted := []sortedCell{}
	for _, row := range rows {
		colorID, sizeID := valueOr(row.ColorID, 0), valueOr(row.SizeID, 0)
		colorIndex, colorKnown := colorOrder[colorID]
		sizeIndex, sizeKnown := sizeOrder[sizeID]
		if valueOr(row.Qty, 0) <= 0 || !colorKnown || !sizeKnown {
			continue
		}
		cell := bomCell{Dest: row.DestKey, Color: colorID, SizeIndex: sizeIndex, Qty: *row.Qty,
			DestName: "-", ColorName: "-", SizeName: "-"}
		if name, found := destNames[row.DestKey]; found {
			cell.DestName = name
		}
		if name, found := colorNames[colorID]; found {
			cell.ColorName = name
		}
		if name, found := sizeNames[sizeID]; found {
			cell.SizeName = name
		}
		sorted = append(sorted, sortedCell{cell: cell,
			key: fmt.Sprintf("%06d|%06d|%s|%012d", colorIndex, sizeIndex, destNames[row.DestKey], row.FirstID)})
	}
	slices.SortStableFunc(sorted, func(a, b sortedCell) int { return strings.Compare(a.key, b.key) })
	cells := make([]bomCell, len(sorted))
	for i, item := range sorted {
		cells[i] = item.cell
		cells[i].Ord = i
	}
	return cells, nil
}

// bomMasters = BomService::masters: nama item, unit dan supplier aktif untuk label baris BOM.
type bomMasters struct {
	Items, Units, Suppliers map[int64]string
}

func bomMastersOf(db *gorm.DB) (bomMasters, error) {
	masters := bomMasters{Items: map[int64]string{}, Units: map[int64]string{}, Suppliers: map[int64]string{}}
	var rows []struct {
		ID   int64
		Name *string
	}
	// Item hasil sync Signalbit tidak ditawarkan, kecuali item proses Manufacturing dan yang sudah dipakai BOM.
	if err := db.Raw(`SELECT
			i.id,
			IF(g.id IS NOT NULL AND TRIM(IFNULL(i.item_color, '')) NOT IN ('', '-'), CONCAT(i.items_name, ' ', TRIM(i.item_color)), i.items_name) AS name
		FROM
			master_items i
			LEFT JOIN master_contents c ON c.id = i.content_id
			LEFT JOIN master_group g ON g.id = c.group_id AND g.group_code = ?
		WHERE
			(i.cancel IS NULL OR i.cancel != 'Y')
			AND (
				IFNULL(i.created_by, '') <> 'sync-sb'
				OR g.id IS NOT NULL
				OR EXISTS (SELECT 1 FROM bom_materials b WHERE b.item_id = i.id)
			)
		ORDER BY i.items_name`, "M").Scan(&rows).Error; err != nil {
		return masters, err
	}
	for _, row := range rows {
		masters.Items[row.ID] = strings.ToUpper(textOf(row.Name))
	}
	rows = nil
	if err := db.Raw(`SELECT id, unit_code AS name FROM master_units WHERE (cancel IS NULL OR cancel != ?) ORDER BY unit_code`,
		"Y").Scan(&rows).Error; err != nil {
		return masters, err
	}
	for _, row := range rows {
		masters.Units[row.ID] = textOf(row.Name)
	}
	rows = nil
	if err := db.Raw(`SELECT id, name FROM master_partners WHERE is_supplier = 1 AND (cancel IS NULL OR cancel != ?)
		ORDER BY name`, "Y").Scan(&rows).Error; err != nil {
		return masters, err
	}
	for _, row := range rows {
		masters.Suppliers[row.ID] = textOf(row.Name)
	}
	return masters, nil
}

// bomSchema adalah cek skema BomService (schemaReady, ruleReady, detailReady, countryReady, detailColumns).
type bomSchema struct {
	Ready, RuleReady, DetailReady, DetailFull, CountryReady bool
}

func bomSchemaOf(db *gorm.DB) (bomSchema, error) {
	var schema bomSchema
	var err error
	check := func(table, column string) bool {
		if err != nil {
			return false
		}
		var found bool
		found, err = hasColumn(db, table, column)
		return found
	}
	schema.Ready = check("bom_materials", "item_id")
	schema.RuleReady = check("bom_materials", "rule_bom")
	schema.CountryReady = check("bom_materials", "country_id") && check("bom_material_details", "country_id")
	if err == nil {
		schema.DetailReady, err = hasTable(db, "bom_material_details")
	}
	schema.DetailFull = schema.DetailReady && check("bom_material_details", "units_id")
	return schema, err
}

// bomDestKey = BomService::destKey: id destinasi, atau minus id negara untuk baris yang cuma berisi negara.
func bomDestKey(destinationID, countryID *int64) *int64 {
	if valueOr(destinationID, 0) != 0 {
		return destinationID
	}
	if valueOr(countryID, 0) != 0 {
		return pointer(-*countryID)
	}
	return nil
}

// truthyID = "$x ? (int) $x : null" NDS.
func truthyID(id *int64) *int64 {
	if id == nil || *id == 0 {
		return nil
	}
	return id
}

// bomMaterialDetail adalah baris bom_material_details aktif (destinasi sudah jadi kunci destinasi).
type bomMaterialDetail struct {
	ID               int64
	BomMaterialsID   int64
	ColorID          *int64
	SizeFromID       *int64
	SizeToID         *int64
	MasterItemID     *int64
	DestinationsID   *int64
	CountryID        *int64
	Cons             *float64
	UnitsID          *int64
	AllowancePercent *float64
	SupplierID       *int64
	Price            *float64
}

// bomDetailsOf = BomService::detailsOf: rincian aktif per bom_materials_id, urut id.
func bomDetailsOf(db *gorm.DB, schema bomSchema, materialIDs []int64) (map[int64][]bomMaterialDetail, error) {
	details := map[int64][]bomMaterialDetail{}
	if len(materialIDs) == 0 || !schema.DetailReady {
		return details, nil
	}
	extra := "NULL AS units_id, NULL AS allowance_percent, NULL AS supplier_id, NULL AS price"
	if schema.DetailFull {
		extra = "units_id, allowance_percent, supplier_id, price"
	}
	country := "NULL AS country_id"
	if schema.CountryReady {
		country = "country_id"
	}
	var rows []bomMaterialDetail
	if err := db.Raw(`SELECT id, bom_materials_id, color_id, size_from_id, size_to_id, master_item_id, destinations_id,
			cons, `+extra+`, `+country+`
		FROM bom_material_details
		WHERE bom_materials_id IN ? AND (cancel IS NULL OR cancel != 'Y')
		ORDER BY id`, materialIDs).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		row.DestinationsID = bomDestKey(row.DestinationsID, row.CountryID)
		details[row.BomMaterialsID] = append(details[row.BomMaterialsID], row)
	}
	return details, nil
}

// bomSavedMaterial adalah baris bom_materials aktif (destinasi sudah jadi kunci destinasi).
type bomSavedMaterial struct {
	ID                 int64
	CostingMaterialsID *int64
	RuleBom            *string
	DestinationID      *int64
	CountryID          *int64
	ItemID             *int64
	UnitID             *int64
	SupplierID         *int64
	Cons               *float64
	AllowancePercent   *float64
	Price              *float64
	// Untuk pesan staleness.
	ContentName *string
	GroupName   *string
	ShellName   *string
}

func bomSavedMaterials(db *gorm.DB, schema bomSchema, bomID int64) ([]bomSavedMaterial, error) {
	rule, country := "NULL AS rule_bom", "NULL AS country_id"
	if schema.RuleReady {
		rule = "b.rule_bom"
	}
	if schema.CountryReady {
		country = "b.country_id"
	}
	var rows []bomSavedMaterial
	if err := db.Raw(`SELECT
			b.id, b.costing_materials_id, `+rule+`, b.destination_id, `+country+`, b.item_id, b.unit_id,
			b.supplier_id, b.cons, b.allowance_percent, b.price, m.content_name, g.group_name, sh.shell_name
		FROM
			bom_materials AS b
			LEFT JOIN costing_materials AS d ON d.id = b.costing_materials_id
			LEFT JOIN master_contents AS m ON m.id = d.content_id
			LEFT JOIN master_group AS g ON g.id = m.group_id
			LEFT JOIN master_shells AS sh ON sh.id = d.shell_id
		WHERE b.bom_id = ? AND (b.cancel IS NULL OR b.cancel != 'Y')
		ORDER BY b.id`, bomID).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for i := range rows {
		rows[i].DestinationID = bomDestKey(rows[i].DestinationID, rows[i].CountryID)
	}
	return rows, nil
}

// bomValues adalah isian satu baris / rincian BOM (item, destinasi, cons, unit, loss, supplier, price).
type bomValues struct {
	Item, Dest, Unit, Sup *int64
	Cons, Loss, Price     *float64
}

// bomSub adalah satu rincian rule (per color / size / destinasi) dari consAndSubs.
type bomSub struct {
	Color, Sfrom, Sto *int64
	bomValues
}

// bomMaterialRow = satu baris BomService::materialRows.
type bomMaterialRow struct {
	Tab, Content, Shell, Parts, Rule, Cur string
	Pc                                    *float64
	Subs                                  []bomSub
	bomValues
}

// bomCommonCons adalah cons terbanyak rincian; seperti NDS dibandingkan sebagai teks PHP (14 digit) lalu jadi float.
func bomCommonCons(details []bomMaterialDetail) *float64 {
	counts, order := map[string]int{}, []string{}
	for _, detail := range details {
		if detail.Cons == nil {
			continue
		}
		text := strconv.FormatFloat(*detail.Cons, 'g', 14, 64)
		if _, found := counts[text]; !found {
			order = append(order, text)
		}
		counts[text]++
	}
	if len(order) == 0 {
		return nil
	}
	best := order[0]
	for _, text := range order {
		if counts[text] > counts[best] {
			best = text
		}
	}
	value, _ := strconv.ParseFloat(best, 64)
	return &value
}

func detailValues(detail bomMaterialDetail) bomValues {
	return bomValues{
		Item: truthyID(detail.MasterItemID), Dest: truthyID(detail.DestinationsID), Cons: detail.Cons,
		Unit: truthyID(detail.UnitsID), Loss: detail.AllowancePercent, Sup: truthyID(detail.SupplierID), Price: detail.Price,
	}
}

// bomConsAndSubs = BomService::consAndSubs: cons baris induk dan rincian per color / size / destinasi.
func bomConsAndSubs(row *bomSavedMaterial, details []bomMaterialDetail, rule string, costingCons *float64, sizeIDs []int64) (*float64, []bomSub) {
	subs := []bomSub{}
	if row == nil {
		return costingCons, subs
	}
	if len(details) == 0 {
		if row.Cons != nil {
			return row.Cons, subs
		}
		return costingCons, subs
	}
	if rule == bomRules[0] {
		return details[0].Cons, subs
	}
	common := bomCommonCons(details)

	perDetail := true
	for _, detail := range details {
		sizeTo := detail.SizeToID
		if valueOr(sizeTo, 0) == 0 {
			sizeTo = detail.SizeFromID
		}
		if valueOr(detail.ColorID, 0) == 0 || valueOr(detail.SizeFromID, 0) == 0 || valueOr(detail.SizeFromID, 0) != valueOr(sizeTo, 0) {
			perDetail = false
			break
		}
	}
	if !perDetail {
		for _, detail := range details {
			subs = append(subs, bomSub{Color: truthyID(detail.ColorID), Sfrom: truthyID(detail.SizeFromID),
				Sto: truthyID(detail.SizeToID), bomValues: detailValues(detail)})
		}
		return common, subs
	}

	perColor := strings.HasPrefix(rule, "Per Color")
	sizeRange := strings.Contains(rule, "Range Size")
	perDest := strings.HasSuffix(rule, "Per Destination")
	position := map[int64]int{}
	for i, id := range sizeIDs {
		position[id] = i
	}
	groupKeys, groups := []string{}, map[string][]bomMaterialDetail{}
	for _, detail := range details {
		key := "#"
		if perDest {
			key = strconv.FormatInt(valueOr(detail.DestinationsID, 0), 10) + key
		}
		if perColor {
			key += strconv.FormatInt(valueOr(detail.ColorID, 0), 10)
		}
		if _, found := groups[key]; !found {
			groupKeys = append(groupKeys, key)
		}
		groups[key] = append(groups[key], detail)
	}
	for _, key := range groupKeys {
		group := groups[key]
		var color *int64
		if perColor {
			color = truthyID(group[0].ColorID)
		}
		if !sizeRange {
			subs = append(subs, bomSub{Color: color, bomValues: detailValues(group[0])})
			continue
		}
		// Satu rincian per size (yang pertama), urut size SO; size yang tidak ada di SO di belakang.
		sizes, firstOfSize := []int64{}, map[int64]bomMaterialDetail{}
		for _, detail := range group {
			size := valueOr(detail.SizeFromID, 0)
			if _, found := firstOfSize[size]; !found {
				sizes = append(sizes, size)
				firstOfSize[size] = detail
			}
		}
		order := func(size int64) int {
			if at, found := position[size]; found {
				return at
			}
			return math.MaxInt
		}
		slices.SortStableFunc(sizes, func(a, b int64) int { return cmp.Compare(order(a), order(b)) })
		for _, size := range sizes {
			subs = append(subs, bomSub{Color: color, Sfrom: pointer(size), Sto: pointer(size),
				bomValues: detailValues(firstOfSize[size])})
		}
	}
	return common, subs
}

// bomMaterialRowsOf = BomService::materialRows: material Costing set WS ini (atau tanpa set) dengan isian BOM-nya.
func bomMaterialRowsOf(db *gorm.DB, schema bomSchema, costingID int64, setID *int64, saved []bomSavedMaterial, sizeIDs []int64) ([]bomMaterialRow, error) {
	var materials []struct {
		ID               int64
		ContentID        *int64
		Cons             *float64
		Price            *float64
		UnitID           *int64
		AllowancePercent *float64
		SupplierID       *int64
		ContentName      *string
		GroupName        *string
		ShellName        *string
		CurrencyCode     *string
	}
	if err := db.Raw(`SELECT
			d.id, d.content_id, d.cons, d.price, d.unit_id, d.allowance_percent, d.supplier_id, m.content_name,
			g.group_name, sh.shell_name, cu.currency_code
		FROM
			costing_materials AS d
			LEFT JOIN master_contents AS m ON m.id = d.content_id
			LEFT JOIN master_group AS g ON g.id = m.group_id
			LEFT JOIN master_shells AS sh ON sh.id = d.shell_id
			LEFT JOIN master_currencies AS cu ON cu.id = d.currency_id
		WHERE
			(d.cancel IS NULL OR d.cancel != 'Y')
			AND d.costing_id = ?
			AND (d.costing_set_id IS NULL OR d.costing_set_id = ?)
		ORDER BY d.content_id, d.id`, costingID, setID).Scan(&materials).Error; err != nil {
		return nil, err
	}
	parts := map[int64][]string{}
	if len(materials) > 0 {
		ids := make([]int64, len(materials))
		for i, material := range materials {
			ids[i] = material.ID
		}
		var rows []struct {
			CostingMaterialsID int64
			PartName           *string
		}
		if err := db.Raw(`SELECT mp.costing_materials_id, p.part_name
			FROM costing_material_parts AS mp INNER JOIN master_parts AS p ON p.id = mp.parts_id
			WHERE (mp.cancel IS NULL OR mp.cancel != 'Y') AND mp.costing_materials_id IN ?
			ORDER BY mp.id`, ids).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, row := range rows {
			parts[row.CostingMaterialsID] = append(parts[row.CostingMaterialsID], textOf(row.PartName))
		}
	}
	savedBy := map[int64][]bomSavedMaterial{}
	savedIDs := []int64{}
	for _, row := range saved {
		savedBy[valueOr(row.CostingMaterialsID, 0)] = append(savedBy[valueOr(row.CostingMaterialsID, 0)], row)
		savedIDs = append(savedIDs, row.ID)
	}
	details, err := bomDetailsOf(db, schema, savedIDs)
	if err != nil {
		return nil, err
	}

	rows := []bomMaterialRow{}
	for _, material := range materials {
		tab := bomTabOf(material.GroupName)
		if tab == "" {
			continue
		}
		// Belum ada di BOM: isian awal dari Costing (satu baris tanpa simpanan).
		savedRows := []*bomSavedMaterial{nil}
		if list, found := savedBy[material.ID]; found {
			savedRows = []*bomSavedMaterial{}
			for i := range list {
				savedRows = append(savedRows, &list[i])
			}
		}
		for _, row := range savedRows {
			rule := bomRules[0]
			if row != nil && row.RuleBom != nil && slices.Contains(bomRules, *row.RuleBom) {
				rule = *row.RuleBom
			}
			var own []bomMaterialDetail
			if row != nil {
				own = details[row.ID]
			}
			cons, subs := bomConsAndSubs(row, own, rule, material.Cons, sizeIDs)
			line := bomMaterialRow{
				Tab: tab, Content: strings.ToUpper(textOf(material.ContentName)), Shell: textOf(material.ShellName),
				Parts: strings.Join(parts[material.ID], ", "), Pc: material.Price, Cur: textOf(material.CurrencyCode),
				Rule: rule, Subs: subs,
			}
			line.Cons = cons
			if row != nil {
				line.Item, line.Dest = truthyID(row.ItemID), truthyID(row.DestinationID)
				line.Unit, line.Loss, line.Sup, line.Price = truthyID(row.UnitID), row.AllowancePercent, truthyID(row.SupplierID), row.Price
			} else {
				line.Unit, line.Loss, line.Sup, line.Price = truthyID(material.UnitID), material.AllowancePercent, truthyID(material.SupplierID), material.Price
			}
			rows = append(rows, line)
		}
	}
	return rows, nil
}

// bomChargeRow = satu baris BomService::chargeRows.
type bomChargeRow struct {
	Tab, Content, Cur string
	Pc                *float64
	bomValues
}

func bomChargeRowsOf(db *gorm.DB, costingID int64, setID *int64, bomID int64) ([]bomChargeRow, error) {
	var charges []struct {
		ID               int64
		Cons             *float64
		UnitID           *int64
		SupplierID       *int64
		Price            *float64
		AllowancePercent *float64
		ContentName      *string
		GroupCode        *string
		CurrencyCode     *string
	}
	if err := db.Raw(`SELECT
			d.id, d.cons, d.unit_id, d.supplier_id, d.price, d.allowance_percent, m.content_name, g.group_code,
			cu.currency_code
		FROM
			costing_charges AS d
			INNER JOIN master_contents AS m ON m.id = d.content_id
			INNER JOIN master_group AS g ON g.id = m.group_id
			LEFT JOIN master_currencies AS cu ON cu.id = d.currency_id
		WHERE
			(d.cancel IS NULL OR d.cancel != 'Y')
			AND d.costing_id = ?
			AND g.group_code IN ('M', 'OC')
			AND (d.costing_set_id IS NULL OR d.costing_set_id = ?)
		ORDER BY d.id, CASE g.group_code WHEN 'M' THEN 1 ELSE 2 END`, costingID, setID).Scan(&charges).Error; err != nil {
		return nil, err
	}
	var savedRows []struct {
		CostingChargesID *int64
		ItemID           *int64
		Cons             *float64
		UnitID           *int64
		SupplierID       *int64
		Price            *float64
	}
	if err := db.Raw(`SELECT costing_charges_id, item_id, cons, unit_id, supplier_id, price FROM bom_charges
		WHERE bom_id = ? AND (cancel IS NULL OR cancel != 'Y') ORDER BY id`, bomID).Scan(&savedRows).Error; err != nil {
		return nil, err
	}
	saved := map[int64]int{}
	for i, row := range savedRows {
		saved[valueOr(row.CostingChargesID, 0)] = i
	}

	rows := []bomChargeRow{}
	for _, charge := range charges {
		// Harga Costing termasuk allowance baris itu, 2 desimal.
		var costed *float64
		if charge.Price != nil {
			costed = pointer(phpRound(*charge.Price*(1+floatOf(charge.AllowancePercent)/100), 2))
		}
		tab := "OTH"
		if textOf(charge.GroupCode) == "M" {
			tab = "MFG"
		}
		row := bomChargeRow{Tab: tab, Content: strings.ToUpper(textOf(charge.ContentName)), Pc: costed, Cur: textOf(charge.CurrencyCode)}
		if index, found := saved[charge.ID]; found {
			savedRow := savedRows[index]
			row.Item, row.Cons, row.Unit = truthyID(savedRow.ItemID), savedRow.Cons, truthyID(savedRow.UnitID)
			row.Sup, row.Price = truthyID(savedRow.SupplierID), savedRow.Price
		} else {
			row.Cons, row.Unit, row.Sup, row.Price = charge.Cons, truthyID(charge.UnitID), truthyID(charge.SupplierID), costed
		}
		rows = append(rows, row)
	}
	return rows, nil
}

// ===== Staleness: BOM tersimpan vs Costing & SO saat ini (BomService::staleness)

// staleItem adalah baris yang disebut di pesan staleness.
type staleItem struct {
	Tab         string
	ContentName *string
	ShellName   *string
	UpdatedAt   *string
	Saved       *bomSavedMaterial
}

// staleList meniru koleksi PHP berkunci: urutan kunci pertama kali muncul, isi yang terakhir.
type staleList struct {
	keys  []string
	items map[string]staleItem
}

func newStaleList() *staleList { return &staleList{items: map[string]staleItem{}} }

func (list *staleList) put(key string, item staleItem) {
	if _, found := list.items[key]; !found {
		list.keys = append(list.keys, key)
	}
	list.items[key] = item
}

func (list *staleList) has(key string) bool { _, found := list.items[key]; return found }

// filtered: isi list yang kuncinya (tidak) ada di other (diffKeys / intersectByKeys).
func (list *staleList) filtered(other *staleList, keep bool) *staleList {
	result := newStaleList()
	for _, key := range list.keys {
		if other.has(key) == keep {
			result.put(key, list.items[key])
		}
	}
	return result
}

// merged = merge() koleksi PHP: kunci angka disambung, kunci teks (kosong) ditimpa.
func (list *staleList) merged(other *staleList) []staleItem {
	result, textIndex := []staleItem{}, -1
	add := func(key string, item staleItem) {
		if key != "" {
			result = append(result, item)
			return
		}
		if textIndex >= 0 {
			result[textIndex] = item
			return
		}
		textIndex = len(result)
		result = append(result, item)
	}
	for _, key := range list.keys {
		add(key, list.items[key])
	}
	for _, key := range other.keys {
		add(key, other.items[key])
	}
	return result
}

func (list *staleList) values() []staleItem {
	result := make([]staleItem, len(list.keys))
	for i, key := range list.keys {
		result[i] = list.items[key]
	}
	return result
}

// staleText = $byTab NDS: "Fabric: A, B dan 2 lainnya; Manufacturing: CMT".
func staleText(items []staleItem) string {
	tabs, names := []string{}, map[string][]string{}
	for _, item := range items {
		name := textOf(item.ContentName)
		if !phpFalsy(item.ShellName) {
			name += " (" + *item.ShellName + ")"
		}
		name = phpTrim(name)
		if _, found := names[item.Tab]; !found {
			tabs = append(tabs, item.Tab)
		}
		if !slices.Contains(names[item.Tab], name) {
			names[item.Tab] = append(names[item.Tab], name)
		}
	}
	parts := []string{}
	for _, tab := range tabs {
		list := names[tab]
		text := strings.Join(list[:min(3, len(list))], ", ")
		if len(list) > 3 {
			text += fmt.Sprintf(" dan %d lainnya", len(list)-3)
		}
		parts = append(parts, bomTabName(tab)+": "+text)
	}
	return strings.Join(parts, "; ")
}

func idKey(id *int64) string {
	if id == nil {
		return ""
	}
	return strconv.FormatInt(*id, 10)
}

// bomStaleChanges = BomService::staleness(line)['changes'], teks dari NDS.
func bomStaleChanges(db *gorm.DB, schema bomSchema, bom bomRecord, costingID int64, setID *int64, lineID int64, bd bomBreakdown) ([]string, error) {
	changes := []string{}
	var materialRows []struct {
		ID          int64
		UpdatedAt   *string
		ContentName *string
		GroupName   *string
		ShellName   *string
	}
	if err := db.Raw(`SELECT d.id, CAST(d.updated_at AS CHAR) AS updated_at, m.content_name, g.group_name, sh.shell_name
		FROM
			costing_materials AS d
			LEFT JOIN master_contents AS m ON m.id = d.content_id
			LEFT JOIN master_group AS g ON g.id = m.group_id
			LEFT JOIN master_shells AS sh ON sh.id = d.shell_id
		WHERE
			(d.cancel IS NULL OR d.cancel != 'Y')
			AND d.costing_id = ?
			AND (d.costing_set_id IS NULL OR d.costing_set_id = ?)
		ORDER BY d.id`, costingID, setID).Scan(&materialRows).Error; err != nil {
		return nil, err
	}
	materials := newStaleList()
	for _, row := range materialRows {
		if tab := bomTabOf(row.GroupName); tab != "" {
			materials.put(strconv.FormatInt(row.ID, 10), staleItem{Tab: tab, ContentName: row.ContentName,
				ShellName: row.ShellName, UpdatedAt: row.UpdatedAt})
		}
	}
	savedRows, err := bomSavedMaterials(db, schema, bom.ID)
	if err != nil {
		return nil, err
	}
	savedM := newStaleList()
	for i, row := range savedRows {
		tab := bomTabOf(row.GroupName)
		if tab == "" {
			tab = "FAB"
		}
		savedM.put(idKey(row.CostingMaterialsID), staleItem{Tab: tab, ContentName: row.ContentName,
			ShellName: row.ShellName, Saved: &savedRows[i]})
	}

	chargeTab := `CASE g.group_code WHEN 'M' THEN 'MFG' ELSE 'OTH' END`
	var chargeRows []struct {
		ID          int64
		UpdatedAt   *string
		ContentName *string
		Tab         string
	}
	if err := db.Raw(`SELECT d.id, CAST(d.updated_at AS CHAR) AS updated_at, m.content_name, `+chargeTab+` AS tab
		FROM
			costing_charges AS d
			INNER JOIN master_contents AS m ON m.id = d.content_id
			INNER JOIN master_group AS g ON g.id = m.group_id
		WHERE
			(d.cancel IS NULL OR d.cancel != 'Y')
			AND d.costing_id = ?
			AND g.group_code IN ('M', 'OC')
			AND (d.costing_set_id IS NULL OR d.costing_set_id = ?)
		ORDER BY d.id`, costingID, setID).Scan(&chargeRows).Error; err != nil {
		return nil, err
	}
	charges := newStaleList()
	for _, row := range chargeRows {
		charges.put(strconv.FormatInt(row.ID, 10), staleItem{Tab: row.Tab, ContentName: row.ContentName, UpdatedAt: row.UpdatedAt})
	}
	var savedChargeRows []struct {
		CostingChargesID *int64
		ContentName      *string
		Tab              string
	}
	if err := db.Raw(`SELECT b.costing_charges_id, m.content_name, `+chargeTab+` AS tab
		FROM
			bom_charges AS b
			LEFT JOIN costing_charges AS d ON d.id = b.costing_charges_id
			LEFT JOIN master_contents AS m ON m.id = d.content_id
			LEFT JOIN master_group AS g ON g.id = m.group_id
		WHERE b.bom_id = ? AND (b.cancel IS NULL OR b.cancel != 'Y')
		ORDER BY b.id`, bom.ID).Scan(&savedChargeRows).Error; err != nil {
		return nil, err
	}
	savedC := newStaleList()
	for _, row := range savedChargeRows {
		savedC.put(idKey(row.CostingChargesID), staleItem{Tab: row.Tab, ContentName: row.ContentName})
	}

	if added := materials.filtered(savedM, false).merged(charges.filtered(savedC, false)); len(added) > 0 {
		changes = append(changes, fmt.Sprintf("%d material/charge baru di Costing belum ada di BOM (%s).", len(added), staleText(added)))
	}
	if removed := savedM.filtered(materials, false).merged(savedC.filtered(charges, false)); len(removed) > 0 {
		changes = append(changes, fmt.Sprintf("%d material/charge sudah dihapus dari Costing tapi masih ada di BOM (%s).",
			len(removed), staleText(removed)))
	}

	// Rincian color / size / destinasi vs Breakdown Order SO saat ini.
	colorIDs, sizeIDs, destIDs := bomIDs(bd.Colors), bomIDs(bd.Sizes), bomIDs(bd.Dests)
	kept := savedM.filtered(materials, true)
	details := map[int64][]bomMaterialDetail{}
	if len(kept.keys) > 0 && schema.DetailReady {
		ids := []int64{}
		for _, item := range kept.values() {
			ids = append(ids, item.Saved.ID)
		}
		if details, err = bomDetailsOf(db, schema, ids); err != nil {
			return nil, err
		}
	}
	used := map[string]bool{}
	for _, own := range details {
		for _, detail := range own {
			used[fmt.Sprintf("%d|%d", valueOr(detail.ColorID, 0), valueOr(detail.SizeFromID, 0))] = true
		}
	}
	gone := func(id *int64, ids []int64) bool { return valueOr(id, 0) != 0 && !slices.Contains(ids, *id) }
	missing, orphan := []staleItem{}, []staleItem{}
	for _, item := range kept.values() {
		row := item.Saved
		rule := bomRules[0]
		if row.RuleBom != nil && slices.Contains(bomRules, *row.RuleBom) {
			rule = *row.RuleBom
		}
		own := details[row.ID]
		perDest := strings.HasSuffix(rule, "Per Destination")
		scopeDests := destIDs
		if valueOr(row.DestinationID, 0) != 0 && !perDest {
			scopeDests = []int64{*row.DestinationID}
		}
		destPart := func(dest int64) string {
			if perDest {
				return strconv.FormatInt(dest, 10)
			}
			return ""
		}
		have := map[string]bool{}
		for _, detail := range own {
			have[fmt.Sprintf("%s#%d|%d", destPart(valueOr(detail.DestinationsID, 0)), valueOr(detail.ColorID, 0),
				valueOr(detail.SizeFromID, 0))] = true
		}
		gap := false
		for _, dest := range scopeDests {
			for _, color := range colorIDs {
				for i, size := range sizeIDs {
					if bd.qtyAt(dest, color, i) > 0 && !used[fmt.Sprintf("%d|%d", color, size)] &&
						!have[fmt.Sprintf("%s#%d|%d", destPart(dest), color, size)] {
						gap = true
					}
				}
			}
		}
		if schema.DetailReady && gap {
			missing = append(missing, item)
		}
		badDest := gone(row.DestinationID, destIDs)
		badColorSize := false
		for _, detail := range own {
			badDest = badDest || gone(detail.DestinationsID, destIDs)
			badColorSize = badColorSize || gone(detail.ColorID, colorIDs) || gone(detail.SizeFromID, sizeIDs) ||
				gone(detail.SizeToID, sizeIDs)
		}
		if badColorSize || badDest {
			orphan = append(orphan, item)
		}
	}
	if len(missing) > 0 {
		changes = append(changes, fmt.Sprintf("%d material belum punya rincian untuk color/size di Sales Order saat ini (%s).",
			len(missing), staleText(missing)))
	}
	if len(orphan) > 0 {
		changes = append(changes, fmt.Sprintf("%d material punya rincian color/size/destinasi yang sudah tidak ada di Sales Order (%s).",
			len(orphan), staleText(orphan)))
	}

	// Costing atau qty SO diubah setelah BOM disimpan.
	since := bom.UpdatedAt
	if since == nil {
		since = bom.CreatedAt
	}
	if !phpFalsy(since) {
		edited := []staleItem{}
		for _, item := range materials.filtered(savedM, true).merged(charges.filtered(savedC, true)) {
			if !phpFalsy(item.UpdatedAt) && *item.UpdatedAt > *since {
				edited = append(edited, item)
			}
		}
		if len(edited) > 0 {
			changes = append(changes, "Cons / supplier / harga di Costing diubah setelah BOM disimpan ("+staleText(edited)+").")
		}
		before, err := bomSoQtyAt(db, lineID, since)
		if err != nil {
			return nil, err
		}
		now, err := bomSoQtyAt(db, lineID, nil)
		if err != nil {
			return nil, err
		}
		if !sameQty(before, now) {
			changes = append(changes, "Qty / PO / destinasi Sales Order WS ini diubah setelah BOM disimpan. Cek ulang qty material di BOM.")
		}
	}
	return changes, nil
}

// bomSoQtyAt = BomService::soQtyAt: qty PO per color|size|destinasi|negara sekarang (at nil) atau pada waktu at.
func bomSoQtyAt(db *gorm.DB, lineID int64, at *string) (map[string]int64, error) {
	alive := func(alias string) (string, []any) {
		if at == nil {
			return "(" + alias + ".cancel IS NULL OR " + alias + ".cancel != 'Y')", nil
		}
		return "(" + alias + ".created_at <= ? AND (" + alias + ".cancel IS NULL OR " + alias + ".cancel != 'Y' OR " +
			alias + ".updated_at > ?))", []any{*at, *at}
	}
	productionAlive, productionArgs := alive("p")
	poAlive, poArgs := alive("po")
	args := append(append([]any{lineID}, productionArgs...), poArgs...)
	var rows []struct {
		K   *string
		Qty *int64
	}
	if err := db.Raw(`SELECT
			CONCAT_WS('|', p.color_id, p.size_id, COALESCE(po.destination_id, ''), COALESCE(po.country_id, '')) AS k,
			SUM(po.qty) AS qty
		FROM so_production AS p INNER JOIN so_po AS po ON po.so_production_id = p.id
		WHERE p.so_line_id = ? AND `+productionAlive+` AND `+poAlive+`
		GROUP BY p.color_id, p.size_id, po.destination_id, po.country_id`, args...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	qty := map[string]int64{}
	for _, row := range rows {
		key := textOf(row.K)
		if value := valueOr(row.Qty, 0); value != 0 {
			qty[key] = value
		} else {
			delete(qty, key)
		}
	}
	return qty, nil
}

func sameQty(a, b map[string]int64) bool {
	if len(a) != len(b) {
		return false
	}
	for key, value := range a {
		if other, found := b[key]; !found || other != value {
			return false
		}
	}
	return true
}

// ===== Dokumen BOM (DocumentService::bom) dan tabelnya (bom/_table.blade.php)

// bomRecord adalah BOM yang dibuka.
type bomRecord struct {
	ID                      int64
	BomNo                   *string
	SoLineID                *int64
	GarmentAllowancePercent *float64
	UpdatedAt               *string
	CreatedAt               *string
}

// bomPrintLine adalah satu baris dokumen BOM sebelum dipecah per sel SO.
type bomPrintLine struct {
	Content            string
	Shell, Parts, Rule *string
	Color, Size        *string
	Item, Dest, Unit   *string
	UnitID             *int64
	Orig               int64
	Cons               *float64
	Req                float64
	Loss               *float64
	LossValue          float64
	Total              float64
	Supplier           *string
	Price              *float64
	PriceCosting       *float64
	Currency           string
	Value              float64
	Cells              []bomCell
}

// BomDetailOf adalah isi Detail BOM NDS untuk BOM id; nil bila BOM tidak ada / dibatalkan, worksheet-nya dibatalkan,
// atau skema BOM belum siap (NDS: 404).
func BomDetailOf(db *gorm.DB, id int64) (*BomDetail, error) {
	var boms []bomRecord
	if err := db.Raw(`SELECT id, bom_no, so_line_id, garment_allowance_percent,
			CAST(updated_at AS CHAR) AS updated_at, CAST(created_at AS CHAR) AS created_at
		FROM bom WHERE id = ? AND (cancel IS NULL OR cancel != 'Y')`, id).Scan(&boms).Error; err != nil {
		return nil, err
	}
	if len(boms) == 0 || boms[0].SoLineID == nil {
		return nil, nil
	}
	bom := boms[0]
	var lines []struct {
		ID           int64
		NoWs         *string
		CostingSetID *int64
		SalesOrderID *int64
	}
	if err := db.Raw(`SELECT id, no_ws, costing_set_id, sales_order_id FROM so_line
		WHERE id = ? AND (cancel IS NULL OR cancel != 'Y')`, *bom.SoLineID).Scan(&lines).Error; err != nil {
		return nil, err
	}
	schema, err := bomSchemaOf(db)
	if err != nil {
		return nil, err
	}
	if len(lines) == 0 || lines[0].SalesOrderID == nil || !schema.Ready {
		return nil, nil
	}
	line := lines[0]

	var salesOrders []struct {
		SoNo      *string
		CostingID *int64
	}
	if err := db.Raw(`SELECT so_no, costing_id FROM sales_orders WHERE id = ?`, *line.SalesOrderID).Scan(&salesOrders).Error; err != nil {
		return nil, err
	}
	if len(salesOrders) == 0 {
		return nil, nil
	}
	so := salesOrders[0]
	costingID := valueOr(so.CostingID, 0)
	var costings []struct {
		CostingNo  *string
		Style      *string
		PlannedQty *int64
		BuyerID    *int64
		BrandName  *string
		SeasonName *string
		UnitCode   *string
	}
	if err := db.Raw(`SELECT c.costing_no, c.style, c.planned_qty, c.buyer_id, br.brand_name, se.season_name, u.unit_code
		FROM
			costings AS c
			LEFT JOIN master_brands AS br ON br.id = c.brand_id
			LEFT JOIN master_seasons AS se ON se.id = c.season_id
			LEFT JOIN master_units AS u ON u.id = c.unit_id
		WHERE c.id = ?
		LIMIT 1`, costingID).Scan(&costings).Error; err != nil {
		return nil, err
	}
	if len(costings) == 0 {
		return nil, nil
	}
	costing := costings[0]

	header := BomDetailHeader{
		BomNo: dashText(bom.BomNo), CostingNo: dashText(costing.CostingNo), NoWs: dashText(line.NoWs),
		SoNo: dashText(so.SoNo), Brand: dashText(costing.BrandName), Season: dashText(costing.SeasonName),
		Style: dashText(costing.Style), PlannedQty: costing.PlannedQty, Unit: dashText(costing.UnitCode),
	}
	if valueOr(costing.BuyerID, 0) != 0 {
		var buyers []struct{ Name, Code, ShortName *string }
		if err := db.Raw(`SELECT name, code, short_name FROM master_partners WHERE id = ? LIMIT 1`, *costing.BuyerID).
			Scan(&buyers).Error; err != nil {
			return nil, err
		}
		if len(buyers) > 0 {
			header.Buyer = dashText(buyers[0].Name)
			header.BuyerCode = buyers[0].ShortName
			if phpFalsy(header.BuyerCode) {
				header.BuyerCode = buyers[0].Code
			}
			header.BuyerCode = dashText(header.BuyerCode)
		}
	}
	sets, err := costingSets(db, costingID)
	if err != nil {
		return nil, err
	}
	for _, set := range sets {
		if line.CostingSetID != nil && set.ID == *line.CostingSetID {
			header.ProductGroup, header.ProductItem = dashText(set.ProductGroupName), dashText(set.ProductItemName)
			header.ProductSet = dashText(set.SetType)
			break
		}
	}

	detail := &BomDetail{Header: header, StaleChanges: []string{}}
	if detail.Status, err = BomApproval.documentStatus(db, bom.ID); err != nil {
		return nil, err
	}
	if detail.Lock, err = BomApproval.lockState(db, bom.ID); err != nil {
		return nil, err
	}
	images, err := costingImageFiles(db, costingID)
	if err != nil {
		return nil, err
	}
	detail.ImageCount = len(images)

	bd, err := bomBreakdownOf(db, line.ID)
	if err != nil {
		return nil, err
	}
	if detail.Breakdown, err = bomOrderTable(db, line.ID, bd); err != nil {
		return nil, err
	}
	if detail.StaleChanges, err = bomStaleChanges(db, schema, bom, costingID, line.CostingSetID, line.ID, bd); err != nil {
		return nil, err
	}
	masters, err := bomMastersOf(db)
	if err != nil {
		return nil, err
	}
	saved, err := bomSavedMaterials(db, schema, bom.ID)
	if err != nil {
		return nil, err
	}
	materialRows, err := bomMaterialRowsOf(db, schema, costingID, line.CostingSetID, saved, bomIDs(bd.Sizes))
	if err != nil {
		return nil, err
	}
	chargeRows, err := bomChargeRowsOf(db, costingID, line.CostingSetID, bom.ID)
	if err != nil {
		return nil, err
	}
	cells, err := bomCellsOf(db, line.ID, bd)
	if err != nil {
		return nil, err
	}
	allow := floatOf(bom.GarmentAllowancePercent)
	detail.Sections, detail.TotalValue = bomSections(bd, masters, schema.DetailFull, allow, cells, materialRows, chargeRows)
	return detail, nil
}

// bomSections = DocumentService::bom (bagian, baris dan nilainya) lalu tabel tiap bagian seperti bom/_table.blade.php.
func bomSections(bd bomBreakdown, masters bomMasters, full bool, allow float64, cells []bomCell,
	materialRows []bomMaterialRow, chargeRows []bomChargeRow) ([]BomDetailSection, float64) {
	destNames, colorNames, sizeNames := bomNames(bd.Dests), bomNames(bd.Colors), bomNames(bd.Sizes)
	sizeIDs := bomIDs(bd.Sizes)
	label := func(names map[int64]string, id *int64) *string {
		if id == nil || *id == 0 {
			return nil
		}
		if name, found := names[*id]; found {
			return &name
		}
		return nil
	}
	isLot := func(unit *int64) bool {
		if unit == nil {
			return false
		}
		return strings.ToUpper(masters.Units[*unit]) == "LOT"
	}
	makeLine := func(content string, shell, parts, rule *string, pc *float64, cur string, values bomValues, orig int64,
		color, size *string, charge bool) bomPrintLine {
		if !charge && allow > 0 {
			orig = int64(math.Ceil(float64(orig) * (1 + allow/100)))
		}
		cons := floatOf(values.Cons)
		loss := 0.0
		if !charge {
			loss = floatOf(values.Loss)
		}
		req := float64(orig) * cons
		if isLot(values.Unit) {
			req = cons
		}
		total := req
		if !charge {
			total = math.Ceil(req * (1 + loss/100))
		}
		line := bomPrintLine{
			Content: content, Shell: shell, Parts: parts, Color: color, Size: size,
			Item: label(masters.Items, values.Item), Dest: label(destNames, values.Dest), Orig: orig, Cons: values.Cons,
			Unit: label(masters.Units, values.Unit), UnitID: values.Unit, Req: req, LossValue: req * loss / 100,
			Total: total, Supplier: label(masters.Suppliers, values.Sup), Price: values.Price, PriceCosting: pc,
			Currency: cur, Value: total * floatOf(values.Price),
		}
		if !charge {
			line.Rule, line.Loss = rule, &loss
		}
		return line
	}
	// eachQty: qty SO per sel ke rincian terakhir yang cocok (best), atau ke baris induk (-1).
	eachQty := func(subs []bomSub, baseDest *int64, perDest bool, add func(best int, cell bomCell)) {
		for _, cell := range cells {
			best := -1
			for k, sub := range subs {
				if perDest && sub.Dest != nil && *sub.Dest != cell.Dest {
					continue
				}
				if sub.Color != nil && *sub.Color != cell.Color {
					continue
				}
				if sub.Sfrom != nil {
					from := slices.Index(sizeIDs, *sub.Sfrom)
					to := -1
					if sub.Sto != nil {
						to = slices.Index(sizeIDs, *sub.Sto)
					}
					if from < 0 || to < 0 || cell.SizeIndex < from || cell.SizeIndex > to {
						continue
					}
				}
				best = k
			}
			dest := baseDest
			if best >= 0 && full && subs[best].Dest != nil {
				dest = subs[best].Dest
			}
			if dest != nil && *dest != 0 && *dest != cell.Dest {
				continue
			}
			add(best, cell)
		}
	}

	type section struct {
		label  string
		charge bool
		items  [][]bomPrintLine
		value  float64
	}
	sections := map[string]*section{}
	for _, tab := range bomTabs {
		sections[tab[0]] = &section{label: tab[1], charge: tab[0] == "MFG" || tab[0] == "OTH"}
	}
	for _, r := range materialRows {
		subs := []bomSub{}
		if r.Rule != bomRules[0] {
			subs = r.Subs
		}
		origs, byCell := make([]int64, len(subs)), make([][]bomCell, len(subs))
		baseOrig, baseCells := int64(0), []bomCell{}
		eachQty(subs, r.Dest, strings.HasSuffix(r.Rule, "Per Destination"), func(best int, cell bomCell) {
			if best < 0 {
				baseOrig += cell.Qty
				baseCells = append(baseCells, cell)
				return
			}
			origs[best] += cell.Qty
			byCell[best] = append(byCell[best], cell)
		})
		shell, parts, rule := pointer(r.Shell), pointer(r.Parts), pointer(r.Rule)
		lines := []bomPrintLine{}
		if len(subs) == 0 {
			line := makeLine(r.Content, shell, parts, rule, r.Pc, r.Cur, r.bomValues, baseOrig, nil, nil, false)
			line.Cells = baseCells
			lines = append(lines, line)
		}
		for k, sub := range subs {
			values := sub.bomValues
			if !full {
				// Tanpa kolom lengkap di rincian, selain item & cons ikut baris induk.
				values = r.bomValues
				values.Item, values.Cons = sub.Item, sub.Cons
			}
			var size *string
			if sub.Sfrom != nil {
				if sub.Sto != nil && *sub.Sfrom == *sub.Sto {
					size = label(sizeNames, sub.Sfrom)
				} else {
					size = pointer(textOf(label(sizeNames, sub.Sfrom)) + " - " + textOf(label(sizeNames, sub.Sto)))
				}
			}
			line := makeLine(r.Content, shell, parts, rule, r.Pc, r.Cur, values, origs[k], label(colorNames, sub.Color), size, false)
			line.Cells = byCell[k]
			if line.Cells == nil {
				line.Cells = []bomCell{}
			}
			lines = append(lines, line)
		}
		// Qty SO yang tidak tercakup rincian dicetak di baris induk.
		if len(subs) > 0 && baseOrig > 0 {
			line := makeLine(r.Content, shell, parts, rule, r.Pc, r.Cur, r.bomValues, baseOrig, nil, nil, false)
			line.Cells = baseCells
			lines = append(lines, line)
		}
		// Total Qty Req = jumlah pembulatan ke atas per sel.
		for i := range lines {
			if isLot(lines[i].UnitID) || len(lines[i].Cells) == 0 {
				continue
			}
			total := 0.0
			for _, cell := range lines[i].Cells {
				qty := float64(cell.Qty)
				if allow > 0 {
					qty = math.Ceil(float64(cell.Qty) * (1 + allow/100))
				}
				total += math.Ceil(phpRound(qty*floatOf(lines[i].Cons)*(1+floatOf(lines[i].Loss)/100), 6))
			}
			lines[i].Total = total
			lines[i].Value = total * floatOf(lines[i].Price)
		}
		sections[r.Tab].items = append(sections[r.Tab].items, lines)
	}
	allQty := int64(0)
	eachQty(nil, nil, false, func(_ int, cell bomCell) { allQty += cell.Qty })
	for _, c := range chargeRows {
		line := makeLine(c.Content, nil, nil, nil, c.Pc, c.Cur, c.bomValues, allQty, nil, nil, true)
		sections[c.Tab].items = append(sections[c.Tab].items, []bomPrintLine{line})
	}

	result, totalValue := []BomDetailSection{}, 0.0
	for _, tab := range bomTabs {
		s := sections[tab[0]]
		if len(s.items) == 0 {
			continue
		}
		for _, lines := range s.items {
			for _, line := range lines {
				s.value += line.Value
			}
		}
		totalValue += s.value
		result = append(result, BomDetailSection{Label: s.label, Charge: s.charge, Value: s.value,
			Rows: bomTableRows(s.items, s.charge, allow)})
	}
	return result, totalValue
}

// bomTableRows = bom/_table.blade.php: material dipecah satu baris per sel SO (kecuali unit LOT), urut seperti SO,
// sel sama atas-bawah digabung (rowspan).
func bomTableRows(items [][]bomPrintLine, charge bool, allow float64) []BomDetailRow {
	type flatRow struct {
		BomDetailRow
		no    int
		first bool
	}
	flat := []flatRow{}
	for no, lines := range items {
		type orderedRow struct {
			row BomDetailRow
			ord int
		}
		rows := []orderedRow{}
		for _, l := range lines {
			cells := []*bomCell{nil}
			if !charge && strings.ToUpper(textOf(l.Unit)) != "LOT" && len(l.Cells) > 0 {
				cells = []*bomCell{}
				for i := range l.Cells {
					cells = append(cells, &l.Cells[i])
				}
			}
			for _, cell := range cells {
				row := BomDetailRow{
					Content: l.Content, Shell: l.Shell, Parts: l.Parts, Rule: l.Rule, Color: l.Color, Size: l.Size,
					Item: l.Item, Destination: l.Dest, Orig: pointer(l.Orig), Cons: l.Cons, Unit: l.Unit,
					Req: pointer(l.Req), Loss: l.Loss, LossValue: pointer(l.LossValue), Total: l.Total,
					Supplier: l.Supplier, Price: l.Price, PriceCosting: l.PriceCosting, Currency: l.Currency, Value: l.Value,
				}
				ord := math.MaxInt
				if cell != nil {
					orig := cell.Qty
					if allow > 0 {
						orig = int64(math.Ceil(float64(cell.Qty) * (1 + allow/100)))
					}
					req := float64(orig) * floatOf(l.Cons)
					lossValue := req * floatOf(l.Loss) / 100
					total := math.Ceil(phpRound(req+lossValue, 6))
					row.Color, row.Size, row.Destination = pointer(cell.ColorName), pointer(cell.SizeName), pointer(cell.DestName)
					row.Orig, row.Req, row.LossValue, row.Total = pointer(orig), pointer(req), pointer(lossValue), total
					row.Value = total * floatOf(l.Price)
					ord = cell.Ord
				}
				rows = append(rows, orderedRow{row: row, ord: ord})
			}
		}
		slices.SortStableFunc(rows, func(a, b orderedRow) int { return cmp.Compare(a.ord, b.ord) })
		for i, row := range rows {
			flat = append(flat, flatRow{BomDetailRow: row.row, no: no, first: i == 0})
		}
	}

	result := make([]BomDetailRow, len(flat))
	if charge {
		for i, row := range flat {
			result[i] = BomDetailRow{
				No: row.no + 1, Content: row.Content, ContentSpan: 1, RuleSpan: 1, ColorSpan: 1, ItemSpan: 1,
				Item: dashText(row.Item), Cons: row.Cons, Unit: dashText(row.Unit), Total: row.Total,
				Supplier: dashText(row.Supplier), Price: row.Price, PriceCosting: row.PriceCosting,
				Currency: row.Currency, Value: row.Value,
			}
		}
		return result
	}
	// Rowspan: NO + CONTENT per content, SHELL / RULE per item BOM, COLOR per item BOM + color, ITEM per content + item.
	spans := func(key func(row flatRow) string) []int {
		result := make([]int, len(flat))
		for i := 0; i < len(flat); {
			j := i + 1
			for j < len(flat) && key(flat[j]) == key(flat[i]) {
				j++
			}
			result[i] = j - i
			i = j
		}
		return result
	}
	contentSpans := spans(func(row flatRow) string { return row.Content })
	ruleSpans := spans(func(row flatRow) string { return strconv.Itoa(row.no) })
	colorSpans := spans(func(row flatRow) string { return strconv.Itoa(row.no) + "|" + textOf(row.Color) })
	itemSpans := spans(func(row flatRow) string { return row.Content + "|" + textOf(row.Item) })
	number := 0
	for i, row := range flat {
		if contentSpans[i] > 0 {
			number++
		}
		result[i] = row.BomDetailRow
		result[i].No = number
		result[i].ContentSpan, result[i].RuleSpan = contentSpans[i], ruleSpans[i]
		result[i].ColorSpan, result[i].ItemSpan = colorSpans[i], itemSpans[i]
		result[i].Shell, result[i].Parts = dashText(row.Shell), elvisText(row.Parts)
		result[i].Item, result[i].Unit, result[i].Supplier = dashText(row.Item), dashText(row.Unit), dashText(row.Supplier)
	}
	return result
}
