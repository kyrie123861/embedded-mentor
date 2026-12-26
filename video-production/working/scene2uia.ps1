# Scene 2 via UIA + paste-edit. ASCII-only; Chinese names read from UTF-8 files.
$u="D:\Projects\Embedded\video-production\working\uia.ps1"
$i="D:\Projects\Embedded\video-production\working\input.ps1"
$wf="D:\Projects\Embedded\video-production\working"
function ReadName($f) { [IO.File]::ReadAllText("$wf\$f", [Text.Encoding]::UTF8).TrimEnd() }
& $u -Mode Invoke -Name "main.c" | Out-Null; Start-Sleep -Milliseconds 1800
& $u -Mode Invoke -Name "led_config.h" | Out-Null; Start-Sleep -Milliseconds 2500
& $u -Mode Focus -Name "Editor content" | Out-Null; Start-Sleep -Milliseconds 700
& $i -Action key -Combo "ctrl+a" | Out-Null; Start-Sleep -Milliseconds 500
& $i -Action key -Combo "ctrl+v" | Out-Null; Start-Sleep -Milliseconds 1400
& $i -Action key -Combo "ctrl+s" | Out-Null; Start-Sleep -Milliseconds 3000
& $u -Mode Invoke -Name (ReadName "el_build.txt") | Out-Null; Start-Sleep -Milliseconds 13000
& $u -Mode Invoke -Name (ReadName "el_serial.txt") | Out-Null; Start-Sleep -Milliseconds 2200
& $u -Mode SetValue -Name (ReadName "el_logedit.txt") -ValueFile "$wf\log_sample.txt" | Out-Null
Start-Sleep -Milliseconds 2000
& $u -Mode Invoke -Name (ReadName "el_judge.txt") | Out-Null; Start-Sleep -Milliseconds 24000
Write-Output "scene2 uia done"