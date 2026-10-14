param(
    [switch]$Source,
    [switch]$Installed,
    [switch]$Management,
    [ValidateRange(10,300)][int]$TimeoutSeconds = 60
)
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if ($Source -and $Installed) { throw 'Choose source or installed smoke, not both.' }
$binary = if ($Source) { Join-Path $workspace 'node_modules\electron\dist\electron.exe' } elseif ($Installed) { Join-Path $workspace ('artifacts\windows\separated-install-validation\' + $(if ($Management) { 'Sorna Manager.exe' } else { 'Sorna VPN.exe' })) } else { Join-Path $workspace 'artifacts\windows\win-unpacked\Sorna VPN.exe' }
$binary = (Resolve-Path -LiteralPath $binary).Path
$arguments = @('--sorna-smoke-test')
if ($Source) { $arguments = @('"' + $workspace + '"') + $arguments }
if ($Management) { $arguments += '--sorna-management' }
$started = [DateTime]::UtcNow
$smokeProcess = Start-Process -FilePath $binary -ArgumentList $arguments -WindowStyle Hidden -PassThru
$finished = $smokeProcess.WaitForExit($TimeoutSeconds * 1000)
if (-not $finished) {
    $current = Get-Process -Id $smokeProcess.Id -ErrorAction SilentlyContinue
    if ($current -and $current.Path -eq $binary -and $current.StartTime.ToUniversalTime() -ge $started.AddSeconds(-2)) {
        Stop-Process -Id $current.Id -ErrorAction Stop
    }
    throw 'Desktop smoke timed out; only the verified test process was stopped. Inspect startup.jsonl. This is not a PASS.'
}
$smokeProcess.Refresh()
if ($smokeProcess.ExitCode -ne 0) { throw "Desktop smoke failed with exit code $($smokeProcess.ExitCode)." }
$base = if ($Source) { $workspace } else { Split-Path -Parent $binary }
$mode = if ($Management) { 'management' } else { 'installer' }
$resultPath = Join-Path $base "artifacts\$mode-smoke\smoke-result.json"
$resultFile = Get-Item -LiteralPath $resultPath
if ($resultFile.LastWriteTimeUtc -lt $started) { throw 'Smoke result predates this test.' }
$result = Get-Content -LiteralPath $resultPath -Raw | ConvertFrom-Json
if ($result.product -ne $mode -or $result.nodeExposed -ne $false -or $result.rootChildren -lt 1 -or $result.visibleProductTabs -ne 0) { throw 'Desktop smoke result failed validation.' }
if ($Management -and $result.passwordFields -lt 2) { throw 'Management login was not rendered.' }
$result | ConvertTo-Json -Depth 5
