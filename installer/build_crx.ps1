# Builds a CRX3 package + update.xml for Voice Studio AZ (self-hosted, force-install via policy).
# Usage: powershell -ExecutionPolicy Bypass -File build_crx.ps1 -ExtDir <unpacked ext dir> -OutDir <output dir> [-KeyXml <key.xml>] [-Version 1.0.0]
param(
  [Parameter(Mandatory=$true)][string]$ExtDir,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [string]$KeyXml = "",
  [string]$Version = "1.1.0",
  [string]$CrxName = "voice-studio-az.crx",
  [string]$BaseUrl = "https://kamranramazanzada-pixel.github.io/voice-studio-az"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Security

function Enc-Varint([uint64]$v) {
  $list = New-Object System.Collections.Generic.List[byte]
  while ($true) {
    $b = [byte]($v -band 0x7F)
    $v = $v -shr 7
    if ($v -ne 0) { $b = $b -bor 0x80 }
    $list.Add($b)
    if ($v -eq 0) { break }
  }
  return $list.ToArray()
}
function TLV([byte]$tag, [byte[]]$content) {
  $len = $content.Length
  $lenBytes = New-Object System.Collections.Generic.List[byte]
  if ($len -lt 0x80) { $lenBytes.Add([byte]$len) }
  else {
    $tmp = New-Object System.Collections.Generic.List[byte]
    $l = $len
    while ($l -gt 0) { $tmp.Insert(0, [byte]($l -band 0xFF)); $l = $l -shr 8 }
    $lenBytes.Add([byte](0x80 -bor $tmp.Count))
    $lenBytes.AddRange($tmp)
  }
  $out = New-Object System.Collections.Generic.List[byte]
  $out.Add($tag)
  $out.AddRange($lenBytes)
  $out.AddRange($content)
  return $out.ToArray()
}
function Concat([byte[][]]$parts) {
  $out = New-Object System.Collections.Generic.List[byte]
  foreach ($p in $parts) { if ($p) { $out.AddRange($p) } }
  return $out.ToArray()
}
function DER-Integer([byte[]]$be) {
  $i = 0
  while ($i -lt $be.Length - 1 -and $be[$i] -eq 0) { $i++ }
  $v = New-Object System.Collections.Generic.List[byte]
  for ($k = $i; $k -lt $be.Length; $k++) { $v.Add($be[$k]) }
  if ($v[0] -band 0x80) { $v.Insert(0, 0) }
  return TLV 0x02 $v.ToArray()
}
function DER-Sequence([byte[]]$content) { return TLV 0x30 $content }
function DER-BitString([byte[]]$content) { return TLV 0x03 (Concat @(([byte[]]@(0)), $content)) }

# --- load or create RSA key (2048 bit) ---
$rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider 2048
$rsa.PersistKeyInCsp = $false
if ($KeyXml -and (Test-Path $KeyXml)) {
  $rsa.FromXmlString((Get-Content -Raw -Encoding UTF8 $KeyXml))
} elseif ($KeyXml) {
  $dir = Split-Path -Parent $KeyXml
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  Set-Content -Path $KeyXml -Value ($rsa.ToXmlString($true)) -Encoding UTF8
}

# --- SubjectPublicKeyInfo (DER) ---
$p = $rsa.ExportParameters($false)
$rsaPub = DER-Sequence (Concat @((DER-Integer $p.Modulus), (DER-Integer $p.Exponent)))
$algId = [byte[]]@(0x30,0x0D,0x06,0x09,0x2A,0x86,0x48,0x86,0xF7,0x0D,0x01,0x01,0x01,0x05,0x00)
$spki = DER-Sequence (Concat @($algId, (DER-BitString $rsaPub)))

# --- crx_id = first 16 bytes of sha256(spki) -> extension id ---
$sha = [System.Security.Cryptography.SHA256]::Create()
$hash = $sha.ComputeHash($spki)
$crxId = New-Object byte[] 16
[Array]::Copy($hash, $crxId, 16)
$sb = New-Object System.Text.StringBuilder
foreach ($b in $crxId) {
  $sb.Append([char](97 + (($b -shr 4) -band 0x0F)))
  $sb.Append([char](97 + ($b -band 0x0F)))
}
$extId = $sb.ToString()

# --- zip extension at archive root (python zipfile) ---
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Force -Path $OutDir | Out-Null }
$zipPath = Join-Path $OutDir "ext.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
$py = @"
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if d not in ('.git', 'installer', 'dist', 'docs', '__pycache__')]
        for f in sorted(files):
            if f in ('.gitignore',) or f.endswith(('.zip', '.crx', '.exe')):
                continue
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace('\\\\', '/')
            z.write(full, rel)
print('zipped ok')
"@
$pyFile = Join-Path $OutDir "mkextzip.py"
Set-Content -Path $pyFile -Value $py -Encoding UTF8
& python $pyFile $ExtDir $zipPath
if ($LASTEXITCODE -ne 0) { throw "zip failed" }
$zipBytes = [System.IO.File]::ReadAllBytes($zipPath)

# --- SignedData { crx_id = 1 } ---
$signedHeader = Concat @(([byte[]]@(0x0A, 0x10)), $crxId)

# --- signature over: "CRX3 SignedData\0" + uint32le(len(signedHeader)) + signedHeader + zip ---
$prefix = [System.Text.Encoding]::ASCII.GetBytes("CRX3 SignedData")
$sigInput = Concat @($prefix, ([byte[]]@(0x00)), ([BitConverter]::GetBytes([uint32]$signedHeader.Length)), $signedHeader, $zipBytes)
$sig = $rsa.SignData($sigInput, [System.Security.Cryptography.CryptoConfig]::MapNameToOID("SHA256"))

# --- AsymmetricKeyProof { public_key = 1; signature = 2; } ---
$proof = Concat @(
  ([byte[]]@(0x0A)), (Enc-Varint ([uint64]$spki.Length)), $spki,
  ([byte[]]@(0x12)), (Enc-Varint ([uint64]$sig.Length)), $sig
)

# --- CrxFileHeader { sha256_with_rsa = 2; signed_header_data = 10000; } ---
$headerTag = Enc-Varint ([uint64]((10000 -shl 3) -bor 2))
$header = Concat @(
  ([byte[]]@(0x12)), (Enc-Varint ([uint64]$proof.Length)), $proof,
  $headerTag, (Enc-Varint ([uint64]$signedHeader.Length)), $signedHeader
)

$crx = Concat @(
  ([System.Text.Encoding]::ASCII.GetBytes("Cr24")),
  ([BitConverter]::GetBytes([uint32]3)),
  ([BitConverter]::GetBytes([uint32]$header.Length)),
  $header,
  $zipBytes
)
$crxPath = Join-Path $OutDir $CrxName
[System.IO.File]::WriteAllBytes($crxPath, $crx)

# --- update.xml ---
$updateXml = @"
<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='$extId'>
    <updatecheck codebase='$($BaseUrl.TrimEnd('/'))/$CrxName' version='$Version' />
  </app>
</gupdate>
"@
Set-Content -Path (Join-Path $OutDir "update.xml") -Value $updateXml -Encoding UTF8

Write-Output "EXT_ID=$extId"
Write-Output "CRX=$crxPath ($($crx.Length) bytes)"
