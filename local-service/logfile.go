package main

import (
	"io"
	"os"
	"path/filepath"
	"sync"
)

// maxLogSize is the size of logs/approval.log after which it is moved to approval.old.log (which is then replaced),
// so the log of the service never grows beyond about twice this size.
const maxLogSize = 10 << 20

// logFile is the log of the Windows service (this program and the backend): logs/approval.log next to the program.
type logFile struct {
	mutex sync.Mutex
	path  string
	file  *os.File
	size  int64
}

func openLogFile() (*logFile, error) {
	program, err := os.Executable()
	if err != nil {
		return nil, err
	}
	folder := filepath.Join(filepath.Dir(program), "logs")
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return nil, err
	}
	logs := &logFile{path: filepath.Join(folder, "approval.log")}
	return logs, logs.open()
}

func (l *logFile) open() error {
	file, err := os.OpenFile(l.path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return err
	}
	l.file, l.size = file, info.Size()
	return nil
}

func (l *logFile) Write(text []byte) (int, error) {
	l.mutex.Lock()
	defer l.mutex.Unlock()
	if l.size+int64(len(text)) > maxLogSize && l.size > 0 {
		l.file.Close()
		os.Rename(l.path, filepath.Join(filepath.Dir(l.path), "approval.old.log"))
		if err := l.open(); err != nil {
			return 0, err
		}
	}
	written, err := l.file.Write(text)
	l.size += int64(written)
	return written, err
}

func (l *logFile) Close() error {
	l.mutex.Lock()
	defer l.mutex.Unlock()
	return l.file.Close()
}

// colorStripper leaves out the terminal color codes (ESC [ ... m) that the backend's query log writes, which are only
// noise in a log file. A code may be split over two writes.
type colorStripper struct {
	to    io.Writer
	state int // 0: text, 1: after ESC, 2: inside ESC [
}

func (c *colorStripper) Write(text []byte) (int, error) {
	clean := make([]byte, 0, len(text))
	for _, char := range text {
		switch c.state {
		case 0:
			if char == 0x1b {
				c.state = 1
			} else {
				clean = append(clean, char)
			}
		case 1:
			if char == '[' {
				c.state = 2
			} else {
				c.state = 0
				clean = append(clean, char)
			}
		case 2:
			if char >= 0x40 && char <= 0x7e {
				c.state = 0
			}
		}
	}
	if _, err := c.to.Write(clean); err != nil {
		return 0, err
	}
	return len(text), nil
}
