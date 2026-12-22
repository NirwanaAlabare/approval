package token

import (
	"approval-app/backend/utils"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt"
)

// apiSecret is read on each use, not at package init: package-level vars are
// set before main() loads .env, so they would always be empty.
func apiSecret() []byte {
	return []byte(utils.Getenv("API_SECRET", ""))
}

// Lifespan returns how long a new token is valid.
// Normal login: TOKEN_HOUR_LIFESPAN hours (default 1).
// Remember me:  REMEMBER_TOKEN_DAYS days (default 30).
func Lifespan(remember bool) (time.Duration, error) {
	if remember {
		days, err := strconv.Atoi(utils.Getenv("REMEMBER_TOKEN_DAYS", "30"))
		if err != nil || days < 1 {
			return 0, fmt.Errorf("REMEMBER_TOKEN_DAYS must be a positive number")
		}
		return time.Duration(days) * 24 * time.Hour, nil
	}
	hours, err := strconv.Atoi(utils.Getenv("TOKEN_HOUR_LIFESPAN", "1"))
	if err != nil || hours < 1 {
		return 0, fmt.Errorf("TOKEN_HOUR_LIFESPAN must be a positive number")
	}
	return time.Duration(hours) * time.Hour, nil
}

// GenerateToken signs a JWT for the user and returns it with its expiry time.
func GenerateToken(userID uint, remember bool) (string, time.Time, error) {
	if len(apiSecret()) < 32 {
		return "", time.Time{}, fmt.Errorf("API_SECRET must be at least 32 characters (check .env)")
	}

	lifespan, err := Lifespan(remember)
	if err != nil {
		return "", time.Time{}, err
	}
	expiresAt := time.Now().Add(lifespan)

	claims := jwt.MapClaims{
		"authorized": true,
		"user_id":    userID,
		"remember":   remember,
		"exp":        expiresAt.Unix(),
	}
	tok, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(apiSecret())
	if err != nil {
		return "", time.Time{}, err
	}
	return tok, expiresAt, nil
}

func TokenValid(c *gin.Context) error {
	tokenString := ExtractToken(c)
	_, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return apiSecret(), nil
	})
	if err != nil {
		return err
	}
	return nil
}

func ExtractToken(c *gin.Context) string {
	token := c.Query("token")
	if token != "" {
		return token
	}
	// Accept "Bearer <token>" (any case, extra spaces) or a bare token.
	header := strings.TrimSpace(c.Request.Header.Get("Authorization"))
	if len(header) > 7 && strings.EqualFold(header[:7], "bearer ") {
		return strings.TrimSpace(header[7:])
	}
	return header
}

func ExtractTokenID(c *gin.Context) (uint, error) {

	tokenString := ExtractToken(c)
	token, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return apiSecret(), nil
	})
	if err != nil {
		return 0, err
	}
	claims, ok := token.Claims.(jwt.MapClaims)
	if ok && token.Valid {
		uid, err := strconv.ParseUint(fmt.Sprintf("%.0f", claims["user_id"]), 10, 64)
		if err != nil {
			return 0, err
		}
		return uint(uid), nil
	}
	return 0, fmt.Errorf("invalid token")
}
