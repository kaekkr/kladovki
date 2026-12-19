package web

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestSPA(t *testing.T) {
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	for name, body := range map[string]string{"index.html": "APP", "main-1.js": "JS"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	r := gin.New()
	r.NoRoute(SPA(dir))
	cases := []struct {
		path   string
		status int
		body   string
		cache  string
	}{
		{"/", http.StatusOK, "APP", "no-cache"},
		{"/admin/rentals", http.StatusOK, "APP", "no-cache"},
		{"/main-1.js", http.StatusOK, "JS", ""},
		{"/main-OLD.js", http.StatusNotFound, "", "no-store"},
		{"/../../etc/passwd", http.StatusBadRequest, "invalid URL path", ""},
		{"/api/v1/nope", http.StatusNotFound, "route not found", ""},
	}
	for _, c := range cases {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, c.path, nil))
		if w.Code != c.status || !strings.Contains(w.Body.String(), c.body) || w.Header().Get("Cache-Control") != c.cache {
			t.Errorf("%s: %d %q cache=%q", c.path, w.Code, w.Body, w.Header().Get("Cache-Control"))
		}
	}
}
