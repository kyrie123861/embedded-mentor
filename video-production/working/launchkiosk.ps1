# Launch embedded-mentor and kiosk it as soon as the window appears (captures splash on camera).
param([int]$SettleMs = 700)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class LK {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT3 r);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT3 r);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int idx);
    [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtrW(IntPtr h, int idx, IntPtr val);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);
    [StructLayout(LayoutKind.Sequential)] public struct RECT3 { public int L, T, R, B; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECT3 r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
}
"@
[LK]::SetProcessDPIAware() | Out-Null
$env:PATH = "D:\Tools\BuildTools\cmake\cmake-3.31.6-windows-x86_64\bin;D:\Tools\BuildTools\bin;" + $env:PATH
$proc = Start-Process "D:\Projects\Embedded\src-tauri\target\release\embedded-mentor.exe" -WorkingDirectory "D:\Projects\Embedded\src-tauri\target\release" -PassThru
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 100; $i++) {
    Start-Sleep -Milliseconds 200
    $cb = [LK+EnumProc]{ param($hh, $l) [LK]::Callback($hh, $l) }
    [LK]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
    if ([LK]::Found -ne [IntPtr]::Zero) { $h = [LK]::Found; break }
}
if ($h -eq [IntPtr]::Zero) { Write-Output "WINDOW NEVER APPEARED"; exit 1 }
Start-Sleep -Milliseconds $SettleMs
$GWL_STYLE = -16
$style = [LK]::GetWindowLongPtrW($h, $GWL_STYLE)
$exstyle = [LK]::GetWindowLongPtrW($h, -20)
$wr = New-Object LK+RECT3; [LK]::GetWindowRect($h, [ref]$wr) | Out-Null
@{ hwnd = $h.ToString(); style = $style.ToString(); exstyle = $exstyle.ToString(); l = $wr.L; t = $wr.T; r = $wr.R; b = $wr.B } |
    ConvertTo-Json | Set-Content "D:\Projects\Embedded\video-production\working\winstate.json" -Encoding utf8
$WS_CAPTION = 0x00C00000; $WS_THICKFRAME = 0x00040000; $WS_MINIMIZEBOX = 0x00020000; $WS_MAXIMIZEBOX = 0x00010000; $WS_SYSMENU = 0x00080000; $WS_POPUP = 0x80000000
$newStyle = [IntPtr](($style.ToInt64() -band (-bnot ($WS_CAPTION -bor $WS_THICKFRAME -bor $WS_MINIMIZEBOX -bor $WS_MAXIMIZEBOX -bor $WS_SYSMENU))) -bor $WS_POPUP)
[LK]::SetWindowLongPtrW($h, $GWL_STYLE, $newStyle) | Out-Null
$pref = 1
[LK]::DwmSetWindowAttribute($h, 33, [ref]$pref, 4) | Out-Null
$HWND_TOPMOST = [IntPtr](-1)
[LK]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 1920, 1080, 0x0020) | Out-Null
[LK]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 1920, 1080, 0x0020) | Out-Null
Start-Sleep -Milliseconds 400
$cr = New-Object LK+RECT3; [LK]::GetClientRect($h, [ref]$cr) | Out-Null
Write-Output ("kiosk done, client {0}x{1}" -f ($cr.R - $cr.L), ($cr.B - $cr.T))
