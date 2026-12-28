# Read a DPAPI backup, decrypt and run a complete restore test in memory.
param([Parameter(Mandatory=$true)][string]$BackupFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $BackupFile).Path)
$plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
[Convert]::ToBase64String($plain) | & node.exe --no-warnings (Join-Path $PSScriptRoot 'backup-tool.mjs') verify-local
if ($LASTEXITCODE -ne 0) { throw 'Restauro de teste falhou.' }
