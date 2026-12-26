# Input automation: click / typetext (from UTF-8 file) / keycombo / enter / esc / hotkey
param(
    [Parameter(Mandatory=$true)][string]$Action,
    [int]$X = 0, [int]$Y = 0,
    [string]$TextFile = "",
    [string]$Combo = ""
)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Inp {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTI r);
    [DllImport("user32.dll")] public static extern IntPtr SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [StructLayout(LayoutKind.Sequential)] public struct RECTI { public int L, T, R, B; }
    public static IntPtr AppWin = IntPtr.Zero;
    public static bool AppCb(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECTI r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { AppWin = h; return false; }
        }
        return true;
    }
    public static void FocusApp(int targetPid) {
        var cb = new EnumProc(AppCb);
        EnumWindows(cb, (IntPtr)targetPid);
        if (AppWin == IntPtr.Zero) return;
        if (GetForegroundWindow() == AppWin) return;
        IntPtr fgWin = GetForegroundWindow();
        uint fgDummy = 0; uint appDummy = 0;
        uint fgThread = GetWindowThreadProcessId(fgWin, out fgDummy);
        uint myThread = GetCurrentThreadId();
        uint appThread = GetWindowThreadProcessId(AppWin, out appDummy);
        AttachThreadInput(fgThread, myThread, true);
        AttachThreadInput(appThread, myThread, true);
        ShowWindow(AppWin, 5);
        SetForegroundWindow(AppWin);
        AttachThreadInput(fgThread, myThread, false);
        AttachThreadInput(appThread, myThread, false);
    }
    [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion u; }
    [StructLayout(LayoutKind.Explicit)] public struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }
    [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public UIntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public UIntPtr dwExtraInfo; }
    public const uint INPUT_MOUSE = 0; public const uint INPUT_KEYBOARD = 1;
    public const uint KEYEVENTF_KEYUP = 0x0002; public const uint KEYEVENTF_UNICODE = 0x0004;
    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002; public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public static KEYBDINPUT[] MakeKeyInputs(string s) {
        var keys = new System.Collections.Generic.List<KEYBDINPUT>();
        foreach (char c in s) {
            var down = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE };
            keys.Add(down);
            var up = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
            keys.Add(up);
        }
        return keys.ToArray();
    }
    public static void SendKeys(KEYBDINPUT[] seq) {
        int n = seq.Length;
        var inputs = new INPUT[n];
        for (int i = 0; i < n; i++) { inputs[i].type = INPUT_KEYBOARD; inputs[i].u.ki = seq[i]; }
        SendInputReal((uint)n, inputs, System.Runtime.InteropServices.Marshal.SizeOf(typeof(INPUT)));
    }
    [DllImport("user32.dll", EntryPoint="SendInput")]
    public static extern uint SendInputReal(uint n, INPUT[] pInputs, int cbSize);
    public static void MouseMoveAbs(int x, int y) {
        var inp = new INPUT { type = INPUT_MOUSE };
        inp.u.mi = new MOUSEINPUT { dx = x * 65536 / 1920, dy = y * 65536 / 1080, dwFlags = 0x8000 | 0x4000 };
        var arr = new INPUT[1]; arr[0] = inp;
        SendInputReal(1, arr, System.Runtime.InteropServices.Marshal.SizeOf(typeof(INPUT)));
    }
    public static void TypeText(string s) { SendKeys(MakeKeyInputs(s)); }
    public static void Key(ushort vk, bool up) {
        var seq = new KEYBDINPUT[1];
        seq[0] = new KEYBDINPUT { wVk = vk, dwFlags = up ? KEYEVENTF_KEYUP : (uint)0 };
        SendKeys(seq);
    }
    public static void Click(int x, int y) {
        SetCursorPos(x, y);
        MouseMoveAbs(x, y);
        System.Threading.Thread.Sleep(120);
        MouseMoveAbs(x, y);
        System.Threading.Thread.Sleep(120);
        mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
        System.Threading.Thread.Sleep(60);
        mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
    }
}
"@
[Inp]::SetProcessDPIAware() | Out-Null
$appProc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if ($appProc) { [Inp]::FocusApp($appProc.Id); Start-Sleep -Milliseconds 160 }
switch ($Action) {
    "click" { [Inp]::Click($X, $Y); Write-Output "clicked $X,$Y" }
    "dblclick" { [Inp]::Click($X, $Y); Start-Sleep -Milliseconds 80; [Inp]::Click($X, $Y); Write-Output "dblclicked $X,$Y" }
    "type" {
        if (-not (Test-Path $TextFile)) { Write-Output "TEXTFILE MISSING"; exit 1 }
        $t = [IO.File]::ReadAllText($TextFile, [Text.Encoding]::UTF8).TrimEnd("`r","`n")
        [Inp]::TypeText($t)
        Write-Output "typed $($t.Length) chars"
    }
    "key" {
        # Combo examples: "ctrl+s" "enter" "esc" "ctrl+k" "shift+enter" "alt+f4"
        $map = @{ enter=0x0D; esc=0x1B; tab=0x09; back=0x08; del=0x2E; down=0x28; up=0x26; left=0x25; right=0x27; home=0x24; end=0x23; a=0x41; b=0x42; c=0x43; f=0x46; k=0x4B; n=0x4E; s=0x53; v=0x56; x=0x58; ctrl=0x11; shift=0x10; alt=0x12 }
        $parts = $Combo.ToLower() -split '\+'
        $main = $parts[-1]; $mods = $parts[0..($parts.Count-2)]
        foreach ($m in $mods) { [Inp]::Key($map[$m], $false); Start-Sleep -Milliseconds 30 }
        [Inp]::Key($map[$main], $false); Start-Sleep -Milliseconds 50
        [Inp]::Key($map[$main], $true)
        foreach ($m in $mods) { [Inp]::Key($map[$m], $true) }
        Write-Output "sent $Combo"
    }
    "move" { [Inp]::SetCursorPos($X, $Y) | Out-Null; Write-Output "moved $X,$Y" }
    "wheel" {
        # Wheel: $Y reused as notch count (positive = down, negative = up), hover at X
        Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class WheelH {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
}
"@
        [WheelH]::SetProcessDPIAware() | Out-Null
        [WheelH]::SetCursorPos($X, 500) | Out-Null
        Start-Sleep -Milliseconds 150
        $notches = if ($Y -eq 0) { 5 } else { $Y }
        for ($i = 0; $i -lt [Math]::Abs($notches); $i++) {
            $delta = if ($notches -gt 0) { -120 } else { 120 }
            $u = if ($delta -lt 0) { [uint32]($delta + 4294967296) } else { [uint32]$delta }
            [WheelH]::mouse_event(0x0800, 0, 0, $u, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 120
        }
        Write-Output "wheeled $notches notches at x=$X"
    }
    default { Write-Output "UNKNOWN ACTION"; exit 1 }
}
