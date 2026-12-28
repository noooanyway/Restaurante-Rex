# Windows PowerShell 5.1. Only encrypted files leave memory. Run as the owner.
param(
  [string]$BackupDirectory = (Join-Path $env:USERPROFILE 'Documents\Furna-Backups'),
  [switch]$RecoverRemote,
  [ValidatePattern('^[0-9]{10}$')][string]$Stamp
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$tool = Join-Path $PSScriptRoot 'backup-tool.mjs'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$previous = $env:FURNA_BACKUP_PIPE
$complete = $false
try {
  $repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
  $resolved = [IO.Path]::GetFullPath($BackupDirectory)
  if ($resolved -eq $repository -or $resolved.StartsWith($repository + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'A copia nao pode ficar no repositorio.'
  }
  New-Item -ItemType Directory -Force -Path $resolved | Out-Null
  $prefix = if ($RecoverRemote) { 'furna-recuperada-' } else { 'furna-' }
  $target = Join-Path $resolved ($prefix + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dpapi')
  if (Test-Path -LiteralPath $target) { throw 'Destino ja ocupado.' }
  $env:FURNA_BACKUP_PIPE = '1'
  if ($RecoverRemote) {
    $encoded = & $node --no-warnings $tool remote $Stamp
  } else {
    $encoded = & $node --no-warnings $tool local
  }
  if ($LASTEXITCODE -ne 0 -or !$encoded) { throw 'Falha na leitura e verificacao da base.' }
  $bytes = [Convert]::FromBase64String($encoded)
  $encrypted = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  [IO.File]::WriteAllBytes($target, $encrypted)
  & (Join-Path $PSScriptRoot 'verify-backup.ps1') -BackupFile $target
  # Rotate only routine copies in this user's default directory after successful verification.
  $standard = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE 'Documents\Furna-Backups'))
  if (!$RecoverRemote -and $resolved -eq $standard) {
    $threshold = (Get-Date).AddDays(-60)
    $managed = Get-ChildItem -LiteralPath $resolved -Filter 'furna-*.dpapi' -File
    foreach ($file in $managed) {
      if ($file.Name -cmatch '^furna-[0-9]{8}-[0-9]{6}\.dpapi$' -and
          $file.DirectoryName -eq $standard -and $file.FullName -ne $target -and
          !($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $file.LastWriteTime -lt $threshold) {
        Remove-Item -LiteralPath $file.FullName -ErrorAction Stop
      }
    }
  }
  $complete = $true
  Write-Output "Copia cifrada verificada: $target"
  if (!$RecoverRemote) {
    & $node --no-warnings $tool success
    if ($LASTEXITCODE -ne 0) { throw 'Copia local criada, sem confirmacao no painel.' }
  }
} catch {
  if (!$RecoverRemote -and !$complete) {
    try { & $node --no-warnings $tool failure } catch { }
  }
  # A secondary alert independent of the network and cloud status.
  if (!$RecoverRemote) {
    try {
      $alerts = Join-Path $env:LOCALAPPDATA 'Furna'
      New-Item -ItemType Directory -Force -Path $alerts | Out-Null
      Add-Content -LiteralPath (Join-Path $alerts 'backup-falhas.log') -Value ((Get-Date -Format 's')+' Falha na copia ou na comunicacao. Verificar FurnaBackup.')
    } catch { }
  }
  throw 'Falha de copia ou confirmacao. Verifique rede, Wrangler e espaco em disco.'
} finally {
  $env:FURNA_BACKUP_PIPE = $previous
}
