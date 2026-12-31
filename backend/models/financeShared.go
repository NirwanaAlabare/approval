package models

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
)

// Small pieces shared by the finance approvals (financeApproval.go).

// parseNumber reads a DECIMAL as the driver returns it ("1234.50"); "" and text that is no number give 0.
func parseNumber(text string) float64 {
	number, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil || number == 0 {
		return 0 // also turns "-0.00" into 0, so it is not shown as -0.00
	}
	return number
}

// table builds a FinanceTable from rows scanned into maps: every column gets a value of its kind (a float64 for
// "amount", a string otherwise), and values that are no column are left out, so the JSON is always the same shape.
func table(title string, columns []FinanceColumn, rows []map[string]interface{}) FinanceTable {
	lines := make([]map[string]interface{}, 0, len(rows))
	for _, row := range rows {
		line := make(map[string]interface{}, len(columns))
		for _, column := range columns {
			value := row[column.Key]
			if column.Kind == "amount" {
				line[column.Key] = numberOf(value)
			} else {
				line[column.Key] = cellText(value)
			}
		}
		lines = append(lines, line)
	}
	return FinanceTable{Title: title, Columns: columns, Lines: lines}
}

// cellText reads a value scanned into a map as text ("" for NULL).
func cellText(value interface{}) string {
	switch text := value.(type) {
	case nil:
		return ""
	case string:
		return text
	case []byte:
		return string(text)
	case time.Time:
		if text.IsZero() {
			return ""
		}
		if text.Hour() == 0 && text.Minute() == 0 && text.Second() == 0 {
			return text.Format("2006-01-02")
		}
		return text.Format("2006-01-02 15:04:05")
	case float64:
		return strconv.FormatFloat(text, 'f', -1, 64)
	case int64:
		return strconv.FormatInt(text, 10)
	}
	return fmt.Sprint(value)
}

// sumColumn adds up one amount column of a table.
func sumColumn(lines []map[string]interface{}, key string) float64 {
	sum := 0.0
	for _, line := range lines {
		sum += numberOf(line[key])
	}
	return sum
}

func textColumn(key, label string) FinanceColumn {
	return FinanceColumn{Key: key, Label: label, Kind: "text"}
}
func dateColumn(key, label string) FinanceColumn {
	return FinanceColumn{Key: key, Label: label, Kind: "date"}
}
func amountColumn(key, label string) FinanceColumn {
	return FinanceColumn{Key: key, Label: label, Kind: "amount"}
}

// scanRows runs a query whose rows become a table.
func scanRows(db *gorm.DB, query string, args ...interface{}) ([]map[string]interface{}, error) {
	var rows []map[string]interface{}
	err := db.Raw(query, args...).Scan(&rows).Error
	return rows, err
}

// approveJournal marks the journal of a document approved, leaving the old versions of edited rows (status
// Updated) alone, as the bank and petty cash approves do.
func approveJournal(tx *gorm.DB, number, user, at string) error {
	return tx.Exec(`
		UPDATE tbl_list_journal
		SET approve_by = ?, approve_date = ?, status = 'Approved'
		WHERE no_journal = ? AND status != 'Updated'`, user, at, number).Error
}

// hasReverseJournal tells whether the journal of a document already has Reverse rows.
func hasReverseJournal(tx *gorm.DB, number string) (bool, error) {
	var count int64
	err := tx.Raw(`SELECT COUNT(*) FROM tbl_list_journal WHERE no_journal = ? AND type_journal LIKE '%Reverse%'`,
		number).Scan(&count).Error
	return count > 0, err
}

// journalReverseColumns is the column list of the Reverse rows the cancels insert into tbl_list_journal.
const journalReverseColumns = `no_journal, tgl_journal, type_journal, no_coa, nama_coa, no_costcenter, nama_costcenter,
	reff_doc, reff_date, faktur_pajak, tgl_faktur_pajak, buyer, no_ws, curr, rate,
	debit, credit, debit_idr, credit_idr,
	status, keterangan, create_by, create_date, approve_by, approve_date, cancel_by, cancel_date,
	created_at, updated_at, profit_center, supplier`

// sqlDate formats a DATE expression as YYYY-MM-DD for a *string field: NULL for NULL, for a zero date and for
// 1970-01-01, which the PHP app stores for "no date" (and shows as "-").
func sqlDate(expression string) string {
	return "NULLIF(NULLIF(DATE_FORMAT(" + expression + ", '%Y-%m-%d'), '0000-00-00'), '1970-01-01')"
}

// sqlDateTime formats a DATETIME expression as YYYY-MM-DD HH:MM:SS for a *string field (NULL for NULL or zero).
func sqlDateTime(expression string) string {
	return "NULLIF(DATE_FORMAT(" + expression + ", '%Y-%m-%d %H:%i:%s'), '0000-00-00 00:00:00')"
}

// requireStatus locks a document's header row and checks it still has the status this approval waits for (case is
// ignored, like the SQL filter of the queue). Otherwise the approver reads why it can no longer be processed.
func requireStatus(tx *gorm.DB, table, numberColumn, number, name, waitingStatus, action string) error {
	status, err := lockStatusOf(tx, table, numberColumn, number, ActionError{Message: name + " " + number + " not found"})
	if err != nil {
		return err
	}
	if !strings.EqualFold(strings.TrimSpace(status), waitingStatus) {
		return statusError(name+" "+number, status, action)
	}
	return nil
}

// nonEmpty keeps the values that say something (not "" or "-").
func nonEmpty(values ...string) []string {
	kept := []string{}
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" && value != "-" {
			kept = append(kept, value)
		}
	}
	return kept
}
