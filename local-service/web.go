package main

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// withFrontend lets one port serve the whole app: the API under /api (the same paths the Vite proxy uses in
// development; /api is taken off before the request goes to api) and the built frontend (webDir = a copy of
// frontend/dist) for everything else. With a base (for example /approval, the frontend built with the same base) the
// whole app is under it: /approval/api/... and /approval/...; the bare / and /approval go to /approval/.
func withFrontend(api http.Handler, webDir string, base string) http.Handler {
	files := http.FileServer(http.Dir(webDir))
	indexFile := filepath.Join(webDir, "index.html")

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if base != "" {
			if r.URL.Path == "/" || r.URL.Path == base {
				http.Redirect(w, r, base+"/", http.StatusFound)
				return
			}
			if !strings.HasPrefix(r.URL.Path, base+"/") {
				http.NotFound(w, r)
				return
			}
			r.URL.Path = strings.TrimPrefix(r.URL.Path, base)
			r.URL.RawPath = strings.TrimPrefix(r.URL.RawPath, base)
		}
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			r.URL.Path = strings.TrimPrefix(r.URL.Path, "/api")
			r.URL.RawPath = strings.TrimPrefix(r.URL.RawPath, "/api")
			if r.URL.Path == "" {
				r.URL.Path = "/"
			}
			api.ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		cleanPath := path.Clean("/" + r.URL.Path)
		if info, err := os.Stat(filepath.Join(webDir, filepath.FromSlash(cleanPath))); err == nil && !info.IsDir() {
			if strings.HasPrefix(cleanPath, "/assets/") {
				// Vite puts a hash in these names, so a new version always gets new names.
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			files.ServeHTTP(w, r)
			return
		}
		if path.Ext(cleanPath) != "" {
			// A missing file (for example an old asset after a new deploy) is not a page of the app.
			http.NotFound(w, r)
			return
		}

		// A page of the app (React Router), also after a refresh: always index.html, never from the cache, so a new
		// deploy shows right away.
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, indexFile)
	})
}
