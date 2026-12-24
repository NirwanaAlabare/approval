package middlewares

import (
	"log"
	"net/http"

	"approval-app/backend/models"
	"approval-app/backend/utils/token"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func JwtAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if err := token.TokenValid(c); err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}
		c.Next()
	}
}

// JwtAuthMiddleware_Admin allows only NDS users whose type is admin or superadmin,
// the same rule as the IsAdmin middleware in NDS.
func JwtAuthMiddleware_Admin() gin.HandlerFunc {
	return func(c *gin.Context) {
		db := c.MustGet("db_nds").(*gorm.DB)

		userID, err := token.ExtractTokenID(c)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}

		u, err := models.GetUserByID(db, userID)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}

		if !u.IsAdmin() {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin only"})
			return
		}

		c.Next()
	}
}

// RequireSignalBitMenuAccess allows only NDS users whose username has the given menu in
// SignalBit's useraccess table: the same access rule the PHP pages use, so access is still
// managed in SignalBit. Use it after JwtAuthMiddleware. It puts the NDS user in the context as
// "user" (models.User) and its username as "username".
func RequireSignalBitMenuAccess(menu string) gin.HandlerFunc {
	return func(c *gin.Context) {
		ndsDB := c.MustGet("db_nds").(*gorm.DB)
		signalBitDB := c.MustGet("db_signalbit").(*gorm.DB)

		userID, err := token.ExtractTokenID(c)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}

		u, err := models.GetUserByID(ndsDB, userID)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}

		hasAccess, err := models.HasSignalBitMenuAccess(signalBitDB, u.Username, menu)
		if err != nil {
			log.Printf("checking SignalBit access of %q to %q failed: %v", u.Username, menu, err)
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Failed to check access rights"})
			return
		}
		if !hasAccess {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error": "You do not have access to the " + menu + " menu",
			})
			return
		}

		c.Set("user", u)
		c.Set("username", u.Username)
		c.Next()
	}
}
