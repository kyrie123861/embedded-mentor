# Find the embedded-mentor.exe main window, position it topmost so client area covers the screen.
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Win32W {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECT r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
    public static string Info(IntPtr h) {
        RECT w; GetWindowRect(h, out w);
        RECT c; GetClientRect(h, out c);
        POINT p; p.X = 0; p.Y = 0; ClientToScreen(h, ref p);
        return "client@" + p.X + "," + p.Y + " size " + (c.R - c.L) + "x" + (c.B - c.T) + " win(" + w.L + "," + w.T + "," + w.R + "," + w.B + ")";
    }
}
"@
[Win32W]::SetProcessDPIAware() | Out-Null
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Output "PROCESS NOT FOUND"; exit 1 }
$cb = [Win32W+EnumProc]{ param($h, $l) [Win32W]::Callback($h, $l) }
[Win32W]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$h = [Win32W]::Found
if ($h -eq [IntPtr]::Zero) { Write-Output "WINDOW NOT FOUND"; exit 1 }
$sw = 1920; $sh = 1080
for ($i = 0; $i -lt 8; $i++) {
    $cr = New-Object Win32W+RECT
    [Win32W]::GetClientRect($h, [ref]$cr) | Out-Null
    $wr = New-Object Win32W+RECT
    [Win32W]::GetWindowRect($h, [ref]$wr) | Out-Null
    $pt = New-Object Win32W+POINT; $pt.X = 0; $pt.Y = 0
    [Win32W]::ClientToScreen($h, [ref]$pt) | Out-Null
    $borderX = ($wr.R - $wr.L) - ($cr.R - $cr.L)
    $borderY = ($wr.B - $wr.T) - ($cr.B - $cr.T)
    $nx = 0 - ($pt.X - $wr.L)   # shift so client X lands at 0
    $ny = 0 - ($pt.Y - $wr.T)
    $nw = ($wr.R - $wr.L) + ($sw - ($cr.R - $cr.L))
    $nh = ($wr.B - $wr.T) + ($sh - ($cr.B - $cr.T))
    [Win32W]::SetWindowPos($h, [IntPtr]::Zero, $nx, $ny, $nw, $nh, 0x0000) | Out-Null
    Start-Sleep -Milliseconds 300
}
$TOPMOST = [IntPtr](-1)
[Win32W]::SetWindowPos($h, $TOPMOST, 0, 0, 0, 0, 0x0003) | Out-Null
[Win32W]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 300
Write-Output ([Win32W]::Info($h))
