# Fullscreen dark backdrop shown for N seconds (keeps desktop out of frame during app launch).
param([int]$Seconds = 60)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$f = New-Object System.Windows.Forms.Form
$f.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$f.Bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$f.StartPosition = "Manual"
$f.BackColor = [System.Drawing.Color]::FromArgb(17,17,20)
$f.TopMost = $true
$f.ShowInTaskbar = $false
$f.Show()
[System.Windows.Forms.Application]::DoEvents()
$end = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $end) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 200 }
$f.Close()
