# Kiosk mode: strip window frame, place client exactly at (0,0,1920,1080), topmost. Saves original state to file.
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32K {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTK r);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECTK r);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINTK p);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int idx);
    [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtrW(IntPtr h, int idx, IntPtr val);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);
    [StructLayout(LayoutKind.Sequential)] public struct RECTK { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINTK { public int X, Y; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECTK r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
    public static string Info(IntPtr h) {
        RECTK c; GetClientRect(h, out c);
        POINTK p; p.X = 0; p.Y = 0; ClientToScreen(h, ref p);
        return "client " + (c.R - c.L) + "x" + (c.B - c.T) + " at " + p.X + "," + p.Y;
    }
}
"@
[Win32K]::SetProcessDPIAware() | Out-Null
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Output "PROCESS NOT FOUND"; exit 1 }
$cb = [Win32K+EnumProc]{ param($h, $l) [Win32K]::Callback($h, $l) }
[Win32K]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$h = [Win32K]::Found
if ($h -eq [IntPtr]::Zero) { Write-Output "WINDOW NOT FOUND"; exit 1 }
$GWL_STYLE = -16; $GWL_EXSTYLE = -20
$style = [Win32K]::GetWindowLongPtrW($h, $GWL_STYLE)
$exstyle = [Win32K]::GetWindowLongPtrW($h, $GWL_EXSTYLE)
$wr = New-Object Win32K+RECTK; [Win32K]::GetWindowRect($h, [ref]$wr) | Out-Null
$state = @{
    hwnd = $h.ToString(); style = $style.ToString(); exstyle = $exstyle.ToString()
    l = $wr.L; t = $wr.T; r = $wr.R; b = $wr.B
}
$state | ConvertTo-Json | Set-Content "D:\Projects\Embedded\video-production\working\winstate.json" -Encoding utf8
# strip caption/thickframe/box/sysmenu, add popup
$WS_CAPTION = 0x00C00000; $WS_THICKFRAME = 0x00040000; $WS_MINIMIZEBOX = 0x00020000; $WS_MAXIMIZEBOX = 0x00010000; $WS_SYSMENU = 0x00080000; $WS_POPUP = 0x80000000
$newStyle = [IntPtr](($style.ToInt64() -band (-bnot ($WS_CAPTION -bor $WS_THICKFRAME -bor $WS_MINIMIZEBOX -bor $WS_MAXIMIZEBOX -bor $WS_SYSMENU))) -bor $WS_POPUP)
[Win32K]::SetWindowLongPtrW($h, $GWL_STYLE, $newStyle) | Out-Null
$pref = 1  # DWMWCP_DONOTROUND
[Win32K]::DwmSetWindowAttribute($h, 33, [ref]$pref, 4) | Out-Null
$HWND_TOPMOST = [IntPtr](-1)
[Win32K]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 1920, 1080, 0x0000) | Out-Null  # SWP_FRAMECHANGED not needed for style via SWP? add:
[Win32K]::SetWindowPos($h, $HWND_TOPMOST, 0, 0, 1920, 1080, 0x0000 -bor 0x0020) | Out-Null  # second pass with SWP_FRAMECHANGED
Start-Sleep -Milliseconds 400
Write-Output ([Win32K]::Info($h))
