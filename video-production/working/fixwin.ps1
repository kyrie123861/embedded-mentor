# Measure-and-correct window so client = 1920x1080 at (0,0). Prints each round.
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32F {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
}
"@
[Win32F]::SetProcessDPIAware() | Out-Null
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Win32N {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT2 r);
    [StructLayout(LayoutKind.Sequential)] public struct RECT2 { public int L, T, R, B; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECT2 r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
}
"@
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Output "PROCESS NOT FOUND"; exit 1 }
$cb = [Win32N+EnumProc]{ param($h, $l) [Win32N]::Callback($h, $l) }
[Win32N]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$h = [Win32N]::Found
if ($h -eq [IntPtr]::Zero) { Write-Output "WINDOW NOT FOUND"; exit 1 }
$sw = 1920; $sh = 1080
for ($i = 0; $i -lt 3; $i++) {
    $cr = New-Object Win32F+RECT; [Win32F]::GetClientRect($h, [ref]$cr) | Out-Null
    $wr = New-Object Win32F+RECT; [Win32F]::GetWindowRect($h, [ref]$wr) | Out-Null
    $pt = New-Object Win32F+POINT; $pt.X = 0; $pt.Y = 0; [Win32F]::ClientToScreen($h, [ref]$pt) | Out-Null
    $cw = $cr.R - $cr.L; $chh = $cr.B - $cr.T
    $ww = $wr.R - $wr.L; $wh = $wr.B - $wr.T
    $offX = $pt.X - $wr.L; $offY = $pt.Y - $wr.T
    Write-Output ("round {0}: client {1}x{2} off({3},{4}) win {5}x{6} at ({7},{8})" -f $i, $cw, $chh, $offX, $offY, $ww, $wh, $wr.L, $wr.T)
    if ($cw -eq $sw -and $chh -eq $sh -and $pt.X -eq 0 -and $pt.Y -eq 0) { break }
    $nx = $wr.L - $offX
    $ny = $wr.T - $offY
    $nw = $ww + ($sw - $cw)
    $nh = $wh + ($sh - $chh)
    [Win32F]::SetWindowPos($h, [IntPtr]::Zero, $nx, $ny, $nw, $nh, 0x0000) | Out-Null
    Start-Sleep -Milliseconds 500
}
$cr = New-Object Win32F+RECT; [Win32F]::GetClientRect($h, [ref]$cr) | Out-Null
$pt = New-Object Win32F+POINT; $pt.X = 0; $pt.Y = 0; [Win32F]::ClientToScreen($h, [ref]$pt) | Out-Null
Write-Output ("final: client {0}x{1} at {2},{3}" -f ($cr.R - $cr.L), ($cr.B - $cr.T), $pt.X, $pt.Y)
$TOPMOST = [IntPtr](-1)
[Win32F]::SetWindowPos($h, $TOPMOST, 0, 0, 0, 0, 0x0003) | Out-Null
