// Package web serves the built Angular app.
package web

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

// SPA serves files from dir and falls back to index.html for client-side
// routes. index.html is always revalidated: a cached copy from before a deploy
// asks for script files that no longer exist. A missing file (…/chunk-ABC.js)
// is a plain 404 — answering it with HTML leaves the page broken with no clue.
func SPA(dir string) gin.HandlerFunc {
	index := filepath.Join(dir, "index.html")
	return func(c *gin.Context) {
		urlPath := c.Request.URL.Path
		if strings.HasPrefix(urlPath, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "route not found"})
			return
		}
		file := filepath.Join(dir, filepath.Clean("/"+urlPath))
		if info, err := os.Stat(file); err == nil && !info.IsDir() && file != index {
			c.File(file)
			return
		}
		if ext := path.Ext(urlPath); ext != "" && ext != ".html" {
			c.Header("Cache-Control", "no-store")
			c.Status(http.StatusNotFound)
			return
		}
		c.Header("Cache-Control", "no-cache")
		c.File(index)
	}
}
