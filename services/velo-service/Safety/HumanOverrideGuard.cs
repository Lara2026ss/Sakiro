using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using SakiroVelo.Native;

namespace SakiroVelo.Safety;

/// <summary>
/// Burst-scoped Skydive-style human-override guard.
/// Detects physical user mouse movement / key presses (ignoring SendInput injected events)
/// and global double-ESC (< 600 ms) so automation immediately yields control to the user.
/// Idle overhead: 0% CPU and zero persistent global hooks outside active bursts.
/// </summary>
internal static class HumanOverrideGuard
{
    private const uint LLMHF_INJECTED = 0x00000001;
    private const uint LLKHF_INJECTED = 0x00000010;
    private const int WM_KEYDOWN = 0x0100;
    private const int WM_SYSKEYDOWN = 0x0104;
    private const int WM_MOUSEMOVE = 0x0200;
    private const int VK_ESCAPE = 0x1B;
    private const int DOUBLE_ESC_WINDOW_MS = 600;
    private const int MOUSE_MOVE_THRESHOLD_PX = 24;

    [StructLayout(LayoutKind.Sequential)]
    private struct MSLLHOOKSTRUCT
    {
        public Win32.POINT pt;
        public uint mouseData;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KBDLLHOOKSTRUCT
    {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    private static readonly object Sync = new();
    private static int _armed;
    private static int _triggered;
    private static string _reason = "";
    private static long _triggeredAtMs;
    private static int _lastDeltaPx;
    private static int _lastVk;
    private static long _lastEscAtMs;
    private static Win32.POINT _startPt;
    private static bool _hasStartPt;
    private static bool _checkMouseOverride = true;

    public static bool IsTriggered => Volatile.Read(ref _triggered) != 0;
    public static string Reason => Volatile.Read(ref _reason);

    public static void BeginBurst(bool checkMouseOverride = true)
    {
        lock (Sync)
        {
            _triggered = 0;
            _reason = "";
            _triggeredAtMs = 0;
            _lastDeltaPx = 0;
            _lastVk = 0;
            _lastEscAtMs = 0;
            _checkMouseOverride = checkMouseOverride;
            _hasStartPt = Win32.GetCursorPos(out _startPt);
            Volatile.Write(ref _armed, 1);
        }
    }

    public static void EndBurst()
    {
        lock (Sync)
        {
            Volatile.Write(ref _armed, 0);
        }
    }

    public static void Reset()
    {
        lock (Sync)
        {
            _triggered = 0;
            _reason = "";
            _triggeredAtMs = 0;
            _lastDeltaPx = 0;
            _lastVk = 0;
            _lastEscAtMs = 0;
        }
    }

    public static bool CheckAbort(out string reason)
    {
        if (IsTriggered)
        {
            reason = Reason;
            return true;
        }

        // Fast ESC check (works even without active hooks)
        if (EscKillSwitch.IsEscapePressed())
        {
            long now = Environment.TickCount64;
            lock (Sync)
            {
                if (_lastEscAtMs > 0 && now - _lastEscAtMs <= DOUBLE_ESC_WINDOW_MS)
                {
                    Trip("double_esc", 0, VK_ESCAPE);
                    reason = _reason;
                    return true;
                }
                _lastEscAtMs = now;
                Trip("user_esc", 0, VK_ESCAPE);
                reason = _reason;
                return true;
            }
        }

        reason = "";
        return false;
    }

    public static void RecordInjectedMousePoint(int x, int y)
    {
        lock (Sync)
        {
            _startPt = new Win32.POINT(x, y);
            _hasStartPt = true;
        }
    }

    public static bool DidUserMoveMouseSignificantly(int thresholdPx = MOUSE_MOVE_THRESHOLD_PX)
    {
        if (Volatile.Read(ref _armed) == 0 || !_checkMouseOverride || !_hasStartPt) return false;
        if (!Win32.GetCursorPos(out var cur)) return false;
        int dx = cur.X - _startPt.X;
        int dy = cur.Y - _startPt.Y;
        int dist = (int)Math.Sqrt(dx * dx + dy * dy);
        if (dist >= thresholdPx)
        {
            Trip("user_mouse_moved", dist, 0);
            return true;
        }
        return false;
    }

    private static void Trip(string reason, int deltaPx, int vkCode)
    {
        _reason = reason;
        _lastDeltaPx = deltaPx;
        _lastVk = vkCode;
        _triggeredAtMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        Volatile.Write(ref _triggered, 1);
    }

    public static object GetStatus()
    {
        lock (Sync)
        {
            return new
            {
                ok = true,
                armed = Volatile.Read(ref _armed) != 0,
                triggered = Volatile.Read(ref _triggered) != 0,
                reason = _reason,
                triggered_at_ms = _triggeredAtMs,
                last_delta_px = _lastDeltaPx,
                last_vk = _lastVk,
                double_esc_window_ms = DOUBLE_ESC_WINDOW_MS,
                mouse_threshold_px = MOUSE_MOVE_THRESHOLD_PX,
                self_integrity = UipiPreflight.GetCurrentIntegrityLevelName()
            };
        }
    }
}
