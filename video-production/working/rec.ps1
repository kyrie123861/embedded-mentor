# Recorder control: .\rec.ps1 Start <outfile> <seconds>  (ffmpeg self-stops gracefully, stderr logged)
param([string]$Mode, [string]$Out = "D:\Projects\Embedded\video-production\takes\clip.mp4", [int]$Seconds = 60)
$ff = "C:\ProgramData\chocolatey\bin\ffmpeg.exe"
if ($Mode -eq "Start") {
    $errLog = "$Out.err.log"
    $p = Start-Process -FilePath $ff -ArgumentList @(
        "-y","-hide_banner","-loglevel","info",
        "-f","gdigrab","-framerate","30","-offset_x","0","-offset_y","0","-video_size","1920x1080",
        "-draw_mouse","1","-i","desktop",
        "-t","$Seconds",
        "-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p",
        $Out
    ) -WindowStyle Hidden -RedirectStandardError $errLog -PassThru
    Write-Output "recording -> $Out for ${Seconds}s (pid $($p.Id))"
} else { Write-Output "usage: rec.ps1 Start <file> <seconds>" }
