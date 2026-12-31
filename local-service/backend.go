package main

import (
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// restartDelay is how long the backend waits before it runs again after it stopped (for example because MySQL is not
// up yet after a reboot).
const restartDelay = 5 * time.Second

// backend runs the built backend program and keeps it running until stop.
type backend struct {
	program string
	dir     string
	port    string
	output  io.Writer

	stopRequested chan struct{}
	stopped       chan struct{}
	stopOnce      sync.Once
	mutex         sync.Mutex
	process       *os.Process
}

func (b *backend) start() {
	b.stopRequested = make(chan struct{})
	b.stopped = make(chan struct{})
	job, err := newKillOnCloseJob()
	if err != nil {
		log.Printf("Creating the job object failed, so the backend may outlive this program: %v", err)
	}
	go b.keepRunning(job)
}

// stop ends the backend and waits until it has ended.
func (b *backend) stop() {
	b.stopOnce.Do(func() {
		b.mutex.Lock()
		close(b.stopRequested)
		if b.process != nil {
			b.process.Kill()
		}
		b.mutex.Unlock()
		<-b.stopped
	})
}

func (b *backend) keepRunning(job windows.Handle) {
	defer close(b.stopped)
	for {
		err := b.run(job)
		select {
		case <-b.stopRequested:
			return
		default:
		}
		log.Printf("Backend stopped (%v); starting it again in %s", err, restartDelay)
		select {
		case <-b.stopRequested:
			return
		case <-time.After(restartDelay):
		}
	}
}

// run runs the backend once, until it ends.
func (b *backend) run(job windows.Handle) error {
	command := exec.Command(b.program)
	// In its own folder the backend loads backend/.env, as with go run . (ENVIRONMENT development).
	command.Dir = b.dir
	// PORT from the environment comes before .env; GIN_MODE=release leaves out Gin's debug lines.
	command.Env = append(os.Environ(), "PORT="+b.port, "GIN_MODE=release")
	command.Stdout, command.Stderr = b.output, b.output
	command.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}

	b.mutex.Lock()
	select {
	case <-b.stopRequested:
		b.mutex.Unlock()
		return errors.New("stopping")
	default:
	}
	if err := command.Start(); err != nil {
		b.mutex.Unlock()
		return err
	}
	b.process = command.Process
	b.mutex.Unlock()

	if job != 0 {
		if err := addToJob(job, command.Process.Pid); err != nil {
			log.Printf("Adding the backend to the job object failed: %v", err)
		}
	}
	log.Printf("Backend started (process %d)", command.Process.Pid)
	err := command.Wait()

	b.mutex.Lock()
	b.process = nil
	b.mutex.Unlock()
	if err == nil {
		err = errors.New("exit status 0")
	}
	return err
}

// newKillOnCloseJob makes a job object that ends the processes in it when this program ends, even when it is killed,
// so a backend never outlives it (and keeps its port or its program file in use).
func newKillOnCloseJob() (windows.Handle, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}
	var info windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	_, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	if err != nil {
		windows.CloseHandle(job)
		return 0, err
	}
	return job, nil
}

func addToJob(job windows.Handle, pid int) error {
	process, err := windows.OpenProcess(windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, uint32(pid))
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	return windows.AssignProcessToJobObject(job, process)
}
