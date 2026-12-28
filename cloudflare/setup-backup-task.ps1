# Install or repair only the current user's FurnaBackup Windows task.
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'backup-encrypted.ps1'
$program = Join-Path $PSHOME 'powershell.exe'
if (!(Test-Path -LiteralPath $program)) {
  $program = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
}
$action = New-ScheduledTaskAction -Execute $program -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$script+'"') -WorkingDirectory $PSScriptRoot
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 15) -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
$task = Get-ScheduledTask -TaskName 'FurnaBackup' -TaskPath '\' -ErrorAction SilentlyContinue
if ($task) {
  if ($task.Actions.Count -ne 1 -or !$task.Actions[0].Arguments.Contains($script)) {
    throw 'A tarefa FurnaBackup existente tem outro destino. Verifique antes de atualizar.'
  }
  Set-ScheduledTask -TaskName 'FurnaBackup' -TaskPath '\' -Action $action -Settings $settings | Out-Null
} else {
  $trigger = New-ScheduledTaskTrigger -Daily -At '10:00'
  $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName 'FurnaBackup' -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
}
Write-Output 'Tarefa de copia configurada. Tres novas tentativas em caso de erro.'
