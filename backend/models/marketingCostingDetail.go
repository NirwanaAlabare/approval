package models

import (
	"cmp"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"

	"gorm.io/gorm"
)

// Detail Costing = data halaman Detail Costing NDS (marketing/costing/detail.blade.php), dihitung ulang di sini:
// CostingService::pageData(id, viewOnly) (costingForView, costingSets, details, pictures, cmPriceUsd, soInfo,
// productItemOptions, formOptions season / currency, ApprovalService::state) ditambah semua perhitungan @php di blade
// (Qty BOM, Value, %, total, G&A, Total Cost, Confirm Price, Balance Other Cost, VAT, Profit).

// costingCategories adalah tabel kategori Detail Costing NDS, urut tampil; Other Cost punya tabel sendiri.
var costingCategories = []string{"Fabric", "Accessories Sewing", "Accessories Packing", "Manufacturing"}

// Kategori material = kata kunci nama grup content (dicek berurutan, yang cocok terakhir dipakai); kategori charge =
// kode grup (NDS: CostingService::MATERIAL_CATEGORIES / CHARGE_GROUPS).
var costingMaterialCategories = [][2]string{
	{"Fabric", "FABRIC"}, {"Accessories Sewing", "SEWING"}, {"Accessories Packing", "PACKING"},
}
var costingChargeCategories = map[string]string{"M": "Manufacturing", "OC": "Other Cost"}

// Urutan set di Costing: TOP lalu BOTTOM (NDS: CostingService::SET_ORDER).
var costingSetOrder = map[string]int{"TOP": 1, "BOTTOM": 2}

type CostingDetail struct {
	Costing CostingDetailHeader `json:"costing"`
	// Jumlah gambar aktif; gambarnya lewat /approval/costings/{id}/images/{index}.
	ImageCount int                     `json:"image_count"`
	Categories []CostingDetailCategory `json:"categories"`
	OtherCost  CostingOtherCost        `json:"other_cost"`
	Summary    CostingDetailSummary    `json:"summary"`
}

// CostingDetailHeader: teks null = NDS menampilkan "-".
type CostingDetailHeader struct {
	ID     int64  `json:"id"`
	Number string `json:"number"`
	// Status sama dengan daftar Approval Center: awaiting, return, cancel, approved, unlocked.
	Status string `json:"status"`
	// Label status di judul Detail NDS: APPROVED, RETURNED, CANCELLED, AWAITING.
	StatusText  string  `json:"status_text"`
	CostingDate *string `json:"costing_date"`
	BuyerName   *string `json:"buyer_name"`
	BuyerCode   *string `json:"buyer_code"`
	Brand       *string `json:"brand"`
	Style       *string `json:"style"`
	// "kode - nama" dari master season aktif.
	Season *string `json:"season"`
	// Nama set (TOP + BOTTOM).
	ProductType *string `json:"product_type"`
	// Kode unit; PCS bila kosong.
	Unit         string               `json:"unit"`
	ProductItems []CostingProductItem `json:"product_items"`
	// Ditampilkan bila product_items kosong.
	ProductItemName *string            `json:"product_item_name"`
	MarketingOrder  *string            `json:"marketing_order"`
	Notes           *string            `json:"notes"`
	Currency        *string            `json:"currency"`
	RateToIdr       float64            `json:"rate_to_idr"`
	RateFromIdr     float64            `json:"rate_from_idr"`
	CmPriceUsd      float64            `json:"cm_price_usd"`
	QtyPlanned      float64            `json:"qty_planned"`
	Smv             float64            `json:"smv"`
	VatPercent      float64            `json:"vat_percent"`
	GaPercent       float64            `json:"ga_percent"`
	SalesOrder      *CostingSalesOrder `json:"sales_order"`
	Lock            MarketingLock      `json:"lock"`
}

// CostingProductItem adalah chip Product Items: nama tanpa "(...)" di akhir, dan set-nya (TOP / BOTTOM) bila ada.
type CostingProductItem struct {
	Name string  `json:"name"`
	Set  *string `json:"set"`
}

// CostingSalesOrder adalah SO terakhir Costing ini.
type CostingSalesOrder struct {
	ID   int64   `json:"id"`
	SoNo *string `json:"so_no"`
}

type CostingDetailCategory struct {
	Name  string                 `json:"name"`
	Rows  []CostingDetailRow     `json:"rows"`
	Total CostingDetailCatTotals `json:"total"`
}

// CostingDetailRow adalah satu baris tabel kategori; teks null = NDS menampilkan "-" (Set dicetak apa adanya, bisa kosong).
type CostingDetailRow struct {
	No          int     `json:"no"`
	Content     *string `json:"content"`
	Set         *string `json:"set"`
	Description *string `json:"description"`
	Supplier    *string `json:"supplier"`
	Currency    *string `json:"currency"`
	Price       float64 `json:"price"`
	PriceIdr    float64 `json:"price_idr"`
	PriceUsd    float64 `json:"price_usd"`
	Cons        float64 `json:"cons"`
	Unit        *string `json:"unit"`
	Allowance   float64 `json:"allowance"`
	ValueIdr    float64 `json:"value_idr"`
	ValueUsd    float64 `json:"value_usd"`
	Percent     float64 `json:"percent"`
	QtyBom      int64   `json:"qty_bom"`
	Value       float64 `json:"value"`
}

type CostingDetailCatTotals struct {
	ValueIdr float64 `json:"value_idr"`
	ValueUsd float64 `json:"value_usd"`
	QtyBom   int64   `json:"qty_bom"`
	Value    float64 `json:"value"`
}

type CostingOtherCost struct {
	Rows  []CostingOtherCostRow `json:"rows"`
	Total CostingValueShare     `json:"total"`
	Ga    CostingValueShare     `json:"ga"`
}

// CostingOtherCostRow: Description = item_desc, yang di tabel Other Cost NDS ada di kolom berjudul "Cons".
type CostingOtherCostRow struct {
	No          int     `json:"no"`
	Content     *string `json:"content"`
	Set         *string `json:"set"`
	Description *string `json:"description"`
	Unit        *string `json:"unit"`
	Allowance   float64 `json:"allowance"`
	ValueIdr    float64 `json:"value_idr"`
	ValueUsd    float64 `json:"value_usd"`
	Percent     float64 `json:"percent"`
}

type CostingValueShare struct {
	ValueIdr float64 `json:"value_idr"`
	ValueUsd float64 `json:"value_usd"`
	Percent  float64 `json:"percent"`
}

type CostingDetailSummary struct {
	TotalCostIdr    float64 `json:"total_cost_idr"`
	TotalCostUsd    float64 `json:"total_cost_usd"`
	BalanceOtherIdr float64 `json:"balance_other_idr"`
	BalanceOtherUsd float64 `json:"balance_other_usd"`
	VatPercent      float64 `json:"vat_percent"`
	VatIdr          float64 `json:"vat_idr"`
	VatUsd          float64 `json:"vat_usd"`
	ProfitIdr       float64 `json:"profit_idr"`
	ProfitUsd       float64 `json:"profit_usd"`
	ProfitPercent   float64 `json:"profit_percent"`
	// Confirm Price dalam currency Costing: USD (4 desimal) atau selain itu IDR (2 desimal).
	ConfirmPrice    float64 `json:"confirm_price"`
	ConfirmCurrency string  `json:"confirm_currency"`
}

// costingSet adalah set Costing (NDS: CostingService::costingSets); SetType = TOP / BOTTOM, atau nama item bila tipe
// itu dobel atau kosong.
type costingSet struct {
	ID               int64
	ProductItemID    *int64
	ProductItemName  *string
	ProductSet       *string
	ProductGroupName *string
	SetType          *string `gorm:"-"`
}

func costingSets(db *gorm.DB, costingID int64) ([]costingSet, error) {
	var sets []costingSet
	if err := db.Raw(`SELECT
			s.id, s.product_item_id, p.product_item_name, p.product_set, g.product_group_name
		FROM
			costing_set s
			LEFT JOIN master_product_items p ON p.id = s.product_item_id
			LEFT JOIN master_product_group g ON g.id = p.product_group_id
		WHERE s.costing_id = ? AND (s.cancel IS NULL OR s.cancel != 'Y')
		ORDER BY s.id`, costingID).Scan(&sets).Error; err != nil {
		return nil, err
	}
	label := func(set costingSet) string { return strings.ToUpper(phpTrim(textOf(set.ProductSet))) }
	order := func(set costingSet) int {
		if position, found := costingSetOrder[label(set)]; found {
			return position
		}
		return math.MaxInt
	}
	// TOP lebih dulu, walaupun item BOTTOM ditambahkan lebih awal.
	slices.SortStableFunc(sets, func(a, b costingSet) int { return cmp.Compare(order(a), order(b)) })
	counts := map[string]int{}
	for _, set := range sets {
		counts[label(set)]++
	}
	for i := range sets {
		if name := label(sets[i]); name != "" && counts[name] == 1 {
			sets[i].SetType = &name
		} else {
			sets[i].SetType = sets[i].ProductItemName
		}
	}
	return sets, nil
}

// cmtContentID adalah content CMT grup Manufacturing (NDS: CostingService::cmtContentId).
func cmtContentID(db *gorm.DB) (*int64, error) {
	var ids []int64
	err := db.Raw(`SELECT m.id FROM master_contents m JOIN master_group g ON g.id = m.group_id
		WHERE g.group_code = ? AND m.content_code = ? AND (m.cancel IS NULL OR m.cancel = 'N')
		LIMIT 1`, "M", "CMT").Scan(&ids).Error
	if err != nil || len(ids) == 0 || ids[0] == 0 {
		return nil, err
	}
	return &ids[0], nil
}

// costingDetailLine adalah baris detail Costing setelah fillDetailRow + collectCostingDetail NDS.
type costingDetailLine struct {
	ID           int64
	ContentID    *int64
	CostingSetID *int64
	ContentCode  *string
	ContentName  *string
	GroupName    *string
	GroupCode    *string
	Description  *string
	NamaSupplier *string
	UnitCode     *string
	CurrencyCode *string
	RawPrice     *float64 `gorm:"column:price"`
	PriceIdr     *float64
	PriceUsd     *float64
	RawCons      *float64 `gorm:"column:cons"`
	RawAllowance *float64 `gorm:"column:allowance_percent"`
	RawValueIdr  *float64 `gorm:"column:value_idr"`
	RawValueUsd  *float64 `gorm:"column:value_usd"`

	Name                                                   string  `gorm:"-"`
	NamaSet                                                string  `gorm:"-"`
	Price, PricePxIdr, PricePxUsd, Cons, Allowance, ValIdr float64 `gorm:"-"`
	ValUsd                                                 float64 `gorm:"-"`
}

// fill = CostingService::fillDetailRow + collectCostingDetail.
func (line *costingDetailLine) fill(name string, rateToIdr float64) {
	line.Name = strings.ToUpper(name)
	line.Price = floatOf(line.RawPrice)
	isUsd := strings.ToUpper(textOf(line.CurrencyCode)) == "USD"
	switch {
	case line.PriceIdr != nil:
		line.PricePxIdr = *line.PriceIdr
	case isUsd:
		line.PricePxIdr = line.Price * rateToIdr
	default:
		line.PricePxIdr = line.Price
	}
	switch {
	case line.PriceUsd != nil:
		line.PricePxUsd = *line.PriceUsd
	case isUsd:
		line.PricePxUsd = line.Price
	case rateToIdr > 0:
		line.PricePxUsd = line.Price / rateToIdr
	}
	line.Cons = floatOf(line.RawCons)
	line.Allowance = floatOf(line.RawAllowance)
	line.ValIdr = line.Cons * line.PricePxIdr
	if line.RawValueIdr != nil {
		line.ValIdr = *line.RawValueIdr
	}
	line.ValUsd = line.Cons * line.PricePxUsd
	if line.RawValueUsd != nil {
		line.ValUsd = *line.RawValueUsd
	}
}

// costingDetails = CostingService::details: baris per kategori, urut CMT dulu, lalu per content (urutan input), set,
// id.
func costingDetails(db *gorm.DB, costingID int64, rateToIdr float64, sets []costingSet) (map[string][]costingDetailLine, error) {
	setNames := map[int64]string{}
	setOrder := map[int64]int{}
	for i, set := range sets {
		setNames[set.ID] = textOf(set.SetType)
		setOrder[set.ID] = i
	}
	details := map[string][]costingDetailLine{}
	nameOfSet := func(id *int64) string {
		if id == nil {
			return ""
		}
		return setNames[*id]
	}

	var materials []costingDetailLine
	if err := db.Raw(`SELECT
			d.id, d.content_id, d.costing_set_id, d.description, d.cons, d.allowance_percent, d.price, d.price_idr,
			d.price_usd, d.value_idr, d.value_usd, m.content_code, m.content_name, g.group_name,
			s.name AS nama_supplier, u.unit_code, cu.currency_code
		FROM
			costing_materials d
			LEFT JOIN master_contents m ON m.id = d.content_id
			LEFT JOIN master_group g ON g.id = m.group_id
			LEFT JOIN master_partners s ON s.id = d.supplier_id
			LEFT JOIN master_units u ON u.id = d.unit_id
			LEFT JOIN master_currencies cu ON cu.id = d.currency_id
		WHERE (d.cancel IS NULL OR d.cancel != 'Y') AND d.costing_id = ?
		ORDER BY d.id`, costingID).Scan(&materials).Error; err != nil {
		return nil, err
	}
	for _, row := range materials {
		category := ""
		for _, pair := range costingMaterialCategories {
			if strings.Contains(strings.ToUpper(textOf(row.GroupName)), pair[1]) {
				category = pair[0]
			}
		}
		if category == "" {
			continue
		}
		row.fill(phpTrim(textOf(row.ContentCode)+" "+textOf(row.ContentName)), rateToIdr)
		row.NamaSet = nameOfSet(row.CostingSetID)
		details[category] = append(details[category], row)
	}

	var charges []costingDetailLine
	if err := db.Raw(`SELECT
			d.id, d.content_id, d.costing_set_id, d.description, d.cons, d.allowance_percent, d.price, d.price_idr,
			d.price_usd, d.value_idr, d.value_usd, m.content_name, g.group_code, s.name AS nama_supplier, u.unit_code,
			cu.currency_code
		FROM
			costing_charges d
			LEFT JOIN master_contents m ON m.id = d.content_id
			LEFT JOIN master_group g ON g.id = m.group_id
			LEFT JOIN master_partners s ON s.id = d.supplier_id
			LEFT JOIN master_units u ON u.id = d.unit_id
			LEFT JOIN master_currencies cu ON cu.id = d.currency_id
		WHERE (d.cancel IS NULL OR d.cancel != 'Y') AND d.costing_id = ?
		ORDER BY d.id`, costingID).Scan(&charges).Error; err != nil {
		return nil, err
	}
	for _, row := range charges {
		category, found := costingChargeCategories[textOf(row.GroupCode)]
		if !found || row.GroupCode == nil {
			continue
		}
		row.fill(phpTrim(textOf(row.ContentName)), rateToIdr)
		row.NamaSet = nameOfSet(row.CostingSetID)
		details[category] = append(details[category], row)
	}

	cmtID, err := cmtContentID(db)
	if err != nil {
		return nil, err
	}
	for category, rows := range details {
		// Content tanpa id dikelompokkan jadi satu (kunci kosong PHP).
		contentKey := func(row costingDetailLine) string {
			if row.ContentID == nil {
				return ""
			}
			return fmt.Sprint(*row.ContentID)
		}
		firstID := map[string]int64{}
		for _, row := range rows {
			key := contentKey(row)
			if first, found := firstID[key]; !found || row.ID < first {
				firstID[key] = row.ID
			}
		}
		sortKey := func(row costingDetailLine) string {
			cmt := 1
			if row.ContentID != nil && cmtID != nil && *row.ContentID == *cmtID {
				cmt = 0
			}
			position := 999
			if row.CostingSetID != nil {
				if found, ok := setOrder[*row.CostingSetID]; ok {
					position = found
				}
			}
			return fmt.Sprintf("%d|%012d|%05d|%012d", cmt, firstID[contentKey(row)], position, row.ID)
		}
		slices.SortStableFunc(rows, func(a, b costingDetailLine) int { return strings.Compare(sortKey(a), sortKey(b)) })
		details[category] = rows
	}
	return details, nil
}

// Nama item tanpa "(...)" di akhir, seperti chip Product Items NDS.
var productItemSuffix = regexp.MustCompile(`\s*\([^()]*\)$`)

// CostingDetailOf adalah isi Detail Costing NDS untuk Costing id; nil bila tidak ada.
func CostingDetailOf(db *gorm.DB, id int64) (*CostingDetail, error) {
	var costings []struct {
		ID            int64
		CostingNo     *string
		CostingDate   *string
		Style         *string
		PlannedQty    *float64
		CurrencyID    *int64
		SeasonID      *int64
		RateUsdIdr    *float64
		RateIdrUsd    *float64
		Smv           *float64
		GaPercent     *float64
		VatPercent    *float64
		Notes         *string
		Approval      *string
		BuyerName     *string
		BuyerShort    *string
		BuyerFullCode *string
		BrandName     *string
		UnitCode      *string
		OfficeName    *string
	}
	if err := db.Raw(`SELECT
			c.id, c.costing_no, DATE_FORMAT(c.costing_date, '%Y-%m-%d') AS costing_date, c.style, c.planned_qty,
			c.currency_id, c.season_id, c.rate_usd_idr, c.rate_idr_usd, c.smv, c.ga_percent, c.vat_percent, c.notes,
			c.approval, b.name AS buyer_name, b.short_name AS buyer_short, b.code AS buyer_full_code, br.brand_name,
			u.unit_code, o.office_name
		FROM
			costings c
			LEFT JOIN master_partners b ON b.id = c.buyer_id
			LEFT JOIN master_brands br ON br.id = c.brand_id
			LEFT JOIN master_units u ON u.id = c.unit_id
			LEFT JOIN master_marketing_office o ON o.id = c.marketing_office_id
		WHERE c.id = ?
		LIMIT 1`, id).Scan(&costings).Error; err != nil {
		return nil, err
	}
	if len(costings) == 0 {
		return nil, nil
	}
	c := costings[0]

	header := CostingDetailHeader{
		ID: c.ID, Number: textOf(c.CostingNo), CostingDate: c.CostingDate,
		BuyerName: elvisText(c.BuyerName), Brand: elvisText(c.BrandName), Style: elvisText(c.Style),
		MarketingOrder: elvisText(c.OfficeName), Notes: elvisText(c.Notes),
		Unit:        "PCS",
		RateToIdr:   floatOf(c.RateUsdIdr),
		RateFromIdr: floatOf(c.RateIdrUsd),
		QtyPlanned:  floatOf(c.PlannedQty),
		Smv:         floatOf(c.Smv),
		VatPercent:  floatOf(c.VatPercent),
		GaPercent:   3,
	}
	if !phpFalsy(c.UnitCode) {
		header.Unit = *c.UnitCode
	}
	if c.GaPercent != nil {
		header.GaPercent = *c.GaPercent
	}
	header.BuyerCode = c.BuyerShort
	if phpFalsy(c.BuyerShort) {
		header.BuyerCode = c.BuyerFullCode
	}
	header.BuyerCode = elvisText(header.BuyerCode)
	switch strings.ToUpper(textOf(c.Approval)) {
	case "Y", "A":
		header.StatusText = "APPROVED"
	case "R":
		header.StatusText = "RETURNED"
	case "C":
		header.StatusText = "CANCELLED"
	default:
		header.StatusText = "AWAITING"
	}
	var err error
	if header.Status, err = CostingApproval.documentStatus(db, id); err != nil {
		return nil, err
	}
	if header.Lock, err = CostingApproval.lockState(db, id); err != nil {
		return nil, err
	}

	// Season dan currency dari pilihan form (master aktif), seperti blade.
	if c.SeasonID != nil {
		var seasons []struct{ SeasonCode, SeasonName *string }
		if err := db.Raw(`SELECT season_code, season_name FROM master_seasons
			WHERE (cancel IS NULL OR cancel = 'N') AND id = ?`, *c.SeasonID).Scan(&seasons).Error; err != nil {
			return nil, err
		}
		if len(seasons) > 0 {
			header.Season = pointer(phpTrim(textOf(seasons[0].SeasonCode) + " - " + textOf(seasons[0].SeasonName)))
		}
	}
	currencyCode := ""
	if c.CurrencyID != nil {
		var currencies []struct{ CurrencyCode *string }
		if err := db.Raw(`SELECT currency_code FROM master_currencies WHERE (cancel IS NULL OR cancel = 'N') AND id = ?`,
			*c.CurrencyID).Scan(&currencies).Error; err != nil {
			return nil, err
		}
		if len(currencies) > 0 {
			header.Currency = currencies[0].CurrencyCode
			currencyCode = textOf(currencies[0].CurrencyCode)
		}
	}

	sets, err := costingSets(db, id)
	if err != nil {
		return nil, err
	}
	typeNames, itemNames, itemIDs := []string{}, []string{}, []int64{}
	for _, set := range sets {
		if !phpFalsy(set.SetType) {
			typeNames = append(typeNames, strings.ToUpper(*set.SetType))
		}
		itemNames = append(itemNames, textOf(set.ProductItemName))
		if set.ProductItemID != nil {
			itemIDs = append(itemIDs, *set.ProductItemID)
		} else {
			itemIDs = append(itemIDs, 0)
		}
	}
	header.ProductType = elvisText(pointer(strings.Join(typeNames, " + ")))
	header.ProductItemName = elvisText(pointer(strings.Join(itemNames, ", ")))

	// productItemOptions(keep = item set Costing), disaring yang terpilih, urut nama.
	header.ProductItems = []CostingProductItem{}
	if len(itemIDs) > 0 {
		var items []struct {
			ID              int64
			ProductItemName *string
			ProductSet      *string
		}
		if err := db.Raw(`SELECT id, product_item_name, product_set FROM master_product_items
			WHERE (((cancel IS NULL OR cancel = 'N') AND product_set IS NOT NULL AND product_set != '') OR id IN ?)
				AND id IN ?
			ORDER BY product_item_name`, itemIDs, itemIDs).Scan(&items).Error; err != nil {
			return nil, err
		}
		for _, item := range items {
			chip := CostingProductItem{Name: productItemSuffix.ReplaceAllString(textOf(item.ProductItemName), "")}
			if item.ProductSet != nil {
				chip.Set = elvisText(pointer(strings.ToUpper(phpTrim(*item.ProductSet))))
			}
			header.ProductItems = append(header.ProductItems, chip)
		}
	}

	if err := db.Raw(`SELECT COALESCE(SUM(value_usd), 0) FROM costing_charges
		WHERE costing_id = ? AND content_id = (
			SELECT m.id FROM master_contents m JOIN master_group g ON g.id = m.group_id
			WHERE g.group_code = 'M' AND m.content_code = 'CMT' AND (m.cancel IS NULL OR m.cancel = 'N') LIMIT 1
		) AND (cancel IS NULL OR cancel != 'Y')`, id).Scan(&header.CmPriceUsd).Error; err != nil {
		return nil, err
	}
	var salesOrders []CostingSalesOrder
	if err := db.Raw(`SELECT id, so_no FROM sales_orders WHERE costing_id = ? ORDER BY id DESC LIMIT 1`, id).
		Scan(&salesOrders).Error; err != nil {
		return nil, err
	}
	if len(salesOrders) > 0 {
		header.SalesOrder = &salesOrders[0]
	}

	detail := &CostingDetail{Costing: header}
	images, err := costingImageFiles(db, id)
	if err != nil {
		return nil, err
	}
	detail.ImageCount = len(images)

	rateToIdr := header.RateToIdr
	details, err := costingDetails(db, id, rateToIdr, sets)
	if err != nil {
		return nil, err
	}
	calculateCostingDetail(detail, details, currencyCode)
	return detail, nil
}

// calculateCostingDetail = blok @php detail.blade.php: urutan penjumlahan sama dengan NDS supaya hasil float sama.
func calculateCostingDetail(detail *CostingDetail, details map[string][]costingDetailLine, currencyCode string) {
	header := detail.Costing
	rateToIdr := header.RateToIdr
	orderQty := header.QtyPlanned
	qtyBom := func(line costingDetailLine) int64 {
		allowance := math.Max(0, line.Allowance)
		return int64(math.Ceil((1 + (allowance / 100)) * orderQty * line.Cons))
	}

	costingIdr := 0.0
	for _, category := range costingCategories {
		for _, line := range details[category] {
			costingIdr += line.ValIdr
		}
	}
	otherIdr, otherUsd, overheadAllowance := 0.0, 0.0, 0.0
	for _, line := range details["Other Cost"] {
		otherIdr += line.ValIdr
		otherUsd += line.ValUsd
		if strings.Contains(strings.ToUpper(line.Name), "OVERHEAD") {
			overheadAllowance = line.Allowance
		}
	}
	gaPercent := header.GaPercent
	baseCostIdr := costingIdr + otherIdr
	gaIdr := baseCostIdr * (gaPercent / 100)
	totalCostIdr := baseCostIdr + gaIdr
	totalCostUsd := 0.0
	if rateToIdr > 0 {
		totalCostUsd = totalCostIdr / rateToIdr
	}
	confirmIsUsd := strings.ToUpper(currencyCode) == "USD"
	confirmPrice, confirmPriceIdr, confirmCurrency := phpRound(totalCostIdr, 2), 0.0, "IDR"
	if confirmIsUsd {
		confirmPrice, confirmCurrency = phpRound(totalCostUsd, 4), "USD"
		confirmPriceIdr = confirmPrice * rateToIdr
	} else {
		confirmPriceIdr = confirmPrice
	}
	// Di NDS "$confirmPrice !== 0" selalu benar (float dibanding int), jadi selalu dihitung.
	balanceOtherIdr := (confirmPriceIdr - totalCostIdr) / ((1 + (overheadAllowance / 100)) * 1.03)
	balanceOtherUsd := 0.0
	if rateToIdr > 0 {
		balanceOtherUsd = balanceOtherIdr / rateToIdr
	}
	// shipment_type Costing NDS selalu kosong (bukan export), jadi VAT = vat_percent.
	vatPercent := header.VatPercent
	vatIdr := phpRound(totalCostIdr*(1+(vatPercent/100)), 2)
	vatUsd := 0.0
	if rateToIdr > 0 {
		vatUsd = phpRound((totalCostUsd*(1+(vatPercent/100)))*10000000, 0) / 10000000
	}
	profitIdr := phpRound(vatIdr*1.06, 2)
	profitUsd := phpRound((vatUsd*1.06)*10000000, 0) / 10000000
	percentOf := func(value float64) float64 {
		if totalCostIdr > 0 {
			return (value / totalCostIdr) * 100
		}
		return 0
	}

	detail.Categories = []CostingDetailCategory{}
	for _, name := range costingCategories {
		category := CostingDetailCategory{Name: name, Rows: []CostingDetailRow{}}
		for i, line := range details[name] {
			allowance := math.Max(0, line.Allowance)
			bom := qtyBom(line)
			value := float64(bom) * line.PricePxIdr
			category.Total.ValueIdr += line.ValIdr
			category.Total.ValueUsd += line.ValUsd
			category.Total.QtyBom += bom
			category.Total.Value += value
			category.Rows = append(category.Rows, CostingDetailRow{
				No: i + 1, Content: elvisText(&line.Name), Set: pointer(line.NamaSet),
				Description: elvisText(line.Description), Supplier: elvisText(line.NamaSupplier),
				Currency: elvisText(line.CurrencyCode), Price: line.Price, PriceIdr: line.PricePxIdr,
				PriceUsd: line.PricePxUsd, Cons: line.Cons, Unit: elvisText(line.UnitCode), Allowance: allowance,
				ValueIdr: line.ValIdr, ValueUsd: line.ValUsd, Percent: percentOf(line.ValIdr), QtyBom: bom, Value: value,
			})
		}
		detail.Categories = append(detail.Categories, category)
	}

	other := CostingOtherCost{Rows: []CostingOtherCostRow{}}
	for i, line := range details["Other Cost"] {
		other.Rows = append(other.Rows, CostingOtherCostRow{
			No: i + 1, Content: elvisText(&line.Name), Set: elvisText(&line.NamaSet),
			Description: elvisText(line.Description), Unit: elvisText(line.UnitCode), Allowance: line.Allowance,
			ValueIdr: line.ValIdr, ValueUsd: line.ValUsd, Percent: percentOf(line.ValIdr),
		})
	}
	other.Total = CostingValueShare{ValueIdr: otherIdr, ValueUsd: otherUsd, Percent: percentOf(otherIdr)}
	other.Ga = CostingValueShare{ValueIdr: gaIdr, Percent: percentOf(gaIdr)}
	if rateToIdr > 0 {
		other.Ga.ValueUsd = gaIdr / rateToIdr
	}
	detail.OtherCost = other

	detail.Summary = CostingDetailSummary{
		TotalCostIdr: totalCostIdr, TotalCostUsd: totalCostUsd,
		BalanceOtherIdr: balanceOtherIdr, BalanceOtherUsd: balanceOtherUsd,
		VatPercent: vatPercent, VatIdr: vatIdr, VatUsd: vatUsd,
		ProfitIdr: profitIdr, ProfitUsd: profitUsd, ProfitPercent: 6,
		ConfirmPrice: confirmPrice, ConfirmCurrency: confirmCurrency,
	}
}
