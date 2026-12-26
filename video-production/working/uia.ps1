# UIA driver: -List | -Invoke <name> | -Focus <name> | -SetValue <name> <valueFile> | -Dump
param(
    [string]$Mode,
    [string]$Name = "",
    [string]$ValueFile = ""
)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$sig = @'
using System;
using System.Runtime.InteropServices;
public static class EWv {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECTv r);
    [StructLayout(LayoutKind.Sequential)] public struct RECTv { public int L, T, R, B; }
    public static IntPtr Found = IntPtr.Zero;
    public static bool Callback(IntPtr h, IntPtr l) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)l && IsWindowVisible(h)) {
            RECTv r; GetWindowRect(h, out r);
            if ((r.R - r.L) > 400 && (r.B - r.T) > 300) { Found = h; return false; }
        }
        return true;
    }
}
'@
Add-Type -TypeDefinition $sig
$proc = Get-Process embedded-mentor -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Output "NO PROCESS"; exit 1 }
$cb = [EWv+EnumProc]{ param($h, $l) [EWv]::Callback($h, $l) }
[EWv]::EnumWindows($cb, [IntPtr]$proc.Id) | Out-Null
$h = [EWv]::Found
if ($h -eq [IntPtr]::Zero) { Write-Output "NO WINDOW"; exit 1 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)

function Find-ByName($name) {
    foreach ($e in $all) {
        if ($e.Current.Name -eq $name) { return $e }
    }
    foreach ($e in $all) {
        $n = $e.Current.Name
        if ($n -and $n.Contains($name)) { return $e }
    }
    return $null
}

function Find-LastByName($name) {
    $last = $null
    foreach ($e in $all) {
        $n = $e.Current.Name
        if ($n -eq $name -or ($n -and $n.Contains($name))) { $last = $e }
    }
    return $last
}

switch ($Mode) {
  "List" {
    foreach ($e in $all) {
      $n = $e.Current.Name
      if ($n) { Write-Output ("[{0}] '{1}'" -f $e.Current.ControlType.ProgrammaticName.Replace("ControlType.",""), $n.Substring(0, [Math]::Min(70, $n.Length))) }
    }
  }
  "Invoke" {
    $e = Find-ByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    try {
      $pt = $e.GetClickablePoint()
      Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CMv {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
}
"@
      [CMv]::SetProcessDPIAware() | Out-Null
      [CMv]::SetCursorPos([int]$pt.X, [int]$pt.Y) | Out-Null
      Start-Sleep -Milliseconds 220
    } catch {}
    $pat = $null
    if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.InvokePattern]$pat).Invoke()
        Write-Output "INVOKED: $($e.Current.Name)"
    } elseif ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.SelectionItemPattern]$pat).Select()
        Write-Output "SELECTED: $($e.Current.Name)"
    } elseif ($e.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.ExpandCollapsePattern]$pat).Expand()
        Write-Output "EXPANDED: $($e.Current.Name)"
    } elseif ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.TogglePattern]$pat).Toggle()
        Write-Output "TOGGLED: $($e.Current.Name)"
    } else {
        Write-Output "NO PATTERN: $($e.Current.Name)"
    }
  }
  "InvokeLast" {
    $e = Find-LastByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    try {
      $pt = $e.GetClickablePoint()
      Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CMv2 {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
}
"@
      [CMv2]::SetProcessDPIAware() | Out-Null
      [CMv2]::SetCursorPos([int]$pt.X, [int]$pt.Y) | Out-Null
      Start-Sleep -Milliseconds 220
    } catch {}
    $pat = $null
    if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.InvokePattern]$pat).Invoke()
        Write-Output "INVOKED LAST: $($e.Current.Name)"
    } elseif ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.SelectionItemPattern]$pat).Select()
        Write-Output "SELECTED LAST: $($e.Current.Name)"
    } elseif ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.TogglePattern]$pat).Toggle()
        Write-Output "TOGGLED LAST: $($e.Current.Name)"
    } else { Write-Output "NO PATTERN: $($e.Current.Name)" }
  }
  "ClickLeftOf" {
    $e = Find-ByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    $r = $e.Current.BoundingRectangle
    $x = [int]($r.X - 18); $y = [int]($r.Y + $r.Height / 2)
    Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CMv3 {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
}
"@
    [CMv3]::SetProcessDPIAware() | Out-Null
    [CMv3]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 250
    [CMv3]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
    [CMv3]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    Write-Output "CLICKED LEFT OF '$($e.Current.Name)' at $x,$y"
  }
  "GetValue" {
    $e = Find-ByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    $pat = $null
    if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pat)) {
        $v = ([System.Windows.Automation.ValuePattern]$pat).Current.Value
        $out = "D:\Projects\Embedded\video-production\working\uia_value.txt"
        [IO.File]::WriteAllText($out, $v, [Text.Encoding]::UTF8)
        Write-Output "VALUE SAVED ($($v.Length) chars) -> $out"
    } else { Write-Output "NO VALUE PATTERN on '$($e.Current.Name)'"; exit 1 }
  }
  "Focus" {
    $e = Find-ByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    $e.SetFocus()
    Write-Output "FOCUSED: $($e.Current.Name)"
  }
  "SetValue" {
    $e = Find-ByName $Name
    if (-not $e) { Write-Output "NOT FOUND: $Name"; exit 1 }
    $val = [IO.File]::ReadAllText($ValueFile, [Text.Encoding]::UTF8).TrimEnd("`r","`n")
    $pat = $null
    if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pat)) {
        ([System.Windows.Automation.ValuePattern]$pat).SetValue($val)
        Write-Output "SET VALUE on '$($e.Current.Name)': $($val.Length) chars"
    } else { Write-Output "NO VALUE PATTERN on '$($e.Current.Name)'"; exit 1 }
  }
}
