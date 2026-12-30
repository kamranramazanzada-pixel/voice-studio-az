# Builds VoiceStudioAZ-Setup.exe (self-elevating WinForms installer) with the built-in .NET Framework compiler.
# Usage: powershell -ExecutionPolicy Bypass -File build_setup.ps1 -ExtId <crx extension id> [-UpdateUrl ...] [-Version 1.2.0] [-OutExe ...]
param(
  [Parameter(Mandatory=$true)][string]$ExtId,
  [string]$UpdateUrl = "https://kamranramazanzada-pixel.github.io/voice-studio-az/update.xml",
  [string]$Version = "1.2.0",
  [string]$OutExe = "",
  [string]$IconPng = ""
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $here
if (-not $OutExe) { $OutExe = Join-Path $repo "installer\dist\VoiceStudioAZ-Setup.exe" }
$outDir = Split-Path -Parent $OutExe
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "csc.exe not found: $csc" }

$src = Get-Content -Raw -Encoding UTF8 (Join-Path $here "VoiceStudioSetup.cs")
$src = $src.Replace("@EXT_ID@", $ExtId).Replace("@UPDATE_URL@", $UpdateUrl).Replace("@VERSION@", $Version)
$tmpDir = Join-Path $env:TEMP ("vsaz-setup-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
$tmpCs = Join-Path $tmpDir "VoiceStudioSetup.cs"
Set-Content -Path $tmpCs -Value $src -Encoding UTF8

# Build an .ico from the extension's PNG icon (PNG-compressed Vista+ icon entry).
if (-not $IconPng) { $IconPng = Join-Path $repo "icons\icon128.png" }
$icoPath = Join-Path $tmpDir "setup.ico"
if (Test-Path $IconPng) {
  $py = @"
import struct, sys
png = open(sys.argv[1], 'rb').read()
if png[:8] != b'\x89PNG\r\n\x1a\n':
    sys.exit('not a png')
w, h = struct.unpack('>II', png[16:24])
w = 0 if w >= 256 else w
h = 0 if h >= 256 else h
ico = struct.pack('<HHH', 0, 1, 1) + struct.pack('<BBBBHHII', w, h, 0, 0, 1, 32, len(png), 22) + png
open(sys.argv[2], 'wb').write(ico)
"@
  $pyFile = Join-Path $tmpDir "mkico.py"
  Set-Content -Path $pyFile -Value $py -Encoding UTF8
  & python $pyFile $IconPng $icoPath
}

$args = @(
  "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
  ("/win32manifest:" + (Join-Path $here "app.manifest")),
  "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
  ("/out:" + $OutExe)
)
if (Test-Path $icoPath) { $args += ("/win32icon:" + $icoPath) }
$args += $tmpCs
& $csc @args
$code = $LASTEXITCODE
Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
if ($code -ne 0) { throw "csc failed with exit code $code" }
$fi = Get-Item $OutExe
Write-Output ("SETUP_EXE=" + $fi.FullName + " (" + $fi.Length + " bytes)")
