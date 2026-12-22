package controllers

import (
	"approval-app/backend/models"
	"approval-app/backend/utils/token"
	"errors"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type LoginInput struct {
	Username string `json:"username" form:"username" binding:"required"`
	Password string `json:"password" form:"password" binding:"required"`
	// Remember me: true = long-lived token (REMEMBER_TOKEN_DAYS), false = TOKEN_HOUR_LIFESPAN.
	Remember bool `json:"remember" form:"remember" example:"false"`
}

type ChangePasswordInput struct {
	OldPassword string `json:"old_password" form:"old_password" binding:"required"`
	Password    string `json:"password" form:"password" binding:"required"`
}

// LoginUser godoc
// @Summary Login as as user.
// @Description Log in with an NDS account to get a jwt token. Set "remember": true for a long-lived token (remember me).
// @Tags Auth
// @Param Body body LoginInput true "the body to login a user"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /login [post]
func Login(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)
	var input LoginInput

	if err := c.ShouldBind(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	u, err := models.LoginCheck(input.Username, input.Password, db)
	if err != nil {
		log.Printf("login failed for %q: %v", input.Username, err)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "username or password is incorrect."})
		return
	}

	tok, expiresAt, err := token.GenerateToken(u.ID, input.Remember)
	if err != nil {
		log.Printf("token generation failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create token"})
		return
	}

	user := gin.H{
		"id":       u.ID,
		"name":     u.Name,
		"username": u.Username,
		"type":     u.Type,
	}

	c.JSON(http.StatusOK, gin.H{
		"message":    "login success",
		"user":       user,
		"token":      tok,
		"remember":   input.Remember,
		"expires_at": expiresAt.Format(time.RFC3339),
	})
}

// ChangePassword godoc
// @Summary Change password.
// @Description Change the password of the NDS account (the same password is used to log in to NDS).
// @Tags Account
// @Param Body body ChangePasswordInput true "the body to change password"
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /change-password [patch]
func ChangePassword(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	var input ChangePasswordInput
	if err := c.ShouldBind(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	user, err := models.GetUserByID(db, userID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}

	if err := models.VerifyPassword(input.OldPassword, user.Password); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Old Password Incorrect!"})
		return
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Only touch password and updated_at; never write other NDS columns.
	if err := db.Model(&models.User{}).Where("id = ?", user.ID).Updates(map[string]interface{}{
		"password":   string(hashedPassword),
		"updated_at": time.Now(),
	}).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "password updated"})
}

// CurrentUser godoc
// @Summary Get the logged in user.
// @Description Returns the NDS account and its roles for the given token.
// @Tags Account
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /me [get]
func CurrentUser(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	u, err := models.GetUserByID(db, userID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "success", "data": u})
}

// bindError turns an empty body (io.EOF) into a readable message.
func bindError(err error) string {
	if errors.Is(err, io.EOF) {
		return "request body is empty: send JSON (Content-Type: application/json) or form data"
	}
	return err.Error()
}
