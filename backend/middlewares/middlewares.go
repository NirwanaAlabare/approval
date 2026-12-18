package middlewares

import (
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
