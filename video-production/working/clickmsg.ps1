# Post WM mouse messages directly to the deepest child window at a screen point.
param([int]$X, [int]$Y)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PM {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTP r);
    [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] public struct RECTP { public int L, T, R, B; }
    public static IntPtr ChildAt(IntPtr root, int sx, int sy, out int lx, out int ly) {
        IntPtr cur = root; IntPtr child = IntPtr.Zero;
        int ox = 0, oy = 0;
        while (true) {
            IntPtr next = IntPtr.Zero; IntPtr it = IntPtr.Zero;
            while ((it = FindWindowExW(cur, it, null, null)) != IntPtr.Zero) {
                RECTP r; GetWindowRect(it, out r);
                if (sx >= r.L && sx < r.R && sy >= r.T && sy < r.B) {
                    if ((r.R - r.L) * (r.B - r.T) < 100) continue;
                    next = it; ox = r.L; oy = r.T;
                    break;
                }
            }
            if (next == IntPtr.Zero) break;
            cur = next;
        }
        RECTP rr; GetWindowRect(cur, out rr);
        lx = sx - rr.L; ly = sy - rr.T;
        return cur;
    }
}
"@
[PM]::SetProcessDPIAware() | Out-Null
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
$sig = @'
using System;
using System.Runtime.InteropServices;
public static class EW {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTE r);
    [StructLayout(LayoutKind.Sequential)] public struct RECTE { public int L, T, R, B; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECTE r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
}
'@
Add-Type -TypeDefinition $sig
$cb = [EW+EnumProc]{ param($h, $l) [EW]::Callback($h, $l) }
[EW]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$main = [EW]::Found
if ($main -eq [IntPtr]::Zero) { Write-Output "NO MAIN WINDOW"; exit 1 }
$lx = 0; $ly = 0
$target = [PM]::ChildAt($main, $X, $Y, [ref]$lx, [ref]$ly)
$lparam = [IntPtr](($ly -shl 16) -bor ($lx -band 0xFFFF))
[PM]::PostMessageW($target, 0x0200, [IntPtr]::Zero, $lparam) | Out-Null   # WM_MOUSEMOVE
Start-Sleep -Milliseconds 120
[PM]::PostMessageW($target, 0x0201, [IntPtr]1, $lparam) | Out-Null       # WM_LBUTTONDOWN
Start-Sleep -Milliseconds 90
[PM]::PostMessageW($target, 0x0202, [IntPtr]::Zero, $lparam) | Out-Null  # WM_LBUTTONUP
Write-Output "posted to child $target at local $lx,$ly"
