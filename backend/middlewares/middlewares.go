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

// RequireMenuAccess allows only NDS users who have at least one of the menus (codes of approval_menus) turned on in User
// Role (approval_user_menus, with the menus in approval_menus, in NDS). Use it after JwtAuthMiddleware. It puts the NDS user in the context as
// "user" (models.User) and its username as "username".
func RequireMenuAccess(menus ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		ndsDB := c.MustGet("db_nds").(*gorm.DB)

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

		hasAccess, err := models.HasAnyMenu(ndsDB, u.ID, menus...)
		if err != nil {
			log.Printf("checking the access of %q to %v failed: %v", u.Username, menus, err)
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Failed to check access rights"})
			return
		}
		if !hasAccess {
			menuName := menus[0]
			if menu, found, err := models.FindAppMenu(ndsDB, menus[0]); err == nil && found {
				menuName = menu.Name
			}
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error": "You do not have access to the " + menuName + " menu",
			})
			return
		}

		c.Set("user", u)
		c.Set("username", u.Username)
		c.Next()
	}
}
