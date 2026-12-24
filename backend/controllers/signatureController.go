package controllers

import (
	"approval-app/backend/models"
	"approval-app/backend/utils/token"
	"bytes"
	"encoding/base64"
	"errors"
	"image/png"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	signatureDataURLPrefix = "data:image/png;base64,"
	maxSignatureBytes      = 1 << 20 // 1 MB
	maxSignatureBodyBytes  = 2 << 20 // the 1 MB PNG as base64 plus the JSON around it
	maxSignatureSide       = 4000    // pixels
)

type SaveSignatureInput struct {
	// PNG as a data URL, as canvas.toDataURL("image/png") gives it.
	Image string `json:"image" binding:"required" example:"data:image/png;base64,iVBORw0KGgo..."`
}

type SignatureResponse struct {
	ID        uint64 `json:"id"`
	Image     string `json:"image"`      // PNG as a data URL
	CreatedAt string `json:"created_at"` // "YYYY-MM-DD HH:MM:SS", Asia/Jakarta
}

// GetMySignature godoc
// @Summary Get my signature.
// @Description Returns the newest digital signature of the logged in user, or data null when the user has not drawn one.
// @Tags Account
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /signature [get]
func GetMySignature(c *gin.Context) {
	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	signature, err := models.CurrentSignature(c.MustGet("db").(*gorm.DB), uint64(userID))
	if err != nil {
		log.Printf("reading the signature of user %d failed: %v", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not read your signature. Please try again."})
		return
	}
	if signature == nil {
		c.JSON(http.StatusOK, gin.H{"message": "success", "data": nil})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": signatureResponse(signature)})
}

// SaveMySignature godoc
// @Summary Save my signature.
// @Description Saves a new digital signature (PNG data URL, max 1 MB) for the logged in user. Older signatures are kept.
// @Tags Account
// @Security BearerToken
// @Param Body body SaveSignatureInput true "the drawn signature"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /signature [post]
func SaveMySignature(c *gin.Context) {
	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	// Stop reading very large requests early instead of loading them in memory.
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxSignatureBodyBytes)
	var input SaveSignatureInput
	if err := c.ShouldBindJSON(&input); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "The signature image is too large (max 1 MB)."})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}
	image, problem := readSignaturePNG(input.Image)
	if problem != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": problem})
		return
	}

	user, err := models.GetUserByID(c.MustGet("db_nds").(*gorm.DB), userID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}

	signature := models.UserSignature{
		UserID:    uint64(user.ID),
		Username:  user.Username,
		Image:     image,
		CreatedAt: time.Now().In(jakartaLocation).Format("2006-01-02 15:04:05"),
	}
	if err := models.SaveSignature(c.MustGet("db").(*gorm.DB), &signature); err != nil {
		log.Printf("saving the signature of %q failed: %v", user.Username, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not save your signature. Please try again."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "signature saved", "data": signatureResponse(&signature)})
}

// readSignaturePNG decodes a PNG data URL and checks that it is a real, not too large PNG.
// It returns the PNG bytes, or a message for the user.
func readSignaturePNG(dataURL string) ([]byte, string) {
	if !strings.HasPrefix(dataURL, signatureDataURLPrefix) {
		return nil, "The signature must be a PNG image."
	}
	encoded := strings.TrimPrefix(dataURL, signatureDataURLPrefix)
	if base64.StdEncoding.DecodedLen(len(encoded)) > maxSignatureBytes+3 {
		return nil, "The signature image is too large (max 1 MB)."
	}
	image, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, "The signature image could not be read."
	}
	if len(image) > maxSignatureBytes {
		return nil, "The signature image is too large (max 1 MB)."
	}
	config, err := png.DecodeConfig(bytes.NewReader(image))
	if err != nil {
		return nil, "The signature must be a PNG image."
	}
	if config.Width < 1 || config.Height < 1 || config.Width > maxSignatureSide || config.Height > maxSignatureSide {
		return nil, "The signature image size is not valid."
	}
	return image, ""
}

func signatureResponse(signature *models.UserSignature) SignatureResponse {
	return SignatureResponse{
		ID:        signature.ID,
		Image:     signatureDataURLPrefix + base64.StdEncoding.EncodeToString(signature.Image),
		CreatedAt: signature.CreatedAt,
	}
}
