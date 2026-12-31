package controllers

import (
	"approval-app/backend/models"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Detail Costing dan Detail BOM seperti halaman Detail NDS, dihitung di backend ini dari database nds.

// GetCostingDetail godoc
// @Summary Detail of a Costing, as the NDS Costing detail page shows it.
// @Description Header (buyer, product, price & currency, lock state), image count, the Fabric, Accessories Sewing, Accessories Packing and Manufacturing tables (Qty BOM, Value, %), Other Cost with G&A, and the summary (Total Cost, Balance Other Cost, VAT, Profit 6%). Text null = NDS shows "-". Needs the costing-approval menu (costing-unlock under /approval/costing-unlocks).
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "Costing id"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/costings/{id}/detail [get]
// @Router /approval/costing-unlocks/{id}/detail [get]
func GetCostingDetail(c *gin.Context) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	id, ok := marketingPathID(c)
	if !ok {
		return
	}
	detail, err := models.CostingDetailOf(db, id)
	if err != nil {
		log.Printf("reading the detail of costing %d failed: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the Costing detail"})
		return
	}
	if detail == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Costing not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": detail})
}

// GetBomDetail godoc
// @Summary Detail of a BOM, as the NDS BOM detail page shows it.
// @Description Header, lock state, the "BOM needs an update" notes of NDS, image count (images of the Costing), the Breakdown Order table and the BOM sections (material rows split per Sales Order cell with rowspans, charge rows) with their values and the total value. Needs the bom-approval menu (bom-unlock under /approval/bom-unlocks).
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "BOM id"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} map[string]interface{}
// @Router /approval/boms/{id}/detail [get]
// @Router /approval/bom-unlocks/{id}/detail [get]
func GetBomDetail(c *gin.Context) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	id, ok := marketingPathID(c)
	if !ok {
		return
	}
	detail, err := models.BomDetailOf(db, id)
	if err != nil {
		log.Printf("reading the detail of BOM %d failed: %v", id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the BOM detail"})
		return
	}
	if detail == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "BOM not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": detail})
}

// GetCostingImage godoc
// @Summary Image of a Costing.
// @Description The file of the active Costing image at this index (from 0, oldest first), read from NDS_PUBLIC_DIR/uploads/costing.
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "Costing id"
// @Param index path int true "Image index, from 0"
// @Produce image/jpeg,image/png
// @Success 200 {file} file
// @Failure 404 {object} map[string]interface{}
// @Router /approval/costings/{id}/images/{index} [get]
// @Router /approval/costing-unlocks/{id}/images/{index} [get]
func GetCostingImage(c *gin.Context) { marketingImage(c, models.CostingApproval) }

// GetBomImage godoc
// @Summary Image of the Costing of a BOM.
// @Description The file of the active image at this index (from 0, oldest first) of the Costing of the BOM's Sales Order, read from NDS_PUBLIC_DIR/uploads/costing.
// @Tags Marketing Approval
// @Security BearerToken
// @Param id path int true "BOM id"
// @Param index path int true "Image index, from 0"
// @Produce image/jpeg,image/png
// @Success 200 {file} file
// @Failure 404 {object} map[string]interface{}
// @Router /approval/boms/{id}/images/{index} [get]
// @Router /approval/bom-unlocks/{id}/images/{index} [get]
func GetBomImage(c *gin.Context) { marketingImage(c, models.BomApproval) }

func marketingPathID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid id"})
		return 0, false
	}
	return id, true
}

func marketingImage(c *gin.Context, kind models.MarketingDocumentKind) {
	db := c.MustGet("db_marketing").(*gorm.DB)
	id, ok := marketingPathID(c)
	if !ok {
		return
	}
	index, err := strconv.Atoi(c.Param("index"))
	if err != nil || index < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid image index"})
		return
	}
	notAvailable := func() { c.JSON(http.StatusNotFound, gin.H{"error": "Image not available"}) }

	// Folder public aplikasi NDS; gambar Costing ada di uploads/costing.
	publicDir := strings.TrimSpace(os.Getenv("NDS_PUBLIC_DIR"))
	if publicDir == "" {
		notAvailable()
		return
	}
	name, found, err := kind.MarketingImageFile(db, id, index)
	if err != nil {
		log.Printf("reading image %d of %s %d failed: %v", index, kind, id, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the image"})
		return
	}
	// Nama file hanya dari database (tanpa folder); nama aneh ditolak supaya tidak keluar dari folder gambar.
	if !found || strings.ContainsAny(name, `/\:`) || strings.HasPrefix(name, ".") {
		notAvailable()
		return
	}
	path := filepath.Join(publicDir, "uploads", "costing", name)
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() {
		notAvailable()
		return
	}
	contentType := mime.TypeByExtension(strings.ToLower(filepath.Ext(name)))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	c.Header("Content-Type", contentType)
	c.Header("Cache-Control", "private, max-age=3600")
	c.File(path)
}
