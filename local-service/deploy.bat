@echo off
rem ============================================================================================
rem  deploy.bat - jalankan aplikasi approval otomatis di komputer Windows ini (PC atau server), seperti
rem  PHP di XAMPP. Hanya untuk komputer yang menjalankannya: dev (go run / npm run dev) tidak terpengaruh,
rem  dan kode backend maupun frontend tidak diubah.
rem
rem  Sebelumnya: jalankan npm ci sekali di folder frontend. backend\.env dibuat dari .env.example kalau belum
rem  ada (API_SECRET diisi otomatis); bagian DATABASE diisi sendiri.
rem  Klik dua kali file ini (Windows akan minta izin Administrator). Yang dikerjakan:
rem    1. build frontend dengan alamat /approval
rem    2. build backend dan program service ke local-service\release, halaman frontend ke release\web
rem    3. pasang atau perbarui Windows service "ApprovalApp": menyala sendiri saat Windows hidup,
rem       dan dinyalakan ulang otomatis kalau sempat mati
rem  Aplikasi di http://<IP-PC>:8088/approval; backend-nya di port 8089 (hanya dipakai lewat 8088).
rem  Awalan /approval ditambahkan saat build (vite.approval.config.mjs); kode frontend tidak diubah.
rem  Database memakai backend\.env. Jalankan lagi setiap ada perubahan kode.
rem  Log: local-service\release\logs\approval.log. Untuk melepas service: remove-service.bat.
rem ============================================================================================
setlocal
set "SERVICE=ApprovalApp"
set "PORT=8088"
set "BACKEND_PORT=8089"
set "BASE=/approval"
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
for %%i in ("%HERE%\..") do set "PROJECT=%%~fi"
set "RELEASE=%HERE%\release"

rem Minta izin Administrator kalau belum (memasang service butuh izin ini).
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%HERE%"

rem backend\.env: dibuat dari .env.example kalau belum ada, dan API_SECRET diisi otomatis kalau masih kosong
rem atau masih teks contoh. API_SECRET yang sudah terisi benar tidak pernah diganti.
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%\ensure-env.ps1" -BackendDir "%PROJECT%\backend"
if errorlevel 2 (
  echo.
  echo Isi dulu bagian DATABASE di backend\.env ^(Notepad sudah dibuka^), simpan, lalu jalankan deploy.bat lagi.
  start "" notepad "%PROJECT%\backend\.env"
  goto failed
)
if errorlevel 1 goto failed

echo.
echo [1/4] Build frontend (alamat %BASE%)...
pushd "%PROJECT%\frontend"
call npx tsc -b
if errorlevel 1 (popd & goto failed)
call npx vite build --config "%HERE%\vite.approval.config.mjs" --outDir "%RELEASE%\web-build" --emptyOutDir
if errorlevel 1 (popd & goto failed)
popd

echo.
echo [2/4] Hentikan service lama kalau ada...
sc query %SERVICE% >nul 2>&1
if errorlevel 1 goto build_backend
sc stop %SERVICE% >nul 2>&1
call :wait_stopped

:build_backend
echo.
echo [3/4] Build backend dan program service...
pushd "%PROJECT%\backend"
go build -tags timetzdata -o "%RELEASE%\approval-backend.exe" .
if errorlevel 1 (popd & goto failed)
popd
go build -o "%RELEASE%\approval-service.exe" .
if errorlevel 1 goto failed
robocopy "%RELEASE%\web-build" "%RELEASE%\web" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto failed

echo.
echo [4/4] Pasang dan nyalakan service %SERVICE%...
set "BINPATH=\"%RELEASE%\approval-service.exe\" -backend \"%RELEASE%\approval-backend.exe\" -backend-dir \"%PROJECT%\backend\" -web \"%RELEASE%\web\" -port %PORT% -backend-port %BACKEND_PORT% -base %BASE%"
rem Kalau MySQL XAMPP terpasang sebagai service, aplikasi menunggu MySQL menyala lebih dulu.
set "DEPEND="
sc query mysql >nul 2>&1
if not errorlevel 1 set "DEPEND=depend= mysql"
sc query %SERVICE% >nul 2>&1
if errorlevel 1 (
  sc create %SERVICE% binPath= "%BINPATH%" start= auto %DEPEND% DisplayName= "Approval App" >nul
) else (
  sc config %SERVICE% binPath= "%BINPATH%" start= auto %DEPEND% DisplayName= "Approval App" >nul
)
if errorlevel 1 goto failed
sc description %SERVICE% "Aplikasi approval NDS di port %PORT%%BASE%. Dipasang oleh local-service\deploy.bat." >nul
sc failure %SERVICE% reset= 86400 actions= restart/5000/restart/10000/restart/30000 >nul
sc failureflag %SERVICE% 1 >nul
netsh advfirewall firewall delete rule name="Approval App" >nul 2>&1
netsh advfirewall firewall add rule name="Approval App" dir=in action=allow protocol=TCP localport=%PORT% >nul
sc start %SERVICE% >nul
if errorlevel 1 goto failed

rem Tunggu sampai halaman dan backend (lewat %BASE%/api) menjawab; backend butuh beberapa detik untuk menyala.
for /l %%i in (1,1,60) do (
  curl -s -o nul -w "%%{http_code}" http://localhost:%PORT%%BASE%/api/access/my-menus 2>nul | find "401" >nul && goto running
  timeout /t 1 /nobreak >nul
)
echo.
echo Service sudah dinyalakan tapi belum menjawab. Lihat log: %RELEASE%\logs\approval.log
goto failed

:running
echo.
echo ============================================================
echo  Selesai. Aplikasi berjalan sebagai service %SERVICE%.
echo  Buka di browser:
echo    http://localhost:%PORT%%BASE%
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=1" %%b in ("%%a") do echo    http://%%b:%PORT%%BASE%
echo ============================================================
pause
exit /b 0

:failed
echo.
echo GAGAL. Baca pesan di atas, perbaiki, lalu jalankan deploy.bat lagi.
pause
exit /b 1

:wait_stopped
for /l %%i in (1,1,30) do (
  sc query %SERVICE% | find "STOPPED" >nul && exit /b 0
  timeout /t 1 /nobreak >nul
)
exit /b 0
