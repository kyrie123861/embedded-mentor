# UIA probe: list elements inside the embedded-mentor window matching a name fragment.
param([string]$Find = "led_config", [int]$Max = 25)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$sig = @'
using System;
using System.Runtime.InteropServices;
public static class EWu {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTu r);
    [StructLayout(LayoutKind.Sequential)] public struct RECTu { public int L, T, R, B; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECTu r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
}
'@
Add-Type -TypeDefinition $sig
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Output "NO PROCESS"; exit 1 }
$cb = [EWu+EnumProc]{ param($h, $l) [EWu]::Callback($h, $l) }
[EWu]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$h = [EWu]::Found
if ($h -eq [IntPtr]::Zero) { Write-Output "NO WINDOW"; exit 1 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $null)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
Write-Output ("total elements: " + $all.Count)
$shown = 0
foreach ($e in $all) {
    $n = $e.Current.Name
    if ($n -and $n.ToLower().Contains($Find.ToLower())) {
        $ct = $e.Current.ControlType.ProgrammaticName
        Write-Output ("HIT: [{0}] '{1}' (id {2})" -f $ct, $n.Substring(0, [Math]::Min(60, $n.Length)), $e.Current.AutomationId)
        $shown++
        if ($shown -ge $Max) { break }
    }
}
if ($shown -eq 0) {
    foreach ($e in $all) {
        $n = $e.Current.Name
        if ($n) { Write-Output ("EL: [{0}] '{1}'" -f $e.Current.ControlType.ProgrammaticName, $n.Substring(0, [Math]::Min(70, $n.Length))) }
    }
}
