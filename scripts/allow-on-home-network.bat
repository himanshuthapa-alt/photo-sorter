@echo off
:: Lets phones and tablets on your home Wi-Fi open Photo Sorter (port 5177).
:: Windows asks for administrator permission (a Yes/No box), then this:
::   1. marks your current network as Private (a trusted home network)
::   2. allows port 5177 through Windows Firewall, on Private networks only
::   3. allows port 5177 through the WSL / Hyper-V firewall (needed when WSL uses "mirrored" networking)
:: Only run this on a home network you trust: Photo Sorter has no password.
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$nic = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1).InterfaceAlias;" ^
  "Write-Host ('Network adapter: ' + $nic);" ^
  "Set-NetConnectionProfile -InterfaceAlias $nic -NetworkCategory Private;" ^
  "if (-not (Get-NetFirewallRule -DisplayName 'Photo Sorter 5177' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'Photo Sorter 5177' -Direction Inbound -Protocol TCP -LocalPort 5177 -Action Allow -Profile Private | Out-Null };" ^
  "if (Get-Command New-NetFirewallHyperVRule -ErrorAction SilentlyContinue) { if (-not (Get-NetFirewallHyperVRule -Name PhotoSorter -ErrorAction SilentlyContinue)) { New-NetFirewallHyperVRule -Name PhotoSorter -DisplayName 'Photo Sorter 5177' -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 5177 -Action Allow | Out-Null } };" ^
  "Write-Host ''; Write-Host 'Done. Open Photo Sorter on a phone on the same Wi-Fi at:' -ForegroundColor Green;" ^
  "Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias $nic | ForEach-Object { Write-Host ('   http://' + $_.IPAddress + ':5177') -ForegroundColor Yellow }"
echo.
pause
