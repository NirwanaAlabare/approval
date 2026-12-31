// Program approval-service runs the approval app as a Windows service on the computer deploy.bat runs on (a PC or the
// server). The code of the backend and the frontend is not changed for it: this program runs the built backend as a
// child process on an inner port, and serves the built frontend plus /api (passed on to that backend, the same paths
// the Vite proxy uses in development) on one port, under -base (for example /approval/ and /approval/api).
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"time"
)

func main() {
	backendProgram := flag.String("backend", "", "the built backend program")
	backendDir := flag.String("backend-dir", "", "the backend folder; the backend runs there, so it loads its .env")
	backendPort := flag.String("backend-port", "8089", "the port of the backend, used only through this program")
	webDir := flag.String("web", "", "folder of the built frontend (a copy of frontend/dist)")
	port := flag.String("port", "8088", "the port of the app")
	base := flag.String("base", "", "path the app is under, for example /approval (the frontend built with that base)")
	flag.Parse()
	*base = strings.TrimRight(*base, "/")
	if *base != "" && !strings.HasPrefix(*base, "/") {
		*base = "/" + *base
	}
	if *backendProgram == "" || *backendDir == "" || *webDir == "" {
		log.Fatal("-backend, -backend-dir and -web are required")
	}
	// The backend runs in -backend-dir, so a relative path would be looked up there instead of here.
	for _, folder := range []*string{backendProgram, backendDir, webDir} {
		absolute, err := filepath.Abs(*folder)
		if err != nil {
			log.Fatalf("Bad path %s: %v", *folder, err)
		}
		*folder = absolute
	}

	asService := isWindowsService()
	var output io.Writer = os.Stdout
	if asService {
		// A service has no console: write the log next to the program, in logs/approval.log.
		logs, err := openLogFile()
		if err != nil {
			log.Fatalf("Opening the log file failed: %v", err)
		}
		defer logs.Close()
		output = logs
	}
	log.SetOutput(output)

	target, err := url.Parse("http://127.0.0.1:" + *backendPort)
	if err != nil {
		log.Fatalf("Bad -backend-port: %v", err)
	}
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, err error) {
		// The backend is (re)starting, for example while MySQL is not up yet after a reboot.
		log.Printf("Backend not reachable: %v", err)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		fmt.Fprint(w, `{"error":"The server is starting. Try again in a moment."}`)
	}

	app := &app{
		server: &http.Server{Addr: ":" + *port, Handler: withFrontend(proxy, *webDir, *base)},
		backend: &backend{
			program: *backendProgram,
			dir:     *backendDir,
			port:    *backendPort,
			output:  &colorStripper{to: output},
		},
	}
	if asService {
		err = runService(app)
	} else {
		err = runInTerminal(app)
	}
	if err != nil {
		log.Fatalf("Stopped: %v", err)
	}
}

type app struct {
	server  *http.Server
	backend *backend
}

// start runs the backend and the server. The channel gets the error when the server stops by itself (for example the
// port is taken).
func (a *app) start() <-chan error {
	a.backend.start()
	failed := make(chan error, 1)
	go func() {
		log.Printf("Listening on %s (backend on 127.0.0.1:%s)", a.server.Addr, a.backend.port)
		failed <- a.server.ListenAndServe()
	}()
	return failed
}

// stop lets running requests finish (at most 10 seconds), then ends the backend.
func (a *app) stop() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := a.server.Shutdown(ctx); err != nil {
		log.Printf("Stopping the server: %v", err)
	}
	a.backend.stop()
	log.Print("Stopped")
}

// runInTerminal is for trying the program from a terminal: it runs until Ctrl+C.
func runInTerminal(a *app) error {
	interrupt := make(chan os.Signal, 1)
	signal.Notify(interrupt, os.Interrupt)
	failed := a.start()
	select {
	case err := <-failed:
		a.backend.stop()
		return err
	case <-interrupt:
		a.stop()
		return nil
	}
}
