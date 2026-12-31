package controllers

import (
	"approval-app/backend/models"
	"approval-app/backend/utils/token"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// ListGa mengirim 100 data GA terbaru.
func ListGa(c *gin.Context) {
	level, err := gaLevel(c)
	if err != nil {
		gaError(c, err)
		return
	}

	rows := []models.Ga{}
	if level > 0 {
		if rows, err = models.ListGa(gaDB(c), level); err != nil {
			gaError(c, err)
			return
		}
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": rows})
}

// GetGaDetail mengirim rincian satu data GA.
func GetGaDetail(c *gin.Context) {
	id, _, ok := gaRequest(c)
	if !ok {
		return
	}

	rows, err := models.ListGaDetail(gaDB(c), id)
	if err != nil {
		gaError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": rows})
}

// GetGaFoto mengirim file foto bukti.
func GetGaFoto(c *gin.Context) {
	id, _, ok := gaRequest(c)
	if !ok {
		return
	}

	path, err := models.GaFotoPath(gaDB(c), id)
	if err != nil {
		gaError(c, err)
		return
	}
	if path == "" {
		c.Status(http.StatusNotFound)
		return
	}
	c.File(filepath.Join(os.Getenv("HRIS_PUBLIC_DIR"), filepath.Clean("/"+path)))
}

// ApproveGa mengisi kolom lv sesuai level user yang login.
func ApproveGa(c *gin.Context) {
	gaDecide(c, models.ApproveGa, "approved", "")
}

// CancelGa menolak data GA.
func CancelGa(c *gin.Context) {
	var input struct {
		Alasan string `json:"alasan"`
	}
	err := c.ShouldBindJSON(&input)
	alasan := strings.TrimSpace(input.Alasan)
	if err != nil || alasan == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Alasan cancel wajib diisi"})
		return
	}

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		gaError(c, err)
		return
	}
	user, err := models.GetUserByID(c.MustGet("db_nds").(*gorm.DB), userID)
	if err != nil {
		gaError(c, err)
		return
	}

	gaDecide(c, func(db *gorm.DB, id uint64, level int) (bool, error) {
		return models.CancelGa(db, id, level, alasan, user.Name)
	}, "cancelled", alasan)
}

// func CancelGa(c *gin.Context) {
// 	gaDecide(c, models.CancelGa, "cancelled")
// }

func gaDecide(c *gin.Context, action func(*gorm.DB, uint64, int) (bool, error), message, keterangan string) {
	id, level, ok := gaRequest(c)
	if !ok {
		return
	}

	// super admin bertindak di level yang sedang menunggu
	if level == models.GaSuperAdmin {
		var err error
		if level, err = models.GaPendingLevel(gaDB(c), id); err != nil {
			gaError(c, err)
			return
		}
		if level == 0 {
			c.JSON(http.StatusConflict, gin.H{"error": "Data is already fully approved or not found"})
			return
		}
	}

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		gaError(c, err)
		return
	}
	user, err := models.GetUserByID(c.MustGet("db_nds").(*gorm.DB), userID)
	if err != nil {
		gaError(c, err)
		return
	}

	done := false
	err = gaDB(c).Transaction(func(tx *gorm.DB) error {
		var err error
		if done, err = action(tx, id, level); err != nil || !done {
			return err
		}
		return models.CreateGaLog(tx, id, userID, user.Name, level, message, keterangan)
	})
	if err != nil {
		gaError(c, err)
		return
	}
	if !done {
		c.JSON(http.StatusConflict, gin.H{"error": "Data is not found or it is not your turn to process it"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": message})
}

// gaRequest membaca id dari URL dan memastikan user adalah approver GA.
func gaRequest(c *gin.Context) (uint64, int, bool) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
		return 0, 0, false
	}

	level, err := gaLevel(c)
	if err != nil {
		gaError(c, err)
		return 0, 0, false
	}
	if level == 0 {
		c.JSON(http.StatusForbidden, gin.H{"error": "Your account is not a GA approver"})
		return 0, 0, false
	}
	return id, level, true
}

// gaLevel mengembalikan level approver (1-4), atau 0 kalau bukan approver.
func gaLevel(c *gin.Context) (int, error) {
	userID, err := token.ExtractTokenID(c)
	if err != nil {
		return 0, err
	}

	var level int
	err = gaDB(c).Raw("SELECT level FROM ga_approvers WHERE user_id = ?", userID).Scan(&level).Error
	if err != nil {
		return 0, err
	}
	if level != models.GaSuperAdmin && (level < 1 || level > 4) {
		log.Printf("user id %v is not a GA approver", userID)
		return 0, nil
	}
	return level, nil
}

func gaDB(c *gin.Context) *gorm.DB {
	return c.MustGet("db_tess").(*gorm.DB)
}

func gaError(c *gin.Context, err error) {
	log.Printf("%s failed: %v", c.FullPath(), err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process GA data"})
}
