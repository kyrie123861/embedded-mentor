# Scene recordings v2 (palette navigation). Usage: .\scenes.ps1 -Scene N
param([int]$Scene)
$w = "D:\Projects\Embedded\video-production\working"
function Click1($x, $y, $waitAfter) {
    & "$w\input.ps1" -Action click -X $x -Y $y | Out-Null
    Start-Sleep -Milliseconds $waitAfter
}
function Click2($x, $y, $waitAfter) {
    & "$w\input.ps1" -Action click -X $x -Y $y | Out-Null
    Start-Sleep -Milliseconds 1400
    & "$w\input.ps1" -Action click -X $x -Y $y | Out-Null
    Start-Sleep -Milliseconds $waitAfter
}
function TypeFile($f, $waitAfter) {
    & "$w\input.ps1" -Action type -TextFile "$w\$f" | Out-Null
    Start-Sleep -Milliseconds $waitAfter
}
function NavPal($f, $waitAfter) {
    & "$w\input.ps1" -Action key -Combo "ctrl+k" | Out-Null
    Start-Sleep -Milliseconds 1100
    TypeFile $f 900
    & "$w\input.ps1" -Action key -Combo "enter" | Out-Null
    Start-Sleep -Milliseconds $waitAfter
}

switch ($Scene) {
  2 {
    NavPal "pal_work.txt" 3200        # workbench via palette
    Click2 331 198 2800               # tree: led_config.h
    Click1 600 583 900                # caret onto line 21
    & "$w\input.ps1" -Action key -Combo "home" | Out-Null
    Start-Sleep -Milliseconds 400
    & "$w\input.ps1" -Action key -Combo "shift+end" | Out-Null
    Start-Sleep -Milliseconds 500
    TypeFile "line80.txt" 1200        # replace whole line with 80U version
    & "$w\input.ps1" -Action key -Combo "ctrl+s" | Out-Null
    Start-Sleep -Milliseconds 2800
    Click2 1661 66 12000              # build
    Click2 276 831 2200               # serial monitor tab
    Click1 700 920 800                # log area
    Set-Clipboard -Value ([IO.File]::ReadAllText("$w\log_sample.txt",[Text.Encoding]::UTF8))
    & "$w\input.ps1" -Action key -Combo "ctrl+v" | Out-Null
    Start-Sleep -Milliseconds 2200
    Click2 1831 66 24000              # machine judge -> PASS
  }
  3 {
    NavPal "pal_experts.txt" 3500     # experts page
    foreach ($f in @("q_s3_1","q_s3_2","q_s3_3")) {
      Click1 1035 967 800
      TypeFile "$f.txt" 600
      & "$w\input.ps1" -Action key -Combo "enter" | Out-Null
      Start-Sleep -Milliseconds 45000
    }
  }
  4 {
    NavPal "pal_bug.txt" 3500         # bug graph
    Click2 1081 150 2400              # add bug
    Click1 677 249 700
    TypeFile "bug_title.txt" 600
    Click1 941 249 700
    TypeFile "bug_sym.txt" 600
    Click1 1205 249 700
    TypeFile "bug_cause.txt" 600
    Click1 1477 249 2000              # node dropdown
    Click2 1439 369 1300              # pick node
    Click2 1638 249 3500              # save bug
    NavPal "pal_work.txt" 3200        # workbench
    Click2 1560 66 2800               # tasks and review
    Click1 559 531 2800               # M1 check (single: toggle)
    NavPal "pal_dash.txt" 3200        # dashboard
    Click2 638 296 2800               # tomorrow preview
  }
  5 {
    NavPal "pal_cap.txt" 3500         # capability page
    & "$w\input.ps1" -Action wheel -X 1100 -Y 5 | Out-Null
    Start-Sleep -Milliseconds 2000
    Click1 1083 646 900
    TypeFile "drill_ans.txt" 700
    Click2 1503 738 34000             # submit and machine grade
    NavPal "pal_exam.txt" 3800        # exam page
    Click2 1089 622 3500              # answer B -> instant grading
  }
  6 {
    NavPal "pal_kb.txt" 3500          # knowledge base
    Click1 877 168 800
    TypeFile "kq.txt" 3000
    Click2 718 681 2800               # STM32 RM0008 result
    NavPal "pal_inv.txt" 3500         # inventory
    Click1 644 416 700
    TypeFile "dev1.txt" 600
    Click1 776 416 1800               # type dropdown
    Click2 767 453 1100               # MCU option
    Click2 1502 416 3500              # add -> recommendations
    NavPal "pal_settings.txt" 3500    # settings
    & "$w\input.ps1" -Action wheel -X 1100 -Y 6 | Out-Null
    Start-Sleep -Milliseconds 2400
    Click2 1530 550 14000             # test connection
  }
  default { Write-Output "unknown scene" }
}
Write-Output "scene $Scene done"
