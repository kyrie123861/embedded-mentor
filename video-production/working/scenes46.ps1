# Scenes 3/5/4/6 via UIA. Recording started by caller. ASCII-only.
param([int]$Scene)
$u="D:\Projects\Embedded\video-production\working\uia.ps1"
$i="D:\Projects\Embedded\video-production\working\input.ps1"
$wf="D:\Projects\Embedded\video-production\working"
function ReadName($f) { [IO.File]::ReadAllText("$wf\$f", [Text.Encoding]::UTF8).TrimEnd() }
function Nav($nameFile, $ms) { & $u -Mode Invoke -Name (ReadName $nameFile) | Out-Null; Start-Sleep -Milliseconds $ms }

switch ($Scene) {
  3 {
    Nav "el_experts.txt" 3500
    foreach ($f in @("q_s3_1","q_s3_2","q_s3_3")) {
      & $u -Mode Focus -Name (ReadName "el_chatinput.txt") | Out-Null; Start-Sleep -Milliseconds 600
      & $u -Mode SetValue -Name (ReadName "el_chatinput.txt") -ValueFile "$wf\$f.txt" | Out-Null
      Start-Sleep -Milliseconds 700
      & $u -Mode Invoke -Name (ReadName "el_send.txt") | Out-Null
      Start-Sleep -Milliseconds 46000
    }
  }
  5 {
    Nav "el_cap.txt" 3800
    & $i -Action wheel -X 1100 -Y 5 | Out-Null
    Start-Sleep -Milliseconds 2200
    & $u -Mode Focus -Name (ReadName "el_drilledit.txt") | Out-Null; Start-Sleep -Milliseconds 600
    & $u -Mode SetValue -Name (ReadName "el_drilledit.txt") -ValueFile "$wf\drill_ans.txt" | Out-Null
    Start-Sleep -Milliseconds 800
    & $u -Mode Invoke -Name (ReadName "el_submit.txt") | Out-Null; Start-Sleep -Milliseconds 34000
    Nav "el_exam.txt" 3800
    & $i -Action click -X 1089 -Y 622 | Out-Null; Start-Sleep -Milliseconds 3500
  }
  4 {
    Nav "el_buggraph.txt" 3800
    & $u -Mode Invoke -Name (ReadName "el_addbug.txt") | Out-Null; Start-Sleep -Milliseconds 2400
    & $u -Mode SetValue -Name (ReadName "el_bugtitle.txt") -ValueFile "$wf\bug_title.txt" | Out-Null; Start-Sleep -Milliseconds 700
    & $u -Mode SetValue -Name (ReadName "el_bugsym.txt") -ValueFile "$wf\bug_sym.txt" | Out-Null; Start-Sleep -Milliseconds 700
    & $u -Mode SetValue -Name (ReadName "el_bugcause.txt") -ValueFile "$wf\bug_cause.txt" | Out-Null; Start-Sleep -Milliseconds 800
    & $u -Mode Invoke -Name (ReadName "el_bugsave.txt") | Out-Null; Start-Sleep -Milliseconds 3600
    Nav "el_work.txt" 3200
    & $u -Mode Invoke -Name (ReadName "el_tasks.txt") | Out-Null; Start-Sleep -Milliseconds 2800
    & $u -Mode ClickLeftOf -Name (ReadName "el_m1task.txt") | Out-Null; Start-Sleep -Milliseconds 3000
    Nav "el_dash.txt" 3400
    & $u -Mode Invoke -Name (ReadName "el_preview.txt") | Out-Null; Start-Sleep -Milliseconds 3000
  }
  6 {
    Nav "el_kb.txt" 3800
    & $u -Mode SetValue -Name (ReadName "el_kbsearch.txt") -ValueFile "$wf\kq.txt" | Out-Null; Start-Sleep -Milliseconds 3000
    & $u -Mode Invoke -Name (ReadName "el_kbresult.txt") | Out-Null; Start-Sleep -Milliseconds 3000
    Nav "el_inv.txt" 3800
    & $u -Mode SetValue -Name (ReadName "el_devmodel.txt") -ValueFile "$wf\dev1.txt" | Out-Null; Start-Sleep -Milliseconds 800
    & $u -Mode Invoke -Name (ReadName "el_devtype.txt") | Out-Null; Start-Sleep -Milliseconds 1600
    & $u -Mode Invoke -Name (ReadName "el_mcu.txt") | Out-Null; Start-Sleep -Milliseconds 1200
    & $u -Mode Invoke -Name (ReadName "el_devsave.txt") | Out-Null; Start-Sleep -Milliseconds 3800
    Nav "el_settings.txt" 3800
    & $i -Action wheel -X 1100 -Y 6 | Out-Null
    Start-Sleep -Milliseconds 2600
    & $u -Mode InvokeLast -Name (ReadName "el_testconn.txt") | Out-Null; Start-Sleep -Milliseconds 15000
  }
  default { Write-Output "unknown scene" }
}
Write-Output ("scene {0} uia done" -f $Scene)
