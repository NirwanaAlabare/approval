# Dipanggil deploy.bat: memastikan backend\.env ada dan API_SECRET terisi.
# - backend\.env belum ada: dibuat dari .env.example. Hasil 2 = isi dulu bagian DATABASE, lalu jalankan deploy.bat lagi.
# - API_SECRET kosong, masih teks contoh, atau kurang dari 32 karakter: diisi teks acak baru (96 huruf hex).
#   API_SECRET yang sudah benar tidak pernah diganti: menggantinya membuat semua user harus login ulang.
param([Parameter(Mandatory = $true)] [string] $BackendDir)
$ErrorActionPreference = 'Stop'

$envFile = Join-Path $BackendDir '.env'
$exampleFile = Join-Path $BackendDir '.env.example'
$created = $false
if (-not (Test-Path $envFile)) {
    Copy-Item $exampleFile $envFile
    $created = $true
    Write-Host 'backend\.env dibuat dari backend\.env.example.'
}

$text = [IO.File]::ReadAllText($envFile)
$line = [regex]::Match($text, '(?m)^API_SECRET=(.*?)\r?$')
$secret = if ($line.Success) { $line.Groups[1].Value.Trim() } else { '' }
if ($secret.Length -lt 32 -or $secret -eq 'ganti-dengan-teks-acak-minimal-32-karakter') {
    $bytes = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $newSecret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    if ($line.Success) {
        $value = $line.Groups[1]
        $text = $text.Substring(0, $value.Index) + $newSecret + $text.Substring($value.Index + $value.Length)
    } else {
        $newline = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
        if ($text.Length -gt 0 -and -not $text.EndsWith("`n")) { $text += $newline }
        $text += "API_SECRET=$newSecret$newline"
    }
    # UTF-8 tanpa BOM, sama dengan file aslinya.
    [IO.File]::WriteAllText($envFile, $text, (New-Object Text.UTF8Encoding($false)))
    Write-Host 'API_SECRET di backend\.env diisi otomatis.'
}

if ($created) { exit 2 }
exit 0
