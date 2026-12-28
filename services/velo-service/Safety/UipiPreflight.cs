using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using SakiroVelo.Native;

namespace SakiroVelo.Safety;

/// <summary>
/// Reads Windows TokenIntegrityLevel (Untrusted / Low / Medium / High / System)
/// for both SakiroVelo and a target HWND before injecting input.
/// Prevents silent failures caused by Windows UIPI isolation on elevated windows.
/// </summary>
internal static class UipiPreflight
{
    private const int TokenIntegrityLevel = 25;
    private const uint TOKEN_QUERY = 0x0008;
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    private const uint SECURITY_MANDATORY_UNTRUSTED_RID = 0x0000;
    private const uint SECURITY_MANDATORY_LOW_RID = 0x1000;
    private const uint SECURITY_MANDATORY_MEDIUM_RID = 0x2000;
    private const uint SECURITY_MANDATORY_HIGH_RID = 0x3000;
    private const uint SECURITY_MANDATORY_SYSTEM_RID = 0x4000;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool OpenProcessToken(IntPtr processHandle, uint desiredAccess, out IntPtr tokenHandle);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool GetTokenInformation(
        IntPtr tokenHandle,
        int tokenInformationClass,
        IntPtr tokenInformation,
        uint tokenInformationLength,
        out uint returnLength);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern IntPtr GetSidSubAuthorityCount(IntPtr pSid);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern IntPtr GetSidSubAuthority(IntPtr pSid, uint nSubAuthority);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    [StructLayout(LayoutKind.Sequential)]
    private struct TOKEN_MANDATORY_LABEL
    {
        public IntPtr Sid;
        public uint Attributes;
    }

    public static uint GetProcessIntegrityRid(IntPtr processHandle)
    {
        if (processHandle == IntPtr.Zero) return SECURITY_MANDATORY_MEDIUM_RID;
        if (!OpenProcessToken(processHandle, TOKEN_QUERY, out IntPtr tok))
        {
            return Marshal.GetLastWin32Error() == 5
                ? SECURITY_MANDATORY_HIGH_RID
                : SECURITY_MANDATORY_MEDIUM_RID;
        }
        try
        {
            GetTokenInformation(tok, TokenIntegrityLevel, IntPtr.Zero, 0, out uint needed);
            if (needed == 0) return SECURITY_MANDATORY_MEDIUM_RID;
            IntPtr buf = Marshal.AllocHGlobal((int)needed);
            try
            {
                if (!GetTokenInformation(tok, TokenIntegrityLevel, buf, needed, out _))
                    return SECURITY_MANDATORY_MEDIUM_RID;
                var label = Marshal.PtrToStructure<TOKEN_MANDATORY_LABEL>(buf);
                if (label.Sid == IntPtr.Zero) return SECURITY_MANDATORY_MEDIUM_RID;
                IntPtr countPtr = GetSidSubAuthorityCount(label.Sid);
                if (countPtr == IntPtr.Zero) return SECURITY_MANDATORY_MEDIUM_RID;
                byte subCount = Marshal.ReadByte(countPtr);
                if (subCount == 0) return SECURITY_MANDATORY_MEDIUM_RID;
                IntPtr ridPtr = GetSidSubAuthority(label.Sid, (uint)(subCount - 1));
                return ridPtr == IntPtr.Zero ? SECURITY_MANDATORY_MEDIUM_RID : (uint)Marshal.ReadInt32(ridPtr);
            }
            finally
            {
                Marshal.FreeHGlobal(buf);
            }
        }
        finally
        {
            CloseHandle(tok);
        }
    }

    public static string IntegrityName(uint rid)
    {
        if (rid >= SECURITY_MANDATORY_SYSTEM_RID) return "system";
        if (rid >= SECURITY_MANDATORY_HIGH_RID) return "high";
        if (rid >= SECURITY_MANDATORY_MEDIUM_RID) return "medium";
        if (rid >= SECURITY_MANDATORY_LOW_RID) return "low";
        return "untrusted";
    }

    public static string GetCurrentIntegrityLevelName()
    {
        try
        {
            using var self = Process.GetCurrentProcess();
            return IntegrityName(GetProcessIntegrityRid(self.Handle));
        }
        catch
        {
            return "medium";
        }
    }

    public static object CheckWindow(IntPtr hwnd)
    {
        uint selfRid = SECURITY_MANDATORY_MEDIUM_RID;
        try
        {
            using var self = Process.GetCurrentProcess();
            selfRid = GetProcessIntegrityRid(self.Handle);
        }
        catch { }

        if (hwnd == IntPtr.Zero || !Win32.IsWindow(hwnd))
        {
            return new
            {
                ok = true,
                valid_window = false,
                blocked = false,
                self_integrity = IntegrityName(selfRid),
                target_integrity = "unknown"
            };
        }

        Win32.GetWindowThreadProcessId(hwnd, out uint pid);
        if (pid == 0)
        {
            return new
            {
                ok = true,
                valid_window = true,
                blocked = false,
                self_integrity = IntegrityName(selfRid),
                target_integrity = "unknown"
            };
        }

        uint targetRid = SECURITY_MANDATORY_MEDIUM_RID;
        IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (hProc == IntPtr.Zero)
        {
            int err = Marshal.GetLastWin32Error();
            if (err == 5) targetRid = SECURITY_MANDATORY_HIGH_RID;
        }
        else
        {
            try { targetRid = GetProcessIntegrityRid(hProc); }
            finally { CloseHandle(hProc); }
        }

        bool blocked = targetRid > selfRid;
        return new
        {
            ok = !blocked,
            valid_window = true,
            blocked,
            hwnd = (long)hwnd,
            pid,
            self_integrity = IntegrityName(selfRid),
            target_integrity = IntegrityName(targetRid),
            error_code = blocked ? "UIPI_ELEVATED" : "",
            hint = blocked ? "La ventana objetivo corre con privilegios elevados (High/System). Usa una app no elevada o ejecuta SakiroVelo como Admin." : ""
        };
    }
}
