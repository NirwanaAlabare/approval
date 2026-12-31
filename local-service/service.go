package main

import (
	"log"

	"golang.org/x/sys/windows/svc"
)

// serviceName is the name deploy.bat installs the Windows service under.
const serviceName = "ApprovalApp"

// isWindowsService reports whether Windows started this program as a service (and not from a terminal).
func isWindowsService() bool {
	isService, err := svc.IsWindowsService()
	return err == nil && isService
}

// runService serves until Windows stops the service (Services, sc stop, deploy.bat or shutting down the computer).
func runService(a *app) error {
	return svc.Run(serviceName, &service{app: a})
}

type service struct {
	app *app
}

func (s *service) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	failed := s.app.start()
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}

	for {
		select {
		case err := <-failed:
			// For example the port is taken. Exit code 1 lets Windows restart the service (sc failure in deploy.bat).
			log.Printf("Server stopped: %v", err)
			s.app.backend.stop()
			return false, 1
		case request := <-requests:
			switch request.Cmd {
			case svc.Interrogate:
				status <- request.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending, WaitHint: 15000}
				s.app.stop()
				return false, 0
			}
		}
	}
}
