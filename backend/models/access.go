package models

import (
	"errors"
	"strings"

	"gorm.io/gorm"
)

// Menu access of this app lives in the NDS database:
//   - approval_menu_groups: the groups the menus are shown in (Finance, Settings, ...).
//   - approval_menus: every menu that access can be given to; code is the key the code uses (for example
//     "payment-voucher-list"), name and group are what User Role shows.
//   - approval_user_menus: one row for each NDS user and menu they can open. Admins fill it in User Role.
//
// To add a menu, add a migration in database/migrations_nds that inserts it into approval_menus (it is off for
// everyone until an admin turns it on), and protect its routes with middlewares.RequireMenuAccess(code).

// MenuUserRole is the code of the User Role menu.
const MenuUserRole = "user-role"

// menuOrder sorts menus as User Role shows them: by group, then inside the group (m = approval_menus,
// g = approval_menu_groups).
const menuOrder = `g.sort_order, g.id, m.sort_order, m.id`

// AppMenu is one menu that access can be given to.
type AppMenu struct {
	Key   string `json:"key" gorm:"column:code"`
	Name  string `json:"name"`
	Group string `json:"group" gorm:"column:group_name"`
}

// ListAppMenus returns every menu, in the order User Role shows them.
func ListAppMenus(db *gorm.DB) ([]AppMenu, error) {
	menus := []AppMenu{}
	err := db.Raw(`
		SELECT m.code, m.name, g.name AS group_name
		FROM approval_menus m
		JOIN approval_menu_groups g ON g.id = m.group_id
		ORDER BY ` + menuOrder).Scan(&menus).Error
	return menus, err
}

// FindAppMenu returns the menu with this code; found is false when there is none.
func FindAppMenu(db *gorm.DB, code string) (menu AppMenu, found bool, err error) {
	menus := []AppMenu{}
	if err := db.Raw(`
		SELECT m.code, m.name, g.name AS group_name
		FROM approval_menus m
		JOIN approval_menu_groups g ON g.id = m.group_id
		WHERE m.code = ?`, code).Scan(&menus).Error; err != nil {
		return AppMenu{}, false, err
	}
	if len(menus) == 0 {
		return AppMenu{}, false, nil
	}
	return menus[0], true, nil
}

// AccessRuleError is a change that is refused, with a message for the user.
type AccessRuleError struct{ Message string }

func (e AccessRuleError) Error() string { return e.Message }

// UserMenus returns the codes of the menus a user can open, in the order User Role shows them.
func UserMenus(db *gorm.DB, userID uint) ([]string, error) {
	menus := []string{}
	err := db.Raw(`
		SELECT m.code
		FROM approval_user_menus um
		JOIN approval_menus m ON m.id = um.menu_id
		JOIN approval_menu_groups g ON g.id = m.group_id
		WHERE um.user_id = ?
		ORDER BY `+menuOrder, userID).Scan(&menus).Error
	return menus, err
}

// HasAnyMenu reports whether a user can open at least one of the menus (codes).
func HasAnyMenu(db *gorm.DB, userID uint, menus ...string) (bool, error) {
	var count int64
	err := db.Raw(`
		SELECT COUNT(*)
		FROM approval_user_menus um
		JOIN approval_menus m ON m.id = um.menu_id
		WHERE um.user_id = ? AND m.code IN ?`, userID, menus).Scan(&count).Error
	return count > 0, err
}

// AccessUser is an NDS user with the menus they can open.
type AccessUser struct {
	ID         uint64   `json:"id"`
	Name       string   `json:"name"`
	Username   string   `json:"username"`
	Department *string  `json:"department"`
	Type       *string  `json:"type"`
	Menus      []string `json:"menus" gorm:"-"`
}

// AccessUserFilter narrows the user list: Search in the name or username, OnlyWithMenus leaves out users without a
// menu, Menu (a code) keeps only users who have that menu.
type AccessUserFilter struct {
	Search        string
	OnlyWithMenus bool
	Menu          string
}

// ListAccessUsers returns one page of (not deleted) NDS users that pass the filter, users with a menu first, then by
// name; and how many users pass it in total.
func ListAccessUsers(db *gorm.DB, filter AccessUserFilter, page, pageSize int) ([]AccessUser, int64, error) {
	where := `u.deleted_at IS NULL`
	arguments := []interface{}{}
	if search := strings.TrimSpace(filter.Search); search != "" {
		pattern := "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(search) + "%"
		where += ` AND (u.name LIKE ? OR u.username LIKE ?)`
		arguments = append(arguments, pattern, pattern)
	}
	hasMenu := `EXISTS (SELECT 1 FROM approval_user_menus um WHERE um.user_id = u.id)`
	if filter.OnlyWithMenus {
		where += ` AND ` + hasMenu
	}
	if filter.Menu != "" {
		where += ` AND EXISTS (
			SELECT 1
			FROM approval_user_menus um
			JOIN approval_menus m ON m.id = um.menu_id
			WHERE um.user_id = u.id AND m.code = ?)`
		arguments = append(arguments, filter.Menu)
	}

	var total int64
	if err := db.Raw(`SELECT COUNT(*) FROM users u WHERE `+where, arguments...).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	users := []AccessUser{}
	if err := db.Raw(`
		SELECT u.id, u.name, u.username, u.department, u.type
		FROM users u
		WHERE `+where+`
		ORDER BY `+hasMenu+` DESC, u.name, u.id
		LIMIT ? OFFSET ?`, append(arguments, pageSize, (page-1)*pageSize)...).Scan(&users).Error; err != nil {
		return nil, 0, err
	}
	if err := fillMenus(db, users); err != nil {
		return nil, 0, err
	}
	return users, total, nil
}

// AccessSummary tells how many (not deleted) NDS users have at least one menu, and how many have each menu.
type AccessSummary struct {
	UsersWithAccess int64            `json:"users_with_access"`
	MenuUserCounts  map[string]int64 `json:"menu_user_counts"`
}

// GetAccessSummary counts the users with access, in total and per menu (every menu is present, also with 0).
func GetAccessSummary(db *gorm.DB) (AccessSummary, error) {
	summary := AccessSummary{MenuUserCounts: map[string]int64{}}
	if err := db.Raw(`
		SELECT COUNT(DISTINCT um.user_id)
		FROM approval_user_menus um
		JOIN users u ON u.id = um.user_id AND u.deleted_at IS NULL`).Scan(&summary.UsersWithAccess).Error; err != nil {
		return summary, err
	}
	var perMenu []struct {
		Code  string
		Users int64
	}
	if err := db.Raw(`
		SELECT m.code, COUNT(u.id) AS users
		FROM approval_menus m
		LEFT JOIN approval_user_menus um ON um.menu_id = m.id
		LEFT JOIN users u ON u.id = um.user_id AND u.deleted_at IS NULL
		GROUP BY m.id, m.code`).Scan(&perMenu).Error; err != nil {
		return summary, err
	}
	for _, row := range perMenu {
		summary.MenuUserCounts[row.Code] = row.Users
	}
	return summary, nil
}

// GetAccessUser returns one (not deleted) NDS user with their menus.
func GetAccessUser(db *gorm.DB, userID uint64) (AccessUser, error) {
	users := []AccessUser{}
	if err := db.Raw(`
		SELECT id, name, username, department, type
		FROM users
		WHERE id = ? AND deleted_at IS NULL`, userID).Scan(&users).Error; err != nil {
		return AccessUser{}, err
	}
	if len(users) == 0 {
		return AccessUser{}, gorm.ErrRecordNotFound
	}
	if err := fillMenus(db, users); err != nil {
		return AccessUser{}, err
	}
	return users[0], nil
}

func fillMenus(db *gorm.DB, users []AccessUser) error {
	if len(users) == 0 {
		return nil
	}
	userIDs := make([]uint64, len(users))
	for index, user := range users {
		userIDs[index] = user.ID
	}
	var userMenus []struct {
		UserID uint64
		Code   string
	}
	if err := db.Raw(`
		SELECT um.user_id, m.code
		FROM approval_user_menus um
		JOIN approval_menus m ON m.id = um.menu_id
		JOIN approval_menu_groups g ON g.id = m.group_id
		WHERE um.user_id IN ?
		ORDER BY `+menuOrder, userIDs).Scan(&userMenus).Error; err != nil {
		return err
	}
	menusOfUser := map[uint64][]string{}
	for _, userMenu := range userMenus {
		menusOfUser[userMenu.UserID] = append(menusOfUser[userMenu.UserID], userMenu.Code)
	}
	for index := range users {
		users[index].Menus = menusOfUser[users[index].ID]
		if users[index].Menus == nil {
			users[index].Menus = []string{}
		}
	}
	return nil
}

// SetUserMenus replaces the menus (codes) of a (not deleted) NDS user. Refused when nobody would keep the User Role
// menu, because then nobody could give access anymore.
func SetUserMenus(db *gorm.DB, userID uint64, menus []string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		// Two admins saving at the same moment wait for each other here, so they cannot both take the User Role
		// menu away from the other and leave nobody with it.
		var userRoleMenu []uint64
		if err := tx.Raw(`SELECT id FROM approval_menus WHERE code = ? FOR UPDATE`, MenuUserRole).
			Scan(&userRoleMenu).Error; err != nil {
			return err
		}
		if len(userRoleMenu) == 0 {
			return errors.New("the User Role menu is missing from approval_menus")
		}

		menuIDs, err := menuIDsOf(tx, menus)
		if err != nil {
			return err
		}

		var userCount int64
		if err := tx.Raw(`SELECT COUNT(*) FROM users WHERE id = ? AND deleted_at IS NULL`, userID).
			Scan(&userCount).Error; err != nil {
			return err
		}
		if userCount == 0 {
			return gorm.ErrRecordNotFound
		}

		if err := tx.Exec(`DELETE FROM approval_user_menus WHERE user_id = ?`, userID).Error; err != nil {
			return err
		}
		for _, menuID := range menuIDs {
			if err := tx.Exec(`INSERT INTO approval_user_menus (user_id, menu_id) VALUES (?, ?)`, userID, menuID).
				Error; err != nil {
				return err
			}
		}
		return ensureUserRoleMenuIsKept(tx)
	})
}

// menuIDsOf turns menu codes into approval_menus ids, without duplicates; an unknown code is refused.
func menuIDsOf(tx *gorm.DB, codes []string) ([]uint64, error) {
	if len(codes) == 0 {
		return nil, nil
	}
	var rows []struct {
		ID   uint64
		Code string
	}
	if err := tx.Raw(`SELECT id, code FROM approval_menus WHERE code IN ?`, codes).Scan(&rows).Error; err != nil {
		return nil, err
	}
	idOfCode := map[string]uint64{}
	for _, row := range rows {
		idOfCode[row.Code] = row.ID
	}
	ids := []uint64{}
	taken := map[uint64]bool{}
	for _, code := range codes {
		id, known := idOfCode[code]
		if !known {
			return nil, AccessRuleError{"Unknown menu: " + code}
		}
		if !taken[id] {
			taken[id] = true
			ids = append(ids, id)
		}
	}
	return ids, nil
}

// ensureUserRoleMenuIsKept refuses a change that leaves no (not deleted) user with the User Role menu.
func ensureUserRoleMenuIsKept(tx *gorm.DB) error {
	var count int64
	if err := tx.Raw(`
		SELECT COUNT(*)
		FROM approval_user_menus um
		JOIN approval_menus m ON m.id = um.menu_id
		JOIN users u ON u.id = um.user_id AND u.deleted_at IS NULL
		WHERE m.code = ?`, MenuUserRole).Scan(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return AccessRuleError{"At least one user must keep the User Role menu, otherwise nobody can give access anymore."}
	}
	return nil
}
