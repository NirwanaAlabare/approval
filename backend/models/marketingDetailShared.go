package models

import (
	"math"
	"path"
	"regexp"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

// Bagian bersama Detail Costing dan Detail BOM (port dari aplikasi NDS): pembulatan dan teks cara PHP, status kunci
// dokumen (ApprovalService::state) dan gambar Costing.

// phpPow10 sama dengan tabel php_intpow10 PHP: pangkat 10 yang persis.
var phpPow10 = [...]float64{
	1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19,
	1e20, 1e21, 1e22,
}

// phpRound = round() PHP 8.4 (_php_math_round, PHP_ROUND_HALF_UP): batas .5 dibandingkan dengan nilai aslinya, jadi
// round(1.005, 2) = 1.01, beda dengan math.Round(x*100)/100.
func phpRound(value float64, places int) float64 {
	if math.IsInf(value, 0) || math.IsNaN(value) || value == 0 || places < -22 || places > 22 {
		return value
	}
	if places == 0 {
		// Tanpa desimal: bagian pecahan >= 0.5 dibulatkan menjauhi nol, bilangan bulat tetap.
		integral, fractional := math.Modf(value)
		if math.Abs(fractional) >= 0.5 {
			return integral + math.Copysign(1, integral)
		}
		return integral
	}
	exponent := phpPow10[abs(places)]
	scaled := func(x float64) float64 {
		if places > 0 {
			return x * exponent
		}
		return x / exponent
	}
	unscaled := func(x float64) float64 {
		if places > 0 {
			return x / exponent
		}
		return x * exponent
	}
	var integral, next float64
	if value >= 0 {
		integral = math.Floor(scaled(value))
		next = integral + 1
	} else {
		integral = math.Ceil(scaled(value))
		next = integral - 1
	}
	// Bagian bulat bisa kurang satu karena galat float (0.285 * 100 = 28.499999999999996).
	if unscaled(next) == value {
		integral = next
	}
	// Di luar presisi double: PHP mengembalikan nilainya apa adanya.
	if math.Abs(integral) >= 1e16 {
		return value
	}
	edge := math.Abs(unscaled(integral + math.Copysign(0.5, integral)))
	if math.Abs(value) >= edge {
		integral += math.Copysign(1, integral)
	}
	return unscaled(integral)
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

// phpTrim = trim() PHP tanpa daftar karakter.
func phpTrim(text string) string { return strings.Trim(text, " \t\n\r\x00\x0B") }

// phpFalsy: teks yang dianggap kosong oleh PHP ("$x ?: ..."), termasuk "0".
func phpFalsy(text *string) bool { return text == nil || *text == "" || *text == "0" }

// elvisText: nil bila NDS mencetak "-" lewat "$x ?: '-'".
func elvisText(text *string) *string {
	if phpFalsy(text) {
		return nil
	}
	return text
}

// dashText: nil bila NDS mencetak "-" lewat fungsi $v blade (null atau teks kosong).
func dashText(text *string) *string {
	if text == nil || *text == "" {
		return nil
	}
	return text
}

func textOf(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

func floatOf(value *float64) float64 {
	if value == nil {
		return 0
	}
	return *value
}

func pointer[T any](value T) *T { return &value }

// phpNumericPrefix = (int) "teks" PHP: angka di awal teks (boleh desimal / eksponen), sisanya diabaikan.
var phpNumericPrefix = regexp.MustCompile(`^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?`)

func phpIntOfText(text *string) int64 {
	if text == nil {
		return 0
	}
	match := phpNumericPrefix.FindString(*text)
	if match == "" {
		return 0
	}
	value, err := strconv.ParseFloat(strings.TrimLeft(match, " \t\n\r\v\f"), 64)
	if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
		return 0
	}
	return int64(value)
}

// MarketingLock adalah keadaan kunci dokumen seperti banner di halaman Detail NDS (ApprovalService::state):
// editable, submitted (revisi menunggu approval), locked, requested (minta buka kunci) atau unlocked.
type MarketingLock struct {
	State string `json:"state"`
	// Waktu permintaan buka kunci (state requested), YYYY-MM-DD HH:MM:SS.
	RequestedAt *string `json:"requested_at"`
	// Sejak kapan kunci dibuka (state unlocked), YYYY-MM-DD HH:MM:SS.
	UnlockedAt *string `json:"unlocked_at"`
}

func hasColumn(db *gorm.DB, table, column string) (bool, error) {
	var count int64
	err := db.Raw(`SELECT COUNT(*) FROM information_schema.columns
		WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`, table, column).Scan(&count).Error
	return count > 0, err
}

func hasTable(db *gorm.DB, table string) (bool, error) {
	var count int64
	err := db.Raw(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?`,
		table).Scan(&count).Error
	return count > 0, err
}

// approvalReady: kolom approval dan approved_at sudah ada (NDS: ApprovalService::ready).
func (k MarketingDocumentKind) approvalReady(db *gorm.DB) (bool, error) {
	for _, column := range []string{"approval", "approved_at"} {
		found, err := hasColumn(db, k.Table, column)
		if err != nil || !found {
			return false, err
		}
	}
	return true, nil
}

// documentStatus adalah status dokumen dengan SQL yang sama dengan daftar Approval Center.
func (k MarketingDocumentKind) documentStatus(db *gorm.DB, id int64) (string, error) {
	ready, err := k.unlockReady(db)
	if err != nil {
		return "", err
	}
	var status *string
	err = db.Raw(`SELECT `+k.statusSQL("x", ready)+` FROM `+k.Table+` x WHERE x.id = ? LIMIT 1`, id).Scan(&status).Error
	return textOf(status), err
}

// lockState = ApprovalService::state: keadaan kunci dokumen dan tanggal yang ditampilkan banner Detail NDS.
func (k MarketingDocumentKind) lockState(db *gorm.DB, id int64) (MarketingLock, error) {
	lock := MarketingLock{State: "editable"}
	ready, err := k.approvalReady(db)
	if err != nil || !ready {
		return lock, err
	}
	tableReady, err := k.unlockReady(db)
	if err != nil {
		return lock, err
	}
	status, err := k.documentStatus(db, id)
	if err != nil {
		return lock, err
	}
	if !tableReady {
		// Tabel unlock belum ada: Approved tetap terkunci.
		if status == MarketingStatusApproved {
			lock.State = "locked"
		}
		return lock, nil
	}

	switch status {
	case MarketingStatusUnlocked:
		var since *string
		if err := db.Raw(`SELECT DATE_FORMAT(approved_at, '%Y-%m-%d %H:%i:%s') FROM `+k.Table+` WHERE id = ?`, id).
			Scan(&since).Error; err != nil {
			return lock, err
		}
		if phpFalsy(since) {
			since = pointer("1970-01-01")
		}
		var unlock struct {
			ApprovedAt *string
			Dateinput  *string
		}
		if err := db.Raw(`SELECT
				DATE_FORMAT(approved_at, '%Y-%m-%d %H:%i:%s') AS approved_at,
				DATE_FORMAT(dateinput, '%Y-%m-%d %H:%i:%s') AS dateinput
			FROM `+k.UnlockTable+`
			WHERE `+k.UnlockIDColumn+` = ? AND status = ? AND COALESCE(approved_at, dateinput) >= ?
			ORDER BY COALESCE(approved_at, dateinput) DESC
			LIMIT 1`, id, unlockApproved, *since).Scan(&unlock).Error; err != nil {
			return lock, err
		}
		lock.State = "unlocked"
		lock.UnlockedAt = unlock.ApprovedAt
		if lock.UnlockedAt == nil {
			lock.UnlockedAt = unlock.Dateinput
		}
	case MarketingStatusAwaiting:
		// Revisi setelah unlock: log status terakhir adalah resubmitted dari unlocked.
		var submitted *bool
		if err := db.Raw(`SELECT l.action = 'resubmitted' AND l.from_status = 'unlocked'
			FROM process_logs l
			WHERE l.`+k.LogColumn+` = ? AND l.doc_type = ? AND l.to_status IS NOT NULL
			ORDER BY l.id DESC
			LIMIT 1`, id, k.ID).Scan(&submitted).Error; err != nil {
			return lock, err
		}
		if submitted != nil && *submitted {
			lock.State = "submitted"
		}
	case MarketingStatusApproved:
		var requests []struct{ Dateinput *string }
		if err := db.Raw(`SELECT DATE_FORMAT(dateinput, '%Y-%m-%d %H:%i:%s') AS dateinput
			FROM `+k.UnlockTable+`
			WHERE `+k.UnlockIDColumn+` = ? AND status = ?
			ORDER BY dateinput DESC
			LIMIT 1`, id, unlockWaiting).Scan(&requests).Error; err != nil {
			return lock, err
		}
		lock.State = "locked"
		if len(requests) > 0 {
			lock.State = "requested"
			lock.RequestedAt = requests[0].Dateinput
		}
	}
	return lock, nil
}

// costingImageFiles adalah nama file gambar aktif Costing, urut id (NDS: CostingService::activeImages /
// SalesOrderService::costingImages). File ada di <public NDS>/uploads/costing/<nama file>.
func costingImageFiles(db *gorm.DB, costingID int64) ([]string, error) {
	var rows []struct{ FilePath *string }
	if err := db.Raw(`SELECT file_path FROM costing_images
		WHERE costing_id = ? AND (cancel IS NULL OR cancel != 'Y')
		ORDER BY id`, costingID).Scan(&rows).Error; err != nil {
		return nil, err
	}
	files := make([]string, len(rows))
	for i, row := range rows {
		// basename() PHP: bagian setelah / atau \ terakhir (path kosong jadi "." dan ditolak saat dibaca).
		files[i] = path.Base(strings.ReplaceAll(textOf(row.FilePath), `\`, "/"))
	}
	return files, nil
}

// MarketingImageFile adalah nama file gambar ke-index (dari 0) Costing dokumen ini; Detail BOM memakai gambar
// Costing SO-nya. found false bila dokumen atau gambarnya tidak ada.
func (k MarketingDocumentKind) MarketingImageFile(db *gorm.DB, id int64, index int) (string, bool, error) {
	costingID := id
	if k.ID == BomApproval.ID {
		var soCostingID *int64
		if err := db.Raw(`SELECT so.costing_id FROM bom b
				JOIN so_line l ON l.id = b.so_line_id
				JOIN sales_orders so ON so.id = l.sales_order_id
			WHERE b.id = ? AND (b.cancel IS NULL OR b.cancel != 'Y')`, id).Scan(&soCostingID).Error; err != nil {
			return "", false, err
		}
		if soCostingID == nil {
			return "", false, nil
		}
		costingID = *soCostingID
	}
	files, err := costingImageFiles(db, costingID)
	if err != nil || index < 0 || index >= len(files) {
		return "", false, err
	}
	name := files[index]
	if name == "" || name == "." || name == "/" || name == ".." {
		return "", false, nil
	}
	return name, true, nil
}
