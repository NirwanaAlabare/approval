package controllers

import (
	"errors"
	"log"
	"net/http"
	"slices"
	"strconv"

	"approval-app/backend/models"
	"approval-app/backend/utils/token"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// UserMenusInput is the body to replace the menus of a user. An empty list takes every menu away.
type UserMenusInput struct {
	// Menu keys from GET /access/users (menus[].key), e.g. ["payment-voucher-list"].
	Menus []string `json:"menus" binding:"required"`
}

const (
	defaultUserPageSize = 20
	maxUserPageSize     = 100
)

// GetMyMenus godoc
// @Summary Menus the signed-in user can open.
// @Description Keys of the menus (see GET /access/users) turned on for the signed-in user in User Role. Used to show or hide menus.
// @Tags Access
// @Security BearerToken
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /access/my-menus [get]
func GetMyMenus(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)

	userID, err := token.ExtractTokenID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	menus, err := models.UserMenus(db, userID)
	if err != nil {
		log.Printf("reading the menus of user %d failed: %v", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load your menus"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": menus})
}

// ListAccessUsers godoc
// @Summary NDS users and their menus.
// @Description One page of NDS users (not deleted) whose name or username contains search, users with a menu first, then by name; plus every menu of the app (approval_menus in NDS) and how many users have each menu. Needs the User Role menu.
// @Tags Access
// @Security BearerToken
// @Param search query string false "part of the name or username"
// @Param only_with_menus query bool false "only users that have a menu"
// @Param menu query string false "only users that have this menu (menus[].key)"
// @Param page query int false "page, from 1" default(1)
// @Param page_size query int false "users per page, max 100" default(20)
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /access/users [get]
func ListAccessUsers(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)

	page := positiveQueryNumber(c, "page", 1)
	pageSize := min(positiveQueryNumber(c, "page_size", defaultUserPageSize), maxUserPageSize)
	filter := models.AccessUserFilter{
		Search:        c.Query("search"),
		OnlyWithMenus: c.Query("only_with_menus") == "true" || c.Query("only_with_menus") == "1",
		Menu:          c.Query("menu"),
	}
	menus, err := models.ListAppMenus(db)
	if err != nil {
		log.Printf("reading the menus failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the users"})
		return
	}
	if filter.Menu != "" && !slices.ContainsFunc(menus, func(menu models.AppMenu) bool { return menu.Key == filter.Menu }) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown menu: " + filter.Menu})
		return
	}

	users, total, err := models.ListAccessUsers(db, filter, page, pageSize)
	if err != nil {
		log.Printf("listing users for access failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the users"})
		return
	}
	summary, err := models.GetAccessSummary(db)
	if err != nil {
		log.Printf("counting users per menu failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load the users"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{
		"users":             users,
		"total":             total,
		"page":              page,
		"page_size":         pageSize,
		"menus":             menus,
		"users_with_access": summary.UsersWithAccess,
		"menu_user_counts":  summary.MenuUserCounts,
	}})
}

// SaveUserMenus godoc
// @Summary Replace the menus of a user.
// @Description An empty menus list takes every menu away. Refused when nobody would keep the User Role menu. Answers the user with the new menus. Needs the User Role menu.
// @Tags Access
// @Security BearerToken
// @Param id path int true "NDS user id"
// @Param Body body UserMenusInput true "keys of the menus"
// @Produce json
// @Success 200 {object} map[string]interface{}
// @Router /access/users/{id}/menus [put]
func SaveUserMenus(c *gin.Context) {
	db := c.MustGet("db_nds").(*gorm.DB)

	userID, ok := idFromPath(c)
	if !ok {
		return
	}
	var input UserMenusInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": bindError(err)})
		return
	}

	if err := models.SetUserMenus(db, userID, input.Menus); err != nil {
		respondWithAccessError(c, err, "saving the menus of user "+strconv.FormatUint(userID, 10))
		return
	}
	user, err := models.GetAccessUser(db, userID)
	if err != nil {
		respondWithAccessError(c, err, "reading user "+strconv.FormatUint(userID, 10))
		return
	}
	log.Printf("menus of user %d (%s) set by %q to %v", userID, user.Username, c.GetString("username"), user.Menus)
	c.JSON(http.StatusOK, gin.H{"message": "menus saved", "data": user})
}

// respondWithAccessError answers 400 for a refused change, 404 for a missing user, 500 otherwise.
func respondWithAccessError(c *gin.Context, err error, doing string) {
	var ruleError models.AccessRuleError
	switch {
	case errors.As(err, &ruleError):
		c.JSON(http.StatusBadRequest, gin.H{"error": ruleError.Message})
	case errors.Is(err, gorm.ErrRecordNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "This user no longer exists. Reload the page and try again."})
	default:
		log.Printf("%s failed: %v", doing, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save the access change"})
	}
}

func idFromPath(c *gin.Context) (uint64, bool) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id must be a positive number"})
		return 0, false
	}
	return id, true
}

func positiveQueryNumber(c *gin.Context, name string, fallback int) int {
	number, err := strconv.Atoi(c.Query(name))
	if err != nil || number < 1 {
		return fallback
	}
	return number
}
