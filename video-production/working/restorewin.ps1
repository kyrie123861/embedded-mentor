# Restore original window style/position from winstate.json, remove topmost.
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32R {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int idx);
    [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtrW(IntPtr h, int idx, IntPtr val);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);
}
"@
[Win32R]::SetProcessDPIAware() | Out-Null
$state = Get-Content "D:\Projects\Embedded\video-production\working\winstate.json" -Raw | ConvertFrom-Json
$h = [IntPtr]([long]$state.hwnd)
if ($h -eq [IntPtr]::Zero -or $state.hwnd -eq "0") { Write-Output "BAD HWND"; exit 1 }
$GWL_STYLE = -16
$pref = 2  # DWMWCP_ROUND (default)
[Win32R]::DwmSetWindowAttribute($h, 33, [ref]$pref, 4) | Out-Null
[Win32R]::SetWindowLongPtrW($h, $GWL_STYLE, [IntPtr]([long]$state.style)) | Out-Null
$HWND_NOTOPMOST = [IntPtr](-2)
[Win32R]::SetWindowPos($h, $HWND_NOTOPMOST, [int]$state.l, [int]$state.t, ([int]$state.r - [int]$state.l), ([int]$state.b - [int]$state.t), 0x0000 -bor 0x0020) | Out-Null
Write-Output "restored: style=$($state.style) rect=$($state.l),$($state.t),$($state.r),$($state.b)"
