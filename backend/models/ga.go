package models

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"time"

	"gorm.io/gorm"
)

// Ga adalah satu baris daftar GA (tabel pertanggungjawaban).
type Ga struct {
	ID           uint     `json:"id"`
	NoForm       *string  `json:"no_form"`
	KartuID      *int64   `json:"kartu_id"`
	EnrollID     *string  `json:"enroll_id"`
	Nama         *string  `json:"nama"`
	Kartu        *string  `json:"kartu"`
	Tanggal      *string  `json:"tanggal"`
	Tujuan       *string  `json:"tujuan"`
	Total        *float64 `json:"total"`
	Status       *string  `json:"status"`
	PosisiLevel  int      `json:"-"`
	Posisi       string   `json:"posisi" gorm:"-"`
	NoPerjalanan *string  `json:"no_perjalanan"`
}

// gaJabatan: jabatan yang ditunggu per level approval.
var gaJabatan = map[int]string{
	1: "SPV GA",
	2: "Manager GA",
	3: "General Manager",
	4: "COO",
	5: "Topup",
}

const GaSuperAdmin = 9

// GaPendingLevel: level yang sedang ditunggu, 0 kalau sudah lengkap atau data tidak ada.
func GaPendingLevel(db *gorm.DB, id uint64) (int, error) {
	var level int
	err := db.Raw(`SELECT CASE
			WHEN COALESCE(lv1, 0) <> 1 THEN 1
			WHEN COALESCE(lv2, 0) <> 1 THEN 2
			WHEN COALESCE(lv3, 0) <> 1 THEN 3
			WHEN COALESCE(lv4, 0) <> 1 THEN 4
			ELSE 0 END
		FROM pertanggungjawaban WHERE id = ?`, id).Scan(&level).Error
	return level, err
}

// gaLevelConditions: kondisi "level sebelumnya sudah approve" dan "level ini sudah approve".
// level selalu 1 sampai 4, jadi aman disisipkan sebagai nama kolom.
func gaLevelConditions(level int) (previousDone, done string) {
	previousDone = "1 = 1"
	if level > 1 {
		previousDone = fmt.Sprintf("COALESCE(p.lv%d, 0) = 1", level-1)
	}
	return previousDone, fmt.Sprintf("COALESCE(p.lv%d, 0) = 1", level)
}

// ListGa hanya mengirim data yang sudah sampai ke level approver ini.
// Status yang dikirim dilihat dari sisi approver: kalau level ini sudah approve, tampil APPROVED.
func ListGa(db *gorm.DB, level int) ([]Ga, error) {
	previousDone, done := gaLevelConditions(level)
	filter := done + " OR (" + previousDone + " AND p.status IN ('DITANDATANGANI', 'DITOLAK'))"
	if level == GaSuperAdmin {
		done, filter = "COALESCE(p.lv4, 0) = 1", "1 = 1"
	}
	rows := []Ga{}
	err := db.Raw(`
		SELECT p.id, p.no_form, p.kartu_id, p.enroll_id,
				(SELECT GROUP_CONCAT(j.no_perjalanan SEPARATOR ', ') FROM perjalanan j
 				WHERE j.pertanggungjawaban_id = p.id) AS no_perjalanan,
		       (SELECT e.employee_name FROM employee_atribut e
		        WHERE e.enroll_id = p.enroll_id LIMIT 1) AS nama,
		       CONCAT_WS(' - ', k.jenis_kartu, k.nomor_kartu) AS kartu,
		       DATE_FORMAT(p.tanggal, '%Y-%m-%d') AS tanggal,
		       p.tujuan, p.total,
		       CASE WHEN p.status = 'DITOLAK' THEN 'DITOLAK'
		            WHEN ` + done + ` THEN 'APPROVED'
		            ELSE p.status END AS status,
		       CASE WHEN p.status IN ('DITOLAK', 'SELESAI') THEN 0
					WHEN p.status = 'TERVERIFIKASI' THEN 5
					WHEN COALESCE(p.lv1, 0) <> 1 THEN 1
					WHEN COALESCE(p.lv2, 0) <> 1 THEN 2
					WHEN COALESCE(p.lv3, 0) <> 1 THEN 3
					WHEN COALESCE(p.lv4, 0) <> 1 THEN 4
					ELSE 5 END AS posisi_level
		FROM pertanggungjawaban p
		LEFT JOIN master_kartu k ON k.id = p.kartu_id
		WHERE ` + filter + `
		ORDER BY p.tanggal DESC, p.id DESC
		LIMIT 100`).Scan(&rows).Error

	for i := range rows {
		rows[i].Posisi = gaJabatan[rows[i].PosisiLevel]
	}
	return rows, err
}

// GaDetail adalah satu baris rincian (tabel pertanggungjawaban_detail).
type GaDetail struct {
	ID            uint     `json:"id"`
	Jenis         *string  `json:"jenis"`
	GerbangMasuk  *string  `json:"gerbang_masuk"`
	GerbangKeluar *string  `json:"gerbang_keluar"`
	Alamat        *string  `json:"alamat"`
	Biaya         *float64 `json:"biaya"`
	NoBukti       *string  `json:"no_bukti"`
	AdaFoto       bool     `json:"ada_foto"`
}

func ListGaDetail(db *gorm.DB, id uint64) ([]GaDetail, error) {
	rows := []GaDetail{}
	err := db.Raw(`
		SELECT id, jenis, gerbang_masuk, gerbang_keluar, alamat, biaya, no_bukti,
		       COALESCE(foto_bukti, '') <> '' AS ada_foto
		FROM pertanggungjawaban_detail
		WHERE pertanggungjawaban_id = ?
		ORDER BY id`, id).Scan(&rows).Error
	return rows, err
}

// ApproveGa hanya mengisi kolom lv milik approver (status tidak diubah).
// false = bukan giliran level ini, atau datanya sudah diproses.
func ApproveGa(db *gorm.DB, id uint64, level int) (bool, error) {
	previousDone, done := gaLevelConditions(level)

	set := fmt.Sprintf("p.lv%d = 1", level)
	if level == 4 {
		set += ", p.status = 'TERVERIFIKASI'"
	}

	result := db.Exec(fmt.Sprintf(`UPDATE pertanggungjawaban p SET %s
		WHERE p.id = ? AND p.status = 'DITANDATANGANI' AND %s AND NOT (%s)`,
		set, previousDone, done), id)

	return result.RowsAffected == 1, result.Error

}

// CancelGa menolak data. Hanya boleh oleh approver yang sedang mendapat giliran.
func CancelGa(db *gorm.DB, id uint64, level int, alasan, oleh string) (bool, error) {
	previousDone, done := gaLevelConditions(level)
	result := db.Exec(fmt.Sprintf(`UPDATE pertanggungjawaban p
		SET p.status = 'DITOLAK', p.tolak_alasan = ?, p.tolak_oleh = ?, p.tolak_waktu = NOW()
		WHERE p.id = ? AND p.status = 'DITANDATANGANI' AND %s AND NOT (%s)`, previousDone, done), alasan, oleh, id)
	return result.RowsAffected == 1, result.Error
}

// GaFotoPath mengembalikan isi kolom foto_bukti, contoh "uploads/emoney/abc.jpg".
func GaFotoPath(db *gorm.DB, detailID uint64) (string, error) {
	var path string
	err := db.Raw(`SELECT COALESCE(foto_bukti, '') FROM pertanggungjawaban_detail WHERE id = ?`, detailID).Scan(&path).Error
	return path, err
}
func CreateGaLog(db *gorm.DB, gaID uint64, userID any, nama string, level int, aksi, keterangan string) error {
	n, err := rand.Int(rand.Reader, big.NewInt(100000))
	if err != nil {
		return err
	}
	kode := time.Now().Format("020106") + fmt.Sprintf("%05d", n.Int64())
	if keterangan == "" {
		keterangan = "Disetujui " + gaJabatan[level]
	}
	return db.Exec(`INSERT INTO approval.ga_approval_log
		(kode, pertanggungjawaban_id,  total, user_id, nama, level, aksi, keterangan)
		SELECT ?, id, total, ?, ?, ?, ?, ?
		FROM pertanggungjawaban WHERE id = ?`,
		kode, userID, nama, level, aksi, keterangan, gaID).Error
}
