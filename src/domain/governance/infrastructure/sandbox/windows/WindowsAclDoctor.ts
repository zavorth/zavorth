import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { z } from 'zod';
import { ZavorthPublicError, type PublicErrorDetail } from '../../../../../contracts/public/errors.js';
import { logger } from '../../../../../logger.js';

export const WindowsAclErrorCode = {
  OS_NOT_SUPPORTED: 'UNSUPPORTED_PLATFORM',
  UNSUPPORTED_PLATFORM: 'UNSUPPORTED_PLATFORM',
  DRIVER_UNAVAILABLE: 'POWERSHELL_UNAVAILABLE',
  POWERSHELL_UNAVAILABLE: 'POWERSHELL_UNAVAILABLE',
  POWERSHELL_CONSTRAINED_LANGUAGE: 'POWERSHELL_CONSTRAINED_LANGUAGE',
  UNSUPPORTED_FILESYSTEM: 'UNSUPPORTED_FILESYSTEM',
  REPARSE_POINT_REFUSED: 'REPARSE_POINT_REFUSED',
  DANGEROUS_ROOT_REFUSED: 'DANGEROUS_ROOT_REFUSED',
  PATH_BOUNDARY_VIOLATION: 'PATH_BOUNDARY_VIOLATION',
  PATH_TRAVERSAL_DETECTED: 'PATH_BOUNDARY_VIOLATION',
  INSUFFICIENT_ACL_RIGHTS: 'INSUFFICIENT_ACL_RIGHTS',
  UNSUPPORTED_LANGUAGE: 'UNSUPPORTED_LANGUAGE',
  TOKEN_CREATION_FAILED: 'WIN32_API_FAILURE',
  ACL_APPLICATION_FAILED: 'INSUFFICIENT_ACL_RIGHTS',
  PROCESS_SPAWN_FAILED: 'WIN32_API_FAILURE',
  WIN32_API_FAILURE: 'WIN32_API_FAILURE',
  INVALID_REQUEST: 'INVALID_REQUEST',
  EXECUTION_TIMEOUT: 'EXECUTION_TIMEOUT',
} as const;

export type WindowsAclErrorCode =
  | (typeof WindowsAclErrorCode)[keyof typeof WindowsAclErrorCode]
  | 'UNSUPPORTED_PLATFORM'
  | 'POWERSHELL_UNAVAILABLE'
  | 'POWERSHELL_CONSTRAINED_LANGUAGE'
  | 'UNSUPPORTED_FILESYSTEM'
  | 'REPARSE_POINT_REFUSED'
  | 'DANGEROUS_ROOT_REFUSED'
  | 'PATH_BOUNDARY_VIOLATION'
  | 'INSUFFICIENT_ACL_RIGHTS'
  | 'UNSUPPORTED_LANGUAGE'
  | 'WIN32_API_FAILURE'
  | 'INVALID_REQUEST'
  | 'EXECUTION_TIMEOUT';

export class WindowsAclSandboxError extends ZavorthPublicError {
  public readonly aclCode: WindowsAclErrorCode;
  public readonly recoveryAction: string;

  public constructor(
    aclCode: WindowsAclErrorCode,
    message: string,
    recoveryAction: string,
    statusCode = 500,
    details?: PublicErrorDetail[],
  ) {
    super(statusCode, `WINDOWS_ACL_${aclCode}`, message, details);
    this.name = 'WindowsAclSandboxError';
    this.aclCode = aclCode;
    this.recoveryAction = recoveryAction;
  }
}

export const windowsAclModeSchema = z.enum(['workspace-write', 'read-only']);
export type WindowsAclMode = z.infer<typeof windowsAclModeSchema>;

export const daclBackupRecordSchema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1),
    targetPath: z.string().min(1),
    sddl: z.string().min(1),
    createdAt: z.string().min(1),
    pid: z.number().int().positive(),
    sha256: z.string().min(16),
  })
  .strict();

export type DaclBackupRecord = z.infer<typeof daclBackupRecordSchema>;

export type WindowsAclDiagnosticStatus = 'ok' | 'warning' | 'error' | 'unsupported';

export interface WindowsAclCheckItem {
  readonly id: string;
  readonly name: string;
  readonly status: WindowsAclDiagnosticStatus;
  readonly detail: string;
  readonly recoveryAction?: string;
}

export interface WindowsHostProbeResult {
  readonly supported: boolean;
  readonly platform: NodeJS.Platform;
  readonly powershellPath: string | null;
  readonly languageMode: string | null;
  readonly filesystem: string | null;
  readonly isNtfs: boolean;
  readonly isReparsePoint: boolean;
  readonly hasWriteDac: boolean;
  readonly hasWriteOwner: boolean;
  readonly jobObjectSupported: boolean;
  readonly foreignPackageSids: readonly string[];
  readonly failureCode?: WindowsAclErrorCode;
  readonly failureReason?: string;
  readonly recoveryAction?: string;
}

export interface WindowsAclDoctorReport {
  readonly checkedAt: string;
  readonly platform: NodeJS.Platform;
  readonly targetPath: string;
  readonly canRun: boolean;
  readonly status: 'ready' | 'unsupported' | 'degraded' | 'blocked';
  readonly checks: readonly WindowsAclCheckItem[];
  readonly pendingBackups: readonly string[];
  readonly recoveryAction: string | null;
  readonly limitations: readonly string[];
}

export interface DaclRestoreVerification {
  readonly backupId: string;
  readonly targetPath: string;
  readonly restored: boolean;
  readonly verified: boolean;
  readonly beforeRestoreSddl: string;
  readonly afterRestoreSddl: string;
  readonly detail: string;
}

export interface DaclRoundTripCheckResult {
  readonly passed: boolean;
  readonly probeDir: string;
  readonly baselineSddl: string;
  readonly mutatedSddl: string;
  readonly restoredSddl: string;
  readonly lowLabelCleared: boolean;
  readonly detail: string;
}

export interface DaclRecoveryReport {
  readonly scannedDir: string;
  readonly totalBackups: number;
  readonly recovered: readonly DaclRestoreVerification[];
  readonly skippedActive: readonly string[];
  readonly failures: readonly { readonly file: string; readonly error: string }[];
}

export interface WindowsConfinedExecParams {
  readonly runId: string;
  readonly mode: WindowsAclMode;
  readonly workspaceDir: string;
  readonly privateTempDir: string;
  readonly writeSid: string;
  readonly tempWriteSid: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  readonly lockDir: string;
  readonly backupDir: string;
  readonly keepWorkspaceGrant: boolean;
}

export interface WindowsConfinedExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly pid: number | null;
  readonly daclBackupRestored: boolean;
  readonly backupFilePath: string | null;
}

/**
 * Isolation driver port separating sandbox policy/lifecycle from the host
 * Win32 mechanism so the backend can be swapped cleanly without changing callers.
 */
export interface IWindowsIsolationDriver {
  isSupportedSync(): boolean;
  probeHost(targetPath: string): Promise<WindowsHostProbeResult>;
  snapshotSecurity(targetPath: string): Promise<string>;
  restoreSecurity(targetPath: string, sddl: string): Promise<void>;
  grantWriteAndLowLabel(targetPath: string, capabilitySid: string): Promise<void>;
  revokeWriteSid(targetPath: string, capabilitySid: string): Promise<void>;
  runConfined(params: WindowsConfinedExecParams): Promise<WindowsConfinedExecResult>;
}

export const WINDOWS_ACL_LIMITATIONS: readonly string[] = [
  'Confines filesystem writes and deletes using a Win32 WRITE_RESTRICTED token, Low mandatory integrity label (S-1-16-4096), and container-inherited FILE_DELETE_CHILD deny.',
  'Confines child and grandchild process trees inside a Win32 Job Object (JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE and TerminateJobObject).',
  'Does NOT provide VM hypervisor isolation, network virtualization/firewalling, or full cross-directory read isolation; caller-readable files remain readable unless restricted by separate ACLs.',
  'Requires an NTFS volume with WRITE_DAC and WRITE_OWNER permissions on writable roots and PowerShell FullLanguage mode.',
];

const WIN32_CSHARP_SOURCE = String.raw`
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace ZavorthWindowsAcl {
  public static class NativeHost {
    public const uint TOKEN_ASSIGN_PRIMARY = 0x0001;
    public const uint TOKEN_DUPLICATE = 0x0002;
    public const uint TOKEN_QUERY = 0x0008;
    public const uint TOKEN_ADJUST_DEFAULT = 0x0080;

    public const uint DISABLE_MAX_PRIVILEGE = 0x1;
    public const uint WRITE_RESTRICTED = 0x8;

    public const uint SE_GROUP_LOGON_ID = 0xC0000000;
    public const uint SE_GROUP_INTEGRITY = 0x00000020;

    public const int TokenGroups = 2;
    public const int TokenDefaultDacl = 6;
    public const int TokenIntegrityLevel = 25;

    public const int WinWorldSid = 1;
    public const int WinLowLabelSid = 66;

    public const int SE_FILE_OBJECT = 1;
    public const uint DACL_SECURITY_INFORMATION = 0x00000004;
    public const uint LABEL_SECURITY_INFORMATION = 0x00000010;
    public const uint PROTECTED_DACL_SECURITY_INFORMATION = 0x80000000;
    public const uint UNPROTECTED_DACL_SECURITY_INFORMATION = 0x20000000;
    public const uint SDDL_REVISION_1 = 1;

    public const uint SYSTEM_MANDATORY_LABEL_NO_WRITE_UP = 0x00000001;
    public const byte ACL_REVISION = 2;

    public const uint READ_CONTROL = 0x00020000;
    public const uint WRITE_DAC = 0x00040000;
    public const uint WRITE_OWNER = 0x00080000;
    public const uint FILE_GENERIC_WRITE = 0x00120116;
    public const uint STANDARD_RIGHTS_WRITE = 0x00020000;
    public const uint DELETE = 0x00010000;
    public const uint FILE_DELETE_CHILD = 0x0040;
    public const uint GRANT_MASK = (FILE_GENERIC_WRITE | DELETE | FILE_DELETE_CHILD) & ~STANDARD_RIGHTS_WRITE;
    public const uint FILE_ALL_ACCESS = 0x1F01FF;

    public const uint SUB_CONTAINERS_AND_OBJECTS_INHERIT = 0x3;
    public const uint CONTAINER_INHERIT_ACE = 0x2;

    public const int GRANT_ACCESS = 1;
    public const int DENY_ACCESS = 3;
    public const int REVOKE_ACCESS = 4;
    public const int TRUSTEE_IS_SID = 0;
    public const int TRUSTEE_IS_UNKNOWN = 0;
    public const int NO_MULTIPLE_TRUSTEE = 0;

    public const uint STARTF_USESTDHANDLES = 0x00000100;
    public const uint STARTF_USESHOWWINDOW = 0x00000001;
    public const short SW_HIDE = 0;
    public const uint CREATE_SUSPENDED = 0x00000004;
    public const uint CREATE_UNICODE_ENVIRONMENT = 0x00000400;
    public const uint HANDLE_FLAG_INHERIT = 0x00000001;

    public const int JobObjectExtendedLimitInformation = 9;
    public const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
    public const uint WAIT_TIMEOUT = 0x00000102;
    public const uint LPTR = 0x0040;
    public const ushort SE_DACL_PROTECTED = 0x1000;
    public const uint FILE_FLAG_BACKUP_SEMANTICS = 0x02000000;
    public const uint FILE_FLAG_OPEN_REPARSE_POINT = 0x00200000;
    public const uint OPEN_EXISTING = 3;
    public const uint FILE_SHARE_ALL = 7;

    [StructLayout(LayoutKind.Sequential)]
    public struct SID_AND_ATTRIBUTES {
      public IntPtr Sid;
      public uint Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct TOKEN_MANDATORY_LABEL {
      public SID_AND_ATTRIBUTES Label;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct TRUSTEE_W {
      public IntPtr pMultipleTrustee;
      public int MultipleTrusteeOperation;
      public int TrusteeForm;
      public int TrusteeType;
      public IntPtr ptstrName;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct EXPLICIT_ACCESS_W {
      public uint grfAccessPermissions;
      public int grfAccessMode;
      public uint grfInheritance;
      public TRUSTEE_W Trustee;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct SECURITY_ATTRIBUTES {
      public int nLength;
      public IntPtr lpSecurityDescriptor;
      public int bInheritHandle;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct STARTUPINFOW {
      public int cb;
      public string lpReserved;
      public string lpDesktop;
      public string lpTitle;
      public int dwX;
      public int dwY;
      public int dwXSize;
      public int dwYSize;
      public int dwXCountChars;
      public int dwYCountChars;
      public int dwFillAttribute;
      public int dwFlags;
      public short wShowWindow;
      public short cbReserved2;
      public IntPtr lpReserved2;
      public IntPtr hStdInput;
      public IntPtr hStdOutput;
      public IntPtr hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct PROCESS_INFORMATION {
      public IntPtr hProcess;
      public IntPtr hThread;
      public uint dwProcessId;
      public uint dwThreadId;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
      public long PerProcessUserTimeLimit;
      public long PerJobUserTimeLimit;
      public uint LimitFlags;
      public UIntPtr MinimumWorkingSetSize;
      public UIntPtr MaximumWorkingSetSize;
      public uint ActiveProcessLimit;
      public UIntPtr Affinity;
      public uint PriorityClass;
      public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct IO_COUNTERS {
      public ulong ReadOperationCount;
      public ulong WriteOperationCount;
      public ulong OtherOperationCount;
      public ulong ReadTransferCount;
      public ulong WriteTransferCount;
      public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
      public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
      public IO_COUNTERS IoInfo;
      public UIntPtr ProcessMemoryLimit;
      public UIntPtr JobMemoryLimit;
      public UIntPtr PeakProcessMemoryUsed;
      public UIntPtr PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr GetCurrentProcess();

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr hObject);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr LocalAlloc(uint uFlags, UIntPtr uBytes);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr LocalFree(IntPtr hMem);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CreateFileW(
      string lpFileName,
      uint dwDesiredAccess,
      uint dwShareMode,
      IntPtr lpSecurityAttributes,
      uint dwCreationDisposition,
      uint dwFlagsAndAttributes,
      IntPtr hTemplateFile);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool GetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, IntPtr TokenInformation, uint TokenInformationLength, out uint ReturnLength);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool SetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, IntPtr TokenInformation, uint TokenInformationLength);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool CreateWellKnownSid(int WellKnownSidType, IntPtr DomainSid, IntPtr pSid, ref uint cbSid);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool ConvertStringSidToSidW(string StringSid, out IntPtr Sid);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern uint GetLengthSid(IntPtr pSid);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool CopySid(uint nDestinationSidLength, IntPtr pDestinationSid, IntPtr pSourceSid);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool CreateRestrictedToken(
      IntPtr ExistingTokenHandle,
      uint Flags,
      uint DisableSidCount,
      IntPtr SidsToDisable,
      uint DeletePrivilegeCount,
      IntPtr PrivilegesToDelete,
      uint RestrictedSidCount,
      [In] SID_AND_ATTRIBUTES[] SidsToRestrict,
      out IntPtr NewTokenHandle);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    public static extern uint GetNamedSecurityInfoW(
      string pObjectName,
      int ObjectType,
      uint SecurityInfo,
      out IntPtr ppsidOwner,
      out IntPtr ppsidGroup,
      out IntPtr ppDacl,
      out IntPtr ppSacl,
      out IntPtr ppSecurityDescriptor);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    public static extern uint SetNamedSecurityInfoW(
      string pObjectName,
      int ObjectType,
      uint SecurityInfo,
      IntPtr psidOwner,
      IntPtr psidGroup,
      IntPtr pDacl,
      IntPtr pSacl);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    public static extern uint SetEntriesInAclW(
      uint cCountOfExplicitEntries,
      [In] EXPLICIT_ACCESS_W[] pListOfExplicitEntries,
      IntPtr OldAcl,
      out IntPtr NewAcl);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool InitializeAcl(IntPtr pAcl, uint nAclLength, uint dwAclRevision);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool AddMandatoryAce(IntPtr pAcl, uint dwAceRevision, uint AceFlags, uint MandatoryPolicy, IntPtr pLabelSid);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool ConvertSecurityDescriptorToStringSecurityDescriptorW(
      IntPtr SecurityDescriptor,
      uint RequestedStringSDRevision,
      uint SecurityInformation,
      out IntPtr StringSecurityDescriptor,
      out uint StringSecurityDescriptorLen);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(
      string StringSecurityDescriptor,
      uint StringSDRevision,
      out IntPtr SecurityDescriptor,
      out uint SecurityDescriptorSize);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool GetSecurityDescriptorDacl(
      IntPtr pSecurityDescriptor,
      out bool lpbDaclPresent,
      out IntPtr pDacl,
      out bool lpbDaclDefaulted);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool GetSecurityDescriptorSacl(
      IntPtr pSecurityDescriptor,
      out bool lpbSaclPresent,
      out IntPtr pSacl,
      out bool lpbSaclDefaulted);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool GetSecurityDescriptorControl(
      IntPtr pSecurityDescriptor,
      out ushort pControl,
      out uint lpdwRevision);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetInformationJobObject(IntPtr hJob, int JobObjectInfoClass, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool TerminateJobObject(IntPtr hJob, uint uExitCode);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CreatePipe(out IntPtr hReadPipe, out IntPtr hWritePipe, ref SECURITY_ATTRIBUTES lpPipeAttributes, uint nSize);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetHandleInformation(IntPtr hObject, uint dwMask, uint dwFlags);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CreateProcessAsUserW(
      IntPtr hToken,
      string lpApplicationName,
      StringBuilder lpCommandLine,
      IntPtr lpProcessAttributes,
      IntPtr lpThreadAttributes,
      bool bInheritHandles,
      uint dwCreationFlags,
      IntPtr lpEnvironment,
      string lpCurrentDirectory,
      ref STARTUPINFOW lpStartupInfo,
      out PROCESS_INFORMATION lpProcessInformation);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint ResumeThread(IntPtr hThread);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool GetExitCodeProcess(IntPtr hProcess, out uint lpExitCode);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool ReadFile(IntPtr hFile, byte[] lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);

    public static bool HasEffectiveAccess(string targetPath, uint accessMask) {
      IntPtr invalid = new IntPtr(-1);
      IntPtr handle = CreateFileW(
        targetPath,
        accessMask,
        FILE_SHARE_ALL,
        IntPtr.Zero,
        OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
        IntPtr.Zero);
      if (handle != invalid && handle != IntPtr.Zero) {
        CloseHandle(handle);
        return true;
      }
      int err = Marshal.GetLastWin32Error();
      if (err == 5) return false;
      throw new Win32Exception(err, "CreateFileW access probe failed on " + targetPath);
    }

    public static bool ProbeKillOnCloseJob() {
      IntPtr job = CreateJobObjectW(IntPtr.Zero, null);
      if (job == IntPtr.Zero) return false;
      try {
        int infoSize = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr infoPtr = Marshal.AllocHGlobal(infoSize);
        try {
          for (int i = 0; i < infoSize; i++) Marshal.WriteByte(infoPtr, i, 0);
          var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
            BasicLimitInformation = new JOBOBJECT_BASIC_LIMIT_INFORMATION {
              LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            }
          };
          Marshal.StructureToPtr(info, infoPtr, false);
          return SetInformationJobObject(job, JobObjectExtendedLimitInformation, infoPtr, (uint)infoSize);
        } finally {
          Marshal.FreeHGlobal(infoPtr);
        }
      } finally {
        CloseHandle(job);
      }
    }

    public static string SnapshotSecuritySddl(string targetPath) {
      IntPtr owner, group, dacl, sacl, sd;
      uint err = GetNamedSecurityInfoW(
        targetPath,
        SE_FILE_OBJECT,
        DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION,
        out owner, out group, out dacl, out sacl, out sd);
      if (err != 0) throw new Win32Exception((int)err, "GetNamedSecurityInfoW failed on " + targetPath);
      try {
        IntPtr sddlPtr;
        uint sddlLen;
        if (!ConvertSecurityDescriptorToStringSecurityDescriptorW(
          sd, SDDL_REVISION_1, DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION, out sddlPtr, out sddlLen)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertSecurityDescriptorToStringSecurityDescriptorW failed on " + targetPath);
        }
        try {
          return Marshal.PtrToStringUni(sddlPtr);
        } finally {
          LocalFree(sddlPtr);
        }
      } finally {
        LocalFree(sd);
      }
    }

    public static void RestoreSecuritySddl(string targetPath, string sddl) {
      IntPtr sd;
      uint sdSize;
      if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1, out sd, out sdSize)) {
        throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSecurityDescriptorToSecurityDescriptorW failed");
      }
      try {
        bool daclPresent, daclDefaulted, saclPresent, saclDefaulted;
        IntPtr dacl, sacl;
        if (!GetSecurityDescriptorDacl(sd, out daclPresent, out dacl, out daclDefaulted)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "GetSecurityDescriptorDacl failed");
        }
        if (!GetSecurityDescriptorSacl(sd, out saclPresent, out sacl, out saclDefaulted)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "GetSecurityDescriptorSacl failed");
        }
        ushort control;
        uint rev;
        if (!GetSecurityDescriptorControl(sd, out control, out rev)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "GetSecurityDescriptorControl failed");
        }
        uint secInfo = DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION;
        secInfo |= ((control & SE_DACL_PROTECTED) != 0)
          ? PROTECTED_DACL_SECURITY_INFORMATION
          : UNPROTECTED_DACL_SECURITY_INFORMATION;
        uint err = SetNamedSecurityInfoW(
          targetPath,
          SE_FILE_OBJECT,
          secInfo,
          IntPtr.Zero,
          IntPtr.Zero,
          daclPresent ? dacl : IntPtr.Zero,
          saclPresent ? sacl : IntPtr.Zero);
        if (err != 0) throw new Win32Exception((int)err, "SetNamedSecurityInfoW restore failed on " + targetPath);
      } finally {
        LocalFree(sd);
      }
    }

    public static IntPtr MakeWellKnownSidPtr(int sidType) {
      uint size = 68;
      IntPtr sid = Marshal.AllocHGlobal((int)size);
      if (!CreateWellKnownSid(sidType, IntPtr.Zero, sid, ref size)) {
        int err = Marshal.GetLastWin32Error();
        Marshal.FreeHGlobal(sid);
        throw new Win32Exception(err, "CreateWellKnownSid failed");
      }
      return sid;
    }

    public static void GrantWriteAndLowLabel(string targetPath, string capabilitySidStr) {
      IntPtr capSid = IntPtr.Zero, worldSid = IntPtr.Zero, lowSid = IntPtr.Zero;
      IntPtr owner, group, oldDacl, oldSacl, sd = IntPtr.Zero, newDacl = IntPtr.Zero, labelAcl = IntPtr.Zero;
      try {
        if (!ConvertStringSidToSidW(capabilitySidStr, out capSid)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW failed: " + capabilitySidStr);
        }
        worldSid = MakeWellKnownSidPtr(WinWorldSid);
        lowSid = MakeWellKnownSidPtr(WinLowLabelSid);
        uint err = GetNamedSecurityInfoW(
          targetPath,
          SE_FILE_OBJECT,
          DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION,
          out owner, out group, out oldDacl, out oldSacl, out sd);
        if (err != 0) throw new Win32Exception((int)err, "GetNamedSecurityInfoW failed on " + targetPath);
        var entries = new EXPLICIT_ACCESS_W[2];
        entries[0] = new EXPLICIT_ACCESS_W {
          grfAccessPermissions = FILE_DELETE_CHILD,
          grfAccessMode = DENY_ACCESS,
          grfInheritance = CONTAINER_INHERIT_ACE,
          Trustee = new TRUSTEE_W {
            MultipleTrusteeOperation = NO_MULTIPLE_TRUSTEE,
            TrusteeForm = TRUSTEE_IS_SID,
            TrusteeType = TRUSTEE_IS_UNKNOWN,
            ptstrName = worldSid
          }
        };
        entries[1] = new EXPLICIT_ACCESS_W {
          grfAccessPermissions = GRANT_MASK,
          grfAccessMode = GRANT_ACCESS,
          grfInheritance = SUB_CONTAINERS_AND_OBJECTS_INHERIT,
          Trustee = new TRUSTEE_W {
            MultipleTrusteeOperation = NO_MULTIPLE_TRUSTEE,
            TrusteeForm = TRUSTEE_IS_SID,
            TrusteeType = TRUSTEE_IS_UNKNOWN,
            ptstrName = capSid
          }
        };
        err = SetEntriesInAclW(2, entries, oldDacl, out newDacl);
        if (err != 0) throw new Win32Exception((int)err, "SetEntriesInAclW failed on " + targetPath);
        uint lowSidLen = GetLengthSid(lowSid);
        uint aclLen = 8 + 8 + lowSidLen;
        labelAcl = LocalAlloc(LPTR, (UIntPtr)aclLen);
        if (labelAcl == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "LocalAlloc labelAcl failed");
        if (!InitializeAcl(labelAcl, aclLen, ACL_REVISION)) throw new Win32Exception(Marshal.GetLastWin32Error(), "InitializeAcl failed");
        if (!AddMandatoryAce(labelAcl, ACL_REVISION, SUB_CONTAINERS_AND_OBJECTS_INHERIT, SYSTEM_MANDATORY_LABEL_NO_WRITE_UP, lowSid)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "AddMandatoryAce failed");
        }
        if (sd != IntPtr.Zero) { LocalFree(sd); sd = IntPtr.Zero; }
        err = SetNamedSecurityInfoW(
          targetPath,
          SE_FILE_OBJECT,
          DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION,
          IntPtr.Zero,
          IntPtr.Zero,
          newDacl,
          labelAcl);
        if (err != 0) throw new Win32Exception((int)err, "SetNamedSecurityInfoW grant failed on " + targetPath);
      } finally {
        if (sd != IntPtr.Zero) LocalFree(sd);
        if (newDacl != IntPtr.Zero) LocalFree(newDacl);
        if (labelAcl != IntPtr.Zero) LocalFree(labelAcl);
        if (capSid != IntPtr.Zero) LocalFree(capSid);
        if (worldSid != IntPtr.Zero) Marshal.FreeHGlobal(worldSid);
        if (lowSid != IntPtr.Zero) Marshal.FreeHGlobal(lowSid);
      }
    }

    public static void RevokeCapabilitySid(string targetPath, string capabilitySidStr) {
      IntPtr capSid = IntPtr.Zero;
      IntPtr owner, group, oldDacl, oldSacl, sd = IntPtr.Zero, newDacl = IntPtr.Zero;
      try {
        if (!ConvertStringSidToSidW(capabilitySidStr, out capSid)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW failed: " + capabilitySidStr);
        }
        uint err = GetNamedSecurityInfoW(
          targetPath,
          SE_FILE_OBJECT,
          DACL_SECURITY_INFORMATION,
          out owner, out group, out oldDacl, out oldSacl, out sd);
        if (err != 0) throw new Win32Exception((int)err, "GetNamedSecurityInfoW failed on " + targetPath);
        var entries = new EXPLICIT_ACCESS_W[1];
        entries[0] = new EXPLICIT_ACCESS_W {
          grfAccessPermissions = 0,
          grfAccessMode = REVOKE_ACCESS,
          grfInheritance = SUB_CONTAINERS_AND_OBJECTS_INHERIT,
          Trustee = new TRUSTEE_W {
            MultipleTrusteeOperation = NO_MULTIPLE_TRUSTEE,
            TrusteeForm = TRUSTEE_IS_SID,
            TrusteeType = TRUSTEE_IS_UNKNOWN,
            ptstrName = capSid
          }
        };
        err = SetEntriesInAclW(1, entries, oldDacl, out newDacl);
        if (err != 0) throw new Win32Exception((int)err, "SetEntriesInAclW(REVOKE_ACCESS) failed on " + targetPath);
        if (sd != IntPtr.Zero) { LocalFree(sd); sd = IntPtr.Zero; }
        err = SetNamedSecurityInfoW(
          targetPath,
          SE_FILE_OBJECT,
          DACL_SECURITY_INFORMATION,
          IntPtr.Zero,
          IntPtr.Zero,
          newDacl,
          IntPtr.Zero);
        if (err != 0) throw new Win32Exception((int)err, "SetNamedSecurityInfoW revoke failed on " + targetPath);
      } finally {
        if (sd != IntPtr.Zero) LocalFree(sd);
        if (newDacl != IntPtr.Zero) LocalFree(newDacl);
        if (capSid != IntPtr.Zero) LocalFree(capSid);
      }
    }

    private static IntPtr FindLogonSid(IntPtr token) {
      uint needed = 0;
      GetTokenInformation(token, TokenGroups, IntPtr.Zero, 0, out needed);
      if (needed == 0) throw new Win32Exception(Marshal.GetLastWin32Error(), "GetTokenInformation(TokenGroups) size failed");
      IntPtr buf = Marshal.AllocHGlobal((int)needed);
      try {
        if (!GetTokenInformation(token, TokenGroups, buf, needed, out needed)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "GetTokenInformation(TokenGroups) failed");
        }
        uint count = (uint)Marshal.ReadInt32(buf);
        int structSize = Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES));
        for (int i = 0; i < count; i++) {
          var item = (SID_AND_ATTRIBUTES)Marshal.PtrToStructure(IntPtr.Add(buf, IntPtr.Size + i * structSize), typeof(SID_AND_ATTRIBUTES));
          if ((item.Attributes & SE_GROUP_LOGON_ID) == SE_GROUP_LOGON_ID && item.Sid != IntPtr.Zero) {
            uint len = GetLengthSid(item.Sid);
            IntPtr copy = Marshal.AllocHGlobal((int)len);
            if (!CopySid(len, copy, item.Sid)) {
              int err = Marshal.GetLastWin32Error();
              Marshal.FreeHGlobal(copy);
              throw new Win32Exception(err, "CopySid failed");
            }
            return copy;
          }
        }
        throw new InvalidOperationException("No logon SID found in process token");
      } finally {
        Marshal.FreeHGlobal(buf);
      }
    }

    public static IntPtr CreateWriteRestrictedLowToken(string[] capabilitySids, string defaultDaclSid) {
      IntPtr currentToken = IntPtr.Zero, restrictedToken = IntPtr.Zero;
      IntPtr logonSid = IntPtr.Zero, worldSid = IntPtr.Zero, lowSid = IntPtr.Zero, defaultSid = IntPtr.Zero;
      var parsedCaps = new List<IntPtr>();
      try {
        if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_DUPLICATE | TOKEN_ADJUST_DEFAULT | TOKEN_ASSIGN_PRIMARY, out currentToken)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "OpenProcessToken failed");
        }
        logonSid = FindLogonSid(currentToken);
        worldSid = MakeWellKnownSidPtr(WinWorldSid);
        lowSid = MakeWellKnownSidPtr(WinLowLabelSid);
        var restrictList = new List<SID_AND_ATTRIBUTES> {
          new SID_AND_ATTRIBUTES { Sid = logonSid, Attributes = 0 },
          new SID_AND_ATTRIBUTES { Sid = worldSid, Attributes = 0 }
        };
        foreach (string s in capabilitySids) {
          if (string.IsNullOrEmpty(s)) continue;
          IntPtr sidPtr;
          if (!ConvertStringSidToSidW(s, out sidPtr)) throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW failed: " + s);
          parsedCaps.Add(sidPtr);
          restrictList.Add(new SID_AND_ATTRIBUTES { Sid = sidPtr, Attributes = 0 });
        }
        if (!CreateRestrictedToken(currentToken, DISABLE_MAX_PRIVILEGE | WRITE_RESTRICTED, 0, IntPtr.Zero, 0, IntPtr.Zero, (uint)restrictList.Count, restrictList.ToArray(), out restrictedToken)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateRestrictedToken failed");
        }
        uint lowSidLen = GetLengthSid(lowSid);
        IntPtr tmlPtr = Marshal.AllocHGlobal(16 + (int)lowSidLen);
        try {
          Marshal.StructureToPtr(new TOKEN_MANDATORY_LABEL { Label = new SID_AND_ATTRIBUTES { Sid = lowSid, Attributes = SE_GROUP_INTEGRITY } }, tmlPtr, false);
          if (!SetTokenInformation(restrictedToken, TokenIntegrityLevel, tmlPtr, 16 + lowSidLen)) {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "SetTokenInformation(TokenIntegrityLevel) failed");
          }
        } finally {
          Marshal.FreeHGlobal(tmlPtr);
        }

        IntPtr grantSidPtr = worldSid;
        if (!string.IsNullOrEmpty(defaultDaclSid)) {
          if (!ConvertStringSidToSidW(defaultDaclSid, out defaultSid)) throw new Win32Exception(Marshal.GetLastWin32Error(), "ConvertStringSidToSidW defaultDaclSid failed");
          grantSidPtr = defaultSid;
        }
        uint needed = 0;
        GetTokenInformation(restrictedToken, TokenDefaultDacl, IntPtr.Zero, 0, out needed);
        if (needed == 0) throw new Win32Exception(Marshal.GetLastWin32Error(), "GetTokenInformation(TokenDefaultDacl) size failed");
        IntPtr daclBuf = Marshal.AllocHGlobal((int)needed);
        IntPtr newDefaultDacl = IntPtr.Zero;
        try {
          if (!GetTokenInformation(restrictedToken, TokenDefaultDacl, daclBuf, needed, out needed)) {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "GetTokenInformation(TokenDefaultDacl) failed");
          }
          IntPtr curDefaultDacl = Marshal.ReadIntPtr(daclBuf);
          var ea = new EXPLICIT_ACCESS_W[1];
          ea[0] = new EXPLICIT_ACCESS_W {
            grfAccessPermissions = FILE_ALL_ACCESS,
            grfAccessMode = GRANT_ACCESS,
            grfInheritance = SUB_CONTAINERS_AND_OBJECTS_INHERIT,
            Trustee = new TRUSTEE_W {
              MultipleTrusteeOperation = NO_MULTIPLE_TRUSTEE,
              TrusteeForm = TRUSTEE_IS_SID,
              TrusteeType = TRUSTEE_IS_UNKNOWN,
              ptstrName = grantSidPtr
            }
          };
          uint err = SetEntriesInAclW(1, ea, curDefaultDacl, out newDefaultDacl);
          if (err != 0) throw new Win32Exception((int)err, "SetEntriesInAclW(TokenDefaultDacl) failed");
          IntPtr setBuf = Marshal.AllocHGlobal(IntPtr.Size);
          try {
            Marshal.WriteIntPtr(setBuf, newDefaultDacl);
            if (!SetTokenInformation(restrictedToken, TokenDefaultDacl, setBuf, (uint)IntPtr.Size)) {
              throw new Win32Exception(Marshal.GetLastWin32Error(), "SetTokenInformation(TokenDefaultDacl) failed");
            }
          } finally {
            Marshal.FreeHGlobal(setBuf);
          }
        } finally {
          if (newDefaultDacl != IntPtr.Zero) LocalFree(newDefaultDacl);
          Marshal.FreeHGlobal(daclBuf);
        }
        IntPtr res = restrictedToken;
        restrictedToken = IntPtr.Zero;
        return res;
      } finally {
        if (restrictedToken != IntPtr.Zero) CloseHandle(restrictedToken);
        if (currentToken != IntPtr.Zero) CloseHandle(currentToken);
        if (logonSid != IntPtr.Zero) Marshal.FreeHGlobal(logonSid);
        if (worldSid != IntPtr.Zero) Marshal.FreeHGlobal(worldSid);
        if (lowSid != IntPtr.Zero) Marshal.FreeHGlobal(lowSid);
        if (defaultSid != IntPtr.Zero) LocalFree(defaultSid);
        foreach (IntPtr p in parsedCaps) LocalFree(p);
      }
    }

    public static IntPtr BuildUnicodeEnvBlock(IDictionary<string, string> env) {
      var list = new List<KeyValuePair<string, string>>(env);
      list.Sort((a, b) => string.Compare(a.Key, b.Key, StringComparison.OrdinalIgnoreCase));
      var sb = new StringBuilder();
      foreach (var kv in list) sb.Append(kv.Key).Append('=').Append(kv.Value ?? "").Append('\0');
      sb.Append('\0');
      byte[] bytes = Encoding.Unicode.GetBytes(sb.ToString());
      IntPtr ptr = Marshal.AllocHGlobal(bytes.Length);
      Marshal.Copy(bytes, 0, ptr, bytes.Length);
      return ptr;
    }

    public sealed class RunResult {
      public string Stdout;
      public string Stderr;
      public int ExitCode;
      public bool TimedOut;
      public uint Pid;
    }

    private static string ReadAllPipe(IntPtr pipeHandle) {
      using (var ms = new MemoryStream()) {
        byte[] buf = new byte[4096];
        while (true) {
          uint read = 0;
          bool ok = ReadFile(pipeHandle, buf, (uint)buf.Length, out read, IntPtr.Zero);
          if (!ok || read == 0) break;
          ms.Write(buf, 0, (int)read);
        }
        return Encoding.UTF8.GetString(ms.ToArray());
      }
    }

    public static RunResult RunConfined(IntPtr token, string commandLine, string workingDir, IDictionary<string, string> env, int timeoutMs) {
      IntPtr job = IntPtr.Zero, envBlock = IntPtr.Zero;
      IntPtr stdinRead = IntPtr.Zero, stdinWrite = IntPtr.Zero;
      IntPtr stdoutRead = IntPtr.Zero, stdoutWrite = IntPtr.Zero;
      IntPtr stderrRead = IntPtr.Zero, stderrWrite = IntPtr.Zero;
      IntPtr hProcess = IntPtr.Zero, hThread = IntPtr.Zero;
      try {
        job = CreateJobObjectW(IntPtr.Zero, null);
        if (job == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateJobObjectW failed");
        int infoSize = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr infoPtr = Marshal.AllocHGlobal(infoSize);
        try {
          for (int i = 0; i < infoSize; i++) Marshal.WriteByte(infoPtr, i, 0);
          var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
            BasicLimitInformation = new JOBOBJECT_BASIC_LIMIT_INFORMATION { LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE }
          };
          Marshal.StructureToPtr(info, infoPtr, false);
          if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, infoPtr, (uint)infoSize)) {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "SetInformationJobObject failed");
          }
        } finally {
          Marshal.FreeHGlobal(infoPtr);
        }

        var sa = new SECURITY_ATTRIBUTES {
          nLength = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES)),
          lpSecurityDescriptor = IntPtr.Zero,
          bInheritHandle = 1
        };
        if (!CreatePipe(out stdinRead, out stdinWrite, ref sa, 0)) throw new Win32Exception(Marshal.GetLastWin32Error(), "CreatePipe stdin failed");
        if (!CreatePipe(out stdoutRead, out stdoutWrite, ref sa, 0)) throw new Win32Exception(Marshal.GetLastWin32Error(), "CreatePipe stdout failed");
        if (!CreatePipe(out stderrRead, out stderrWrite, ref sa, 0)) throw new Win32Exception(Marshal.GetLastWin32Error(), "CreatePipe stderr failed");
        SetHandleInformation(stdinWrite, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stdoutRead, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stderrRead, HANDLE_FLAG_INHERIT, 0);

        // WinSta0\Default ensures user32/advapi32 initialize cleanly under WRITE_RESTRICTED + Low integrity
        // even when the parent runner lacks an interactive console window handle.
        var si = new STARTUPINFOW {
          cb = Marshal.SizeOf(typeof(STARTUPINFOW)),
          lpDesktop = "WinSta0\\Default",
          dwFlags = (int)(STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW),
          wShowWindow = SW_HIDE,
          hStdInput = stdinRead,
          hStdOutput = stdoutWrite,
          hStdError = stderrWrite
        };
        envBlock = BuildUnicodeEnvBlock(env);
        var cmdBuf = new StringBuilder(commandLine);
        PROCESS_INFORMATION pi;
        if (!CreateProcessAsUserW(
          token,
          null,
          cmdBuf,
          IntPtr.Zero,
          IntPtr.Zero,
          true,
          CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT,
          envBlock,
          workingDir,
          ref si,
          out pi)) {
          throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateProcessAsUserW failed");
        }
        hProcess = pi.hProcess;
        hThread = pi.hThread;
        if (!AssignProcessToJobObject(job, hProcess)) {
          int err = Marshal.GetLastWin32Error();
          TerminateJobObject(job, 1);
          throw new Win32Exception(err, "AssignProcessToJobObject failed");
        }
        if (ResumeThread(hThread) == 0xFFFFFFFF) {
          int err = Marshal.GetLastWin32Error();
          TerminateJobObject(job, 1);
          throw new Win32Exception(err, "ResumeThread failed");
        }
        CloseHandle(stdinRead); stdinRead = IntPtr.Zero;
        CloseHandle(stdinWrite); stdinWrite = IntPtr.Zero;
        CloseHandle(stdoutWrite); stdoutWrite = IntPtr.Zero;
        CloseHandle(stderrWrite); stderrWrite = IntPtr.Zero;

        string stdoutStr = "", stderrStr = "";
        var tOut = new Thread(() => { stdoutStr = ReadAllPipe(stdoutRead); }) { IsBackground = true };
        var tErr = new Thread(() => { stderrStr = ReadAllPipe(stderrRead); }) { IsBackground = true };
        tOut.Start();
        tErr.Start();

        uint waitRes = WaitForSingleObject(hProcess, timeoutMs > 0 ? (uint)timeoutMs : 0xFFFFFFFF);
        bool timedOut = waitRes == WAIT_TIMEOUT;
        uint exitCode = 1;
        if (timedOut) {
          TerminateJobObject(job, 1);
        } else {
          GetExitCodeProcess(hProcess, out exitCode);
          TerminateJobObject(job, exitCode);
        }
        tOut.Join(3000);
        tErr.Join(3000);
        return new RunResult {
          Stdout = stdoutStr,
          Stderr = stderrStr,
          ExitCode = timedOut ? -1 : unchecked((int)exitCode),
          TimedOut = timedOut,
          Pid = pi.dwProcessId
        };
      } finally {
        if (hThread != IntPtr.Zero) CloseHandle(hThread);
        if (hProcess != IntPtr.Zero) CloseHandle(hProcess);
        if (job != IntPtr.Zero) CloseHandle(job);
        if (envBlock != IntPtr.Zero) Marshal.FreeHGlobal(envBlock);
        if (stdinRead != IntPtr.Zero) CloseHandle(stdinRead);
        if (stdinWrite != IntPtr.Zero) CloseHandle(stdinWrite);
        if (stdoutRead != IntPtr.Zero) CloseHandle(stdoutRead);
        if (stdoutWrite != IntPtr.Zero) CloseHandle(stdoutWrite);
        if (stderrRead != IntPtr.Zero) CloseHandle(stderrRead);
        if (stderrWrite != IntPtr.Zero) CloseHandle(stderrWrite);
      }
    }
  }
}
`;

const CSHARP_HASH = crypto.createHash('sha256').update(WIN32_CSHARP_SOURCE).digest('hex').slice(0, 16);

function quoteWindowsArg(arg: string): string {
  if (arg === '') return '""';
  if (!/[\s"]/u.test(arg)) return arg;
  let quoted = '"';
  for (let i = 0; i < arg.length; i++) {
    let backslashes = 0;
    while (i < arg.length && arg.charAt(i) === '\\') {
      backslashes += 1;
      i += 1;
    }
    if (i === arg.length) {
      quoted += '\\'.repeat(backslashes * 2);
    } else if (arg.charAt(i) === '"') {
      quoted += '\\'.repeat(backslashes * 2 + 1) + '"';
    } else {
      quoted += '\\'.repeat(backslashes) + arg.charAt(i);
    }
  }
  return `${quoted}"`;
}

export function buildWin32CommandLine(command: string, args: readonly string[]): string {
  return [command, ...args].map(quoteWindowsArg).join(' ');
}

/**
 * Derives a deterministic S-1-4-x-y capability SID from a canonical workspace path.
 */
export function deriveWorkspaceWriteSid(workspaceRoot: string): string {
  const canonical = fs.existsSync(workspaceRoot) ? fs.realpathSync.native(workspaceRoot) : path.resolve(workspaceRoot);
  const digest = crypto.createHash('sha256').update(canonical.toLowerCase(), 'utf8').digest();
  const first = (digest.readUInt32LE(0) % (2 ** 30 - 1)) + 1;
  const second = (digest.readUInt32LE(4) % (2 ** 30 - 1)) + 1;
  return `S-1-4-${first}-${second}`;
}

/**
 * Derives a domain-separated S-1-4-x-y-1 capability SID for a private temp directory.
 */
export function deriveTempWriteSid(tempDir: string): string {
  const canonical = fs.existsSync(tempDir) ? fs.realpathSync.native(tempDir) : path.resolve(tempDir);
  const digest = crypto.createHash('sha256').update('temp\0', 'utf8').update(canonical.toLowerCase(), 'utf8').digest();
  const first = (digest.readUInt32LE(0) % (2 ** 30 - 1)) + 1;
  const second = (digest.readUInt32LE(4) % (2 ** 30 - 1)) + 1;
  return `S-1-4-${first}-${second}-1`;
}

function containsDirectory(root: string, candidate: string): boolean {
  const canonicalRoot = fs.existsSync(root) ? fs.realpathSync.native(root) : path.resolve(root);
  const canonicalCandidate = fs.existsSync(candidate) ? fs.realpathSync.native(candidate) : path.resolve(candidate);
  const rel = path.relative(canonicalRoot.toLowerCase(), canonicalCandidate.toLowerCase());
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`));
}

/**
 * Rejects overlapping workspace and private-temp paths to prevent capability leakage via inheritance.
 */
export function assertDisjointSandboxPaths(writableDirs: readonly string[] | string, tempDir: string): void {
  const dirs = typeof writableDirs === 'string' ? [writableDirs] : writableDirs;
  for (const dir of dirs) {
    if (containsDirectory(dir, tempDir) || containsDirectory(tempDir, dir)) {
      throw new WindowsAclSandboxError(
        'PATH_BOUNDARY_VIOLATION',
        `Private temp directory "${tempDir}" overlaps writable directory "${dir}".`,
        'Use a private temp directory strictly outside the workspace directory.',
        400,
      );
    }
  }
}

/**
 * Identifies high-risk system or user roots that must never receive sandbox DACL mutations.
 *
 * The predicate is pure and host-independent: a Windows path supplied on a
 * POSIX runner is still evaluated with Windows semantics, and the OS-owned
 * directories of the target drive are recognized even when the process has no
 * Windows environment variables (CI, cross-platform diagnostics).
 */
export function isDangerousWindowsRoot(targetPath: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const normalized = normalizeRootForComparison(targetPath);
  const drivePrefix = /^[a-z]:/u.exec(normalized)?.[0];
  if (normalized === drivePrefix) {
    return 'drive root';
  }

  const protectedEntries: Array<{ value: string | undefined; label: string }> = [
    { value: env.USERPROFILE, label: 'user profile root' },
    { value: env.WINDIR || env.SystemRoot, label: 'Windows system directory' },
    { value: env.ProgramFiles, label: 'Program Files root' },
    { value: env['ProgramFiles(x86)'], label: 'Program Files (x86) root' },
    { value: env.ProgramW6432, label: 'Program Files W6432 root' },
  ];
  if (drivePrefix) {
    protectedEntries.push(
      { value: `${drivePrefix}\\Windows`, label: 'Windows system directory' },
      { value: `${drivePrefix}\\Program Files`, label: 'Program Files root' },
      { value: `${drivePrefix}\\Program Files (x86)`, label: 'Program Files (x86) root' },
    );
  }
  for (const entry of protectedEntries) {
    if (!entry.value) continue;
    if (normalized === normalizeRootForComparison(entry.value)) {
      return entry.label;
    }
  }

  const managedSubtrees: Array<{ base: string | undefined; child: string; label: string }> = [
    { base: env.WINDIR || env.SystemRoot, child: 'System32', label: 'Windows System32 tree' },
    { base: env.LOCALAPPDATA, child: 'Packages', label: 'managed AppContainer Packages tree' },
    { base: env.ProgramFiles, child: 'WindowsApps', label: 'managed WindowsApps tree' },
    { base: env.ProgramW6432, child: 'WindowsApps', label: 'managed WindowsApps tree' },
  ];
  if (drivePrefix) {
    managedSubtrees.push(
      { base: `${drivePrefix}\\Windows`, child: 'System32', label: 'Windows System32 tree' },
      { base: `${drivePrefix}\\Program Files`, child: 'WindowsApps', label: 'managed WindowsApps tree' },
      { base: `${drivePrefix}\\Program Files (x86)`, child: 'WindowsApps', label: 'managed WindowsApps tree' },
    );
  }
  for (const subtree of managedSubtrees) {
    if (!subtree.base) continue;
    const baseFull = normalizeRootForComparison(path.join(subtree.base, subtree.child));
    if (isSameOrDescendant(normalized, baseFull)) {
      return subtree.label;
    }
  }
  return null;
}

function isWindowsAbsolutePath(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/u.test(value) || /^\\\\[^\\]/u.test(value);
}

function normalizeRootForComparison(value: string): string {
  const resolved = isWindowsAbsolutePath(value)
    ? path.win32.resolve(value)
    : path.resolve(value);
  return resolved.replace(/[\\/]+$/u, '').toLowerCase();
}

function isSameOrDescendant(candidate: string, base: string): boolean {
  if (candidate === base) {
    return true;
  }
  const separator = base.includes('\\') ? '\\' : '/';
  return candidate.startsWith(`${base}${separator}`);
}

function extractForeignPackageSids(sddl: string): string[] {
  const matches = sddl.match(/S-1-15-2-\d+(?:-\d+)*/gu) || [];
  return Array.from(new Set(matches.filter((sid) => sid !== 'S-1-15-2-1' && sid !== 'S-1-15-2-2')));
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export interface WindowsPowerShellDriverOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly assemblyCacheDir?: string;
}

/**
 * Default Win32 isolation driver executed through Windows PowerShell 5.1 (.NET Framework P/Invoke).
 * Caches a SHA-256-keyed helper assembly in TEMP so subsequent executions skip C# compilation.
 */
export class WindowsPowerShellWin32Driver implements IWindowsIsolationDriver {
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;
  private readonly assemblyCacheDir: string;

  public constructor(options: WindowsPowerShellDriverOptions = {}) {
    this.env = options.env ?? process.env;
    this.platform = options.platform ?? process.platform;
    this.assemblyCacheDir =
      options.assemblyCacheDir || path.join(os.tmpdir(), 'zavorth-windows-acl-driver');
  }

  public isSupportedSync(): boolean {
    if (this.platform !== 'win32') {
      return false;
    }
    return this.resolvePowerShellPath() !== null;
  }

  public async probeHost(targetPath: string): Promise<WindowsHostProbeResult> {
    if (this.platform !== 'win32') {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: null,
        languageMode: null,
        filesystem: null,
        isNtfs: false,
        isReparsePoint: false,
        hasWriteDac: false,
        hasWriteOwner: false,
        jobObjectSupported: false,
        foreignPackageSids: [],
        failureCode: 'UNSUPPORTED_PLATFORM',
        failureReason: `Windows ACL isolation is only supported on win32 hosts (current platform: ${this.platform}).`,
        recoveryAction: 'Run on a Windows 10/11 NTFS host or select Docker/Firecracker isolation on Linux/macOS.',
      };
    }

    const psPath = this.resolvePowerShellPath();
    if (!psPath) {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: null,
        languageMode: null,
        filesystem: null,
        isNtfs: false,
        isReparsePoint: false,
        hasWriteDac: false,
        hasWriteOwner: false,
        jobObjectSupported: false,
        foreignPackageSids: [],
        failureCode: 'POWERSHELL_UNAVAILABLE',
        failureReason: 'Windows PowerShell (powershell.exe) could not be located on this host.',
        recoveryAction: 'Ensure C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe is available on PATH.',
      };
    }

    const resolvedTarget = path.resolve(targetPath);
    const response = await this.invokeBootstrap<{
      languageMode: string;
      filesystem: string;
      isNtfs: boolean;
      isReparsePoint: boolean;
      hasWriteDac: boolean;
      hasWriteOwner: boolean;
      jobObjectSupported: boolean;
      sddl: string;
    }>(psPath, {
      action: 'probe',
      targetPath: resolvedTarget,
    });

    const foreignPackageSids = extractForeignPackageSids(response.sddl || '');

    if (response.languageMode !== 'FullLanguage') {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: psPath,
        languageMode: response.languageMode,
        filesystem: response.filesystem,
        isNtfs: response.isNtfs,
        isReparsePoint: response.isReparsePoint,
        hasWriteDac: response.hasWriteDac,
        hasWriteOwner: response.hasWriteOwner,
        jobObjectSupported: false,
        foreignPackageSids,
        failureCode: 'POWERSHELL_CONSTRAINED_LANGUAGE',
        failureReason: `PowerShell session is in ${response.languageMode}; Win32 P/Invoke requires FullLanguage.`,
        recoveryAction: 'Allow PowerShell FullLanguage or use Docker Desktop isolation instead of Windows ACL sandbox.',
      };
    }

    if (response.isReparsePoint) {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: psPath,
        languageMode: response.languageMode,
        filesystem: response.filesystem,
        isNtfs: response.isNtfs,
        isReparsePoint: true,
        hasWriteDac: response.hasWriteDac,
        hasWriteOwner: response.hasWriteOwner,
        jobObjectSupported: response.jobObjectSupported,
        foreignPackageSids,
        failureCode: 'REPARSE_POINT_REFUSED',
        failureReason: `Target directory "${resolvedTarget}" is a reparse point / junction and is refused for ACL mutation.`,
        recoveryAction: 'Pass a real NTFS directory path rather than a symlink or junction.',
      };
    }

    if (!response.isNtfs) {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: psPath,
        languageMode: response.languageMode,
        filesystem: response.filesystem,
        isNtfs: false,
        isReparsePoint: false,
        hasWriteDac: response.hasWriteDac,
        hasWriteOwner: response.hasWriteOwner,
        jobObjectSupported: response.jobObjectSupported,
        foreignPackageSids,
        failureCode: 'UNSUPPORTED_FILESYSTEM',
        failureReason: `Volume filesystem "${response.filesystem || 'unknown'}" does not support NTFS ACL + Mandatory Label confinement.`,
        recoveryAction: 'Move the workspace and temp directories onto an NTFS volume.',
      };
    }

    if (!response.hasWriteDac || !response.hasWriteOwner) {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: psPath,
        languageMode: response.languageMode,
        filesystem: response.filesystem,
        isNtfs: response.isNtfs,
        isReparsePoint: false,
        hasWriteDac: response.hasWriteDac,
        hasWriteOwner: response.hasWriteOwner,
        jobObjectSupported: response.jobObjectSupported,
        foreignPackageSids,
        failureCode: 'INSUFFICIENT_ACL_RIGHTS',
        failureReason: `Caller lacks required WRITE_DAC (${response.hasWriteDac}) or WRITE_OWNER (${response.hasWriteOwner}) rights on "${resolvedTarget}".`,
        recoveryAction: `Grant Full Control or restore ownership on "${resolvedTarget}" (e.g. takeown /F "${resolvedTarget}" && icacls "${resolvedTarget}" /grant "%USERNAME%:(OI)(CI)F").`,
      };
    }

    if (!response.jobObjectSupported) {
      return {
        supported: false,
        platform: this.platform,
        powershellPath: psPath,
        languageMode: response.languageMode,
        filesystem: response.filesystem,
        isNtfs: response.isNtfs,
        isReparsePoint: false,
        hasWriteDac: response.hasWriteDac,
        hasWriteOwner: response.hasWriteOwner,
        jobObjectSupported: false,
        foreignPackageSids,
        failureCode: 'WIN32_API_FAILURE',
        failureReason: 'Win32 Job Object (JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE) probe failed on this host.',
        recoveryAction: 'Verify the process is not blocked from creating nested Win32 Job Objects or use Docker isolation.',
      };
    }

    return {
      supported: true,
      platform: this.platform,
      powershellPath: psPath,
      languageMode: response.languageMode,
      filesystem: response.filesystem,
      isNtfs: response.isNtfs,
      isReparsePoint: false,
      hasWriteDac: true,
      hasWriteOwner: true,
      jobObjectSupported: true,
      foreignPackageSids,
    };
  }

  public async snapshotSecurity(targetPath: string): Promise<string> {
    const psPath = this.requirePowerShellPath();
    const res = await this.invokeBootstrap<{ sddl: string }>(psPath, {
      action: 'snapshot',
      targetPath: path.resolve(targetPath),
    });
    return res.sddl;
  }

  public async restoreSecurity(targetPath: string, sddl: string): Promise<void> {
    const psPath = this.requirePowerShellPath();
    await this.invokeBootstrap<{ ok: boolean }>(psPath, {
      action: 'restore',
      targetPath: path.resolve(targetPath),
      sddl,
    });
  }

  public async grantWriteAndLowLabel(targetPath: string, capabilitySid: string): Promise<void> {
    const psPath = this.requirePowerShellPath();
    await this.invokeBootstrap<{ ok: boolean }>(psPath, {
      action: 'grant',
      targetPath: path.resolve(targetPath),
      capabilitySid,
    });
  }

  public async revokeWriteSid(targetPath: string, capabilitySid: string): Promise<void> {
    const psPath = this.requirePowerShellPath();
    await this.invokeBootstrap<{ ok: boolean }>(psPath, {
      action: 'revoke',
      targetPath: path.resolve(targetPath),
      capabilitySid,
    });
  }

  public async runConfined(params: WindowsConfinedExecParams): Promise<WindowsConfinedExecResult> {
    const psPath = this.requirePowerShellPath();
    const commandLine = buildWin32CommandLine(params.command, params.args);
    const res = await this.invokeBootstrap<{
      stdout: string;
      stderr: string;
      exitCode: number | null;
      timedOut: boolean;
      pid: number | null;
      daclBackupRestored: boolean;
      backupFilePath: string | null;
    }>(psPath, {
      action: 'run',
      runId: params.runId,
      mode: params.mode,
      workspaceDir: path.resolve(params.workspaceDir),
      privateTempDir: path.resolve(params.privateTempDir),
      writeSid: params.writeSid,
      tempWriteSid: params.tempWriteSid,
      commandLine,
      env: params.env,
      timeoutMs: params.timeoutMs,
      lockDir: path.resolve(params.lockDir),
      backupDir: path.resolve(params.backupDir),
      keepWorkspaceGrant: params.keepWorkspaceGrant,
      hostPid: process.pid,
    }, Math.max(params.timeoutMs + 20_000, 30_000));

    return {
      stdout: res.stdout ?? '',
      stderr: res.stderr ?? '',
      exitCode: res.timedOut ? null : res.exitCode,
      timedOut: Boolean(res.timedOut),
      pid: typeof res.pid === 'number' ? res.pid : null,
      daclBackupRestored: Boolean(res.daclBackupRestored),
      backupFilePath: res.backupFilePath ?? null,
    };
  }

  private resolvePowerShellPath(): string | null {
    const systemRoot = this.env.SystemRoot || this.env.WINDIR || 'C:\\Windows';
    const candidate = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const probe = spawnSync('where.exe', ['powershell.exe'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 3000,
    });
    if (probe.status === 0 && probe.stdout) {
      const firstLine = probe.stdout.split(/\r?\n/u).map((l) => l.trim()).find(Boolean);
      if (firstLine && fs.existsSync(firstLine)) {
        return firstLine;
      }
    }
    return null;
  }

  private requirePowerShellPath(): string {
    if (this.platform !== 'win32') {
      throw new WindowsAclSandboxError(
        'UNSUPPORTED_PLATFORM',
        `Windows ACL sandbox requires win32 (current platform: ${this.platform}).`,
        'Run on Windows 10/11 NTFS or use Docker/Firecracker isolation.',
        400,
      );
    }
    const psPath = this.resolvePowerShellPath();
    if (!psPath) {
      throw new WindowsAclSandboxError(
        'POWERSHELL_UNAVAILABLE',
        'Windows PowerShell (powershell.exe) is unavailable on this host.',
        'Ensure System32 WindowsPowerShell v1.0 powershell.exe is installed and reachable.',
        503,
      );
    }
    return psPath;
  }

  private buildBootstrapScript(): string {
    const dllPath = path.join(this.assemblyCacheDir, `ZavorthWinAcl_${CSHARP_HASH}.dll`);
    const csBase64 = Buffer.from(WIN32_CSHARP_SOURCE, 'utf8').toString('base64');
    return `
$ErrorActionPreference = 'Stop'
$inputRaw = [Console]::In.ReadToEnd()
$req = $inputRaw | ConvertFrom-Json
$langMode = [string]$ExecutionContext.SessionState.LanguageMode

function Write-ResultJson($obj) {
  [Console]::Out.WriteLine('ZAVORTH_ACL_JSON:' + ($obj | ConvertTo-Json -Depth 8 -Compress))
}

function Fail-Structured([string]$code, [string]$message, [string]$recovery) {
  Write-ResultJson @{ ok = $false; aclCode = $code; message = $message; recoveryAction = $recovery }
  exit 1
}

if ($langMode -ne 'FullLanguage' -and $req.action -ne 'probe') {
  Fail-Structured 'POWERSHELL_CONSTRAINED_LANGUAGE' ("PowerShell LanguageMode is $langMode; FullLanguage is required.") 'Allow FullLanguage execution or use Docker isolation.'
}

function Ensure-Win32Assembly {
  $cacheDir = ${JSON.stringify(this.assemblyCacheDir)}
  $dll = ${JSON.stringify(dllPath)}
  if (-not (Test-Path -LiteralPath $cacheDir)) {
    New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
  }
  if (-not (Test-Path -LiteralPath $dll)) {
    $src = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${csBase64}'))
    $tmpDll = Join-Path $cacheDir ("tmp_" + $PID + "_" + [Guid]::NewGuid().ToString("N") + ".dll")
    try {
      Add-Type -Language CSharp -TypeDefinition $src -OutputAssembly $tmpDll
      try {
        [System.IO.File]::Move($tmpDll, $dll)
      } catch {
        if (-not (Test-Path -LiteralPath $dll)) { throw }
      }
    } finally {
      if (Test-Path -LiteralPath $tmpDll) {
        Remove-Item -LiteralPath $tmpDll -Force -ErrorAction SilentlyContinue
      }
    }
  }
  if (-not ('ZavorthWindowsAcl.NativeHost' -as [type])) {
    Add-Type -Path $dll
  }
}

function Acquire-PathLock([string]$lockFile) {
  $dir = [System.IO.Path]::GetDirectoryName($lockFile)
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  while ($true) {
    try {
      return [System.IO.File]::Open($lockFile, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    } catch [System.IO.IOException] {
      if ([DateTime]::UtcNow -ge $deadline) { throw }
      Start-Sleep -Milliseconds 40
    }
  }
}

function Test-Reparse([string]$p) {
  if (-not (Test-Path -LiteralPath $p)) { return $false }
  $item = Get-Item -LiteralPath $p -Force
  return ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0
}

function Get-DriveFilesystem([string]$p) {
  $root = [System.IO.Path]::GetPathRoot([System.IO.Path]::GetFullPath($p))
  $drive = New-Object System.IO.DriveInfo($root)
  return $drive.DriveFormat
}

try {
  if ($req.action -eq 'probe') {
    $target = [string]$req.targetPath
    $fsFmt = Get-DriveFilesystem $target
    $isNtfs = $fsFmt -ieq 'NTFS'
    $isReparse = Test-Reparse $target
    $writeDac = $false
    $writeOwner = $false
    $jobOk = $false
    $sddl = ''
    if ($langMode -eq 'FullLanguage') {
      Ensure-Win32Assembly
      if ((Test-Path -LiteralPath $target) -and $isNtfs -and (-not $isReparse)) {
        $writeDac = [ZavorthWindowsAcl.NativeHost]::HasEffectiveAccess($target, [ZavorthWindowsAcl.NativeHost]::WRITE_DAC)
        $writeOwner = [ZavorthWindowsAcl.NativeHost]::HasEffectiveAccess($target, [ZavorthWindowsAcl.NativeHost]::WRITE_OWNER)
        try {
          $sddl = [ZavorthWindowsAcl.NativeHost]::SnapshotSecuritySddl($target)
        } catch {
          $sddl = ''
        }
      }
      $jobOk = [ZavorthWindowsAcl.NativeHost]::ProbeKillOnCloseJob()
    }
    Write-ResultJson @{
      ok = $true
      languageMode = $langMode
      filesystem = $fsFmt
      isNtfs = $isNtfs
      isReparsePoint = $isReparse
      hasWriteDac = $writeDac
      hasWriteOwner = $writeOwner
      jobObjectSupported = $jobOk
      sddl = $sddl
    }
    exit 0
  }

  Ensure-Win32Assembly

  if ($req.action -eq 'snapshot') {
    $sddl = [ZavorthWindowsAcl.NativeHost]::SnapshotSecuritySddl([string]$req.targetPath)
    Write-ResultJson @{ ok = $true; sddl = $sddl }
    exit 0
  }

  if ($req.action -eq 'restore') {
    [ZavorthWindowsAcl.NativeHost]::RestoreSecuritySddl([string]$req.targetPath, [string]$req.sddl)
    Write-ResultJson @{ ok = $true }
    exit 0
  }

  if ($req.action -eq 'grant') {
    [ZavorthWindowsAcl.NativeHost]::GrantWriteAndLowLabel([string]$req.targetPath, [string]$req.capabilitySid)
    Write-ResultJson @{ ok = $true }
    exit 0
  }

  if ($req.action -eq 'revoke') {
    [ZavorthWindowsAcl.NativeHost]::RevokeCapabilitySid([string]$req.targetPath, [string]$req.capabilitySid)
    Write-ResultJson @{ ok = $true }
    exit 0
  }

  if ($req.action -eq 'run') {
    $ws = [string]$req.workspaceDir
    $tmp = [string]$req.privateTempDir
    $mode = [string]$req.mode
    $runId = [string]$req.runId
    $wsSid = [string]$req.writeSid
    $tmpSid = [string]$req.tempWriteSid
    $lockDir = [string]$req.lockDir
    $backupDir = [string]$req.backupDir
    $keepGrant = [bool]$req.keepWorkspaceGrant

    foreach ($dirCheck in @($ws, $tmp)) {
      if (Test-Reparse $dirCheck) {
        Fail-Structured 'REPARSE_POINT_REFUSED' ("Refused reparse point directory: $dirCheck") 'Use a real non-reparse NTFS directory.'
      }
      $fmt = Get-DriveFilesystem $dirCheck
      if ($fmt -ine 'NTFS') {
        Fail-Structured 'UNSUPPORTED_FILESYSTEM' ("Directory $dirCheck is on $fmt; NTFS is required.") 'Move workspace and temp directories to an NTFS volume.'
      }
      if ($mode -eq 'workspace-write') {
        $canDac = [ZavorthWindowsAcl.NativeHost]::HasEffectiveAccess($dirCheck, [ZavorthWindowsAcl.NativeHost]::WRITE_DAC)
        $canOwner = [ZavorthWindowsAcl.NativeHost]::HasEffectiveAccess($dirCheck, [ZavorthWindowsAcl.NativeHost]::WRITE_OWNER)
        if (-not ($canDac -and $canOwner)) {
          Fail-Structured 'INSUFFICIENT_ACL_RIGHTS' ("Caller lacks WRITE_DAC or WRITE_OWNER on $dirCheck") ("Grant Full Control on $dirCheck before running Windows ACL sandbox.")
        }
      }
    }

    $sha = [System.Security.Cryptography.SHA256]::Create()
    $wsHashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($ws.ToLowerInvariant()))
    $wsHash = ([BitConverter]::ToString($wsHashBytes)).Replace('-', '').ToLowerInvariant().Substring(0, 16)
    $lockFile = Join-Path $lockDir ($wsHash + '.lock')
    $leasesDir = Join-Path $lockDir ($wsHash + '.leases')
    $leaseFile = Join-Path $leasesDir ($runId + '.lease')
    $baselineFile = Join-Path $lockDir ($wsHash + '.baseline.json')
    $backupFilePath = $null
    $wsGrantApplied = $false
    $tmpGrantApplied = $false
    $daclBackupRestored = $false
    $token = [IntPtr]::Zero

    try {
      if ($mode -eq 'workspace-write') {
        if (-not (Test-Path -LiteralPath $backupDir)) {
          New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
        }
        $backupFilePath = Join-Path $backupDir ("backup-" + $runId + ".json")

        $lockStream = Acquire-PathLock $lockFile
        try {
          if (-not (Test-Path -LiteralPath $leasesDir)) {
            New-Item -ItemType Directory -Force -Path $leasesDir | Out-Null
          }
          $preSddl = [ZavorthWindowsAcl.NativeHost]::SnapshotSecuritySddl($ws)
          if (-not (Test-Path -LiteralPath $baselineFile)) {
            $baseObj = [ordered]@{
              version = 1
              id = $runId
              targetPath = $ws
              sddl = $preSddl
              createdAt = [DateTime]::UtcNow.ToString('o')
              pid = [int]$req.hostPid
              sha256 = $wsHash
            }
            [System.IO.File]::WriteAllText($baselineFile, ($baseObj | ConvertTo-Json -Compress))
          }
          $backupJson = [System.IO.File]::ReadAllText($baselineFile)
          [System.IO.File]::WriteAllText($backupFilePath, $backupJson)
          [System.IO.File]::WriteAllText($leaseFile, [string]$req.hostPid)
          [ZavorthWindowsAcl.NativeHost]::GrantWriteAndLowLabel($ws, $wsSid)
          $wsGrantApplied = $true
        } finally {
          $lockStream.Dispose()
        }

        [ZavorthWindowsAcl.NativeHost]::GrantWriteAndLowLabel($tmp, $tmpSid)
        $tmpGrantApplied = $true
        $token = [ZavorthWindowsAcl.NativeHost]::CreateWriteRestrictedLowToken(@($wsSid, $tmpSid), $tmpSid)
      } else {
        $token = [ZavorthWindowsAcl.NativeHost]::CreateWriteRestrictedLowToken(@(), $null)
        $daclBackupRestored = $true
      }

      $envDict = New-Object 'System.Collections.Generic.Dictionary[string,string]'
      foreach ($prop in $req.env.PSObject.Properties) {
        $envDict[$prop.Name] = [string]$prop.Value
      }

      $runRes = [ZavorthWindowsAcl.NativeHost]::RunConfined($token, [string]$req.commandLine, $ws, $envDict, [int]$req.timeoutMs)
      Write-ResultJson @{
        ok = $true
        stdout = $runRes.Stdout
        stderr = $runRes.Stderr
        exitCode = $runRes.ExitCode
        timedOut = $runRes.TimedOut
        pid = $runRes.Pid
        daclBackupRestored = $true
        backupFilePath = $backupFilePath
      }
    } finally {
      if ($token -ne [IntPtr]::Zero) {
        [ZavorthWindowsAcl.NativeHost]::CloseHandle($token) | Out-Null
      }
      if ($tmpGrantApplied) {
        try {
          [ZavorthWindowsAcl.NativeHost]::RevokeCapabilitySid($tmp, $tmpSid)
        } catch {
          [Console]::Error.WriteLine('Temp DACL revoke error: ' + $_.Exception.Message)
        }
      }
      if ($wsGrantApplied) {
        $lockStream2 = Acquire-PathLock $lockFile
        try {
          if (Test-Path -LiteralPath $leaseFile) {
            Remove-Item -LiteralPath $leaseFile -Force -ErrorAction SilentlyContinue
          }
          $remainingLeases = @()
          if (Test-Path -LiteralPath $leasesDir) {
            $remainingLeases = @(Get-ChildItem -LiteralPath $leasesDir -Filter '*.lease' -ErrorAction SilentlyContinue)
          }
          if (-not $keepGrant -and $remainingLeases.Count -eq 0) {
            if (Test-Path -LiteralPath $baselineFile) {
              $baseData = (Get-Content -LiteralPath $baselineFile -Raw) | ConvertFrom-Json
              [ZavorthWindowsAcl.NativeHost]::RestoreSecuritySddl($ws, [string]$baseData.sddl)
              Remove-Item -LiteralPath $baselineFile -Force -ErrorAction SilentlyContinue
              $daclBackupRestored = $true
            }
          } else {
            [ZavorthWindowsAcl.NativeHost]::RevokeCapabilitySid($ws, $wsSid)
            $daclBackupRestored = $true
          }
          if ($daclBackupRestored -and $null -ne $backupFilePath -and (Test-Path -LiteralPath $backupFilePath)) {
            Remove-Item -LiteralPath $backupFilePath -Force -ErrorAction SilentlyContinue
          }
        } finally {
          $lockStream2.Dispose()
        }
      }
    }
    exit 0
  }

  Fail-Structured 'INVALID_REQUEST' ("Unknown Win32 bridge action: " + [string]$req.action) 'Use a valid driver action.'
} catch [System.ComponentModel.Win32Exception] {
  $ex = $_.Exception
  Fail-Structured 'WIN32_API_FAILURE' ($ex.Message + ' (win32=' + $ex.NativeErrorCode + ')') 'Verify NTFS permissions, ownership, and Windows security policy on the target directory.'
} catch {
  Fail-Structured 'WIN32_API_FAILURE' $_.Exception.Message 'Run WindowsAclDoctor diagnostics to inspect host permissions and PowerShell state.'
}
`;
  }

  private async invokeBootstrap<T>(
    psPath: string,
    payload: Record<string, unknown>,
    timeoutMs = 60_000,
  ): Promise<T> {
    const scriptPath = path.join(this.assemblyCacheDir, `bootstrap_${CSHARP_HASH}.ps1`);
    if (!fs.existsSync(scriptPath)) {
      if (!fs.existsSync(this.assemblyCacheDir)) {
        fs.mkdirSync(this.assemblyCacheDir, { recursive: true });
      }
      fs.writeFileSync(scriptPath, this.buildBootstrapScript(), 'utf8');
    }
    const serializedPayload = JSON.stringify(payload);

    return new Promise<T>((resolve, reject) => {
      const child = spawn(
        psPath,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );

      let stdout = '';
      let stderr = '';
      let settled = false;

      const finishError = (error: WindowsAclSandboxError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };

      const timer = setTimeout(() => {
        try {
          if (child.pid) {
            spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
              stdio: 'ignore',
              windowsHide: true,
            });
          } else {
            child.kill();
          }
        } catch (killErr: unknown) {
          logger.warn('[WindowsAclDoctor] Failed to terminate timed-out PowerShell driver process', killErr);
        }
        finishError(
          new WindowsAclSandboxError(
            'EXECUTION_TIMEOUT',
            `Windows ACL supervisor timed out after ${timeoutMs}ms.`,
            'Increase timeoutMs or inspect the confined command for hung child processes.',
            504,
          ),
        );
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer | string) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk: Buffer | string) => {
        stderr += chunk.toString();
      });

      child.on('error', (err) => {
        finishError(
          new WindowsAclSandboxError(
            'POWERSHELL_UNAVAILABLE',
            `Failed to start Windows PowerShell isolation supervisor: ${err.message}`,
            'Ensure powershell.exe is accessible and executable.',
            503,
          ),
        );
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        const markerLine = stdout
          .split(/\r?\n/u)
          .map((line) => line.trim())
          .find((line) => line.startsWith('ZAVORTH_ACL_JSON:'));

        if (!markerLine) {
          reject(
            new WindowsAclSandboxError(
              'WIN32_API_FAILURE',
              `Windows ACL supervisor exited (${code ?? 'null'}) without structured output: ${stderr.trim() || stdout.trim() || 'no output'}`,
              'Run WindowsAclDoctor.diagnose() to inspect PowerShell LanguageMode and Win32 permissions.',
              500,
            ),
          );
          return;
        }

        try {
          const parsed = JSON.parse(markerLine.slice('ZAVORTH_ACL_JSON:'.length)) as Record<string, unknown>;
          if (parsed.ok !== true) {
            const aclCode = (typeof parsed.aclCode === 'string' ? parsed.aclCode : 'WIN32_API_FAILURE') as WindowsAclErrorCode;
            const message = typeof parsed.message === 'string' ? parsed.message : 'Windows ACL operation failed.';
            const recovery =
              typeof parsed.recoveryAction === 'string'
                ? parsed.recoveryAction
                : 'Inspect Windows ACL permissions and run WindowsAclDoctor.';
            reject(new WindowsAclSandboxError(aclCode, message, recovery, 500));
            return;
          }
          resolve(parsed as T);
        } catch (parseErr: unknown) {
          reject(
            new WindowsAclSandboxError(
              'WIN32_API_FAILURE',
              `Failed to parse Windows ACL supervisor JSON output: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
              'Inspect stderr and run WindowsAclDoctor.diagnose().',
              500,
            ),
          );
        }
      });

      try {
        child.stdin?.end(serializedPayload, 'utf8');
      } catch (stdinErr: unknown) {
        finishError(
          new WindowsAclSandboxError(
            'WIN32_API_FAILURE',
            `Failed to write request payload to Windows ACL supervisor: ${stdinErr instanceof Error ? stdinErr.message : String(stdinErr)}`,
            'Retry execution or inspect host process limits.',
            500,
          ),
        );
      }
    });
  }
}

export interface WindowsAclDoctorOptions {
  readonly driver?: IWindowsIsolationDriver;
  readonly env?: NodeJS.ProcessEnv;
  readonly now?: () => Date;
}

/**
 * Non-destructive host diagnostics and safe pre-mutation DACL backup/restore
 * verifier for native Windows ACL + Job Object isolation.
 */
export class WindowsAclDoctor {
  private readonly driver: IWindowsIsolationDriver;
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => Date;

  public constructor(options: WindowsAclDoctorOptions = {}) {
    this.env = options.env ?? process.env;
    this.driver = options.driver ?? new WindowsPowerShellWin32Driver({ env: this.env });
    this.now = options.now ?? (() => new Date());
  }

  public isSupportedSync(): boolean {
    return this.driver.isSupportedSync();
  }

  public async diagnose(options: {
    targetPath?: string;
    backupDir?: string;
  } = {}): Promise<WindowsAclDoctorReport> {
    const targetPath = path.resolve(options.targetPath || os.tmpdir());
    const backupDir = options.backupDir
      ? path.resolve(options.backupDir)
      : path.join(os.tmpdir(), 'zavorth-windows-acl-backups');
    const pendingBackups = this.listPendingBackupFiles(backupDir);
    const checks: WindowsAclCheckItem[] = [];

    const dangerous = isDangerousWindowsRoot(targetPath, this.env);
    if (dangerous) {
      checks.push({
        id: 'safe-root',
        name: 'Target Root Safety',
        status: 'error',
        detail: `Target "${targetPath}" is a protected ${dangerous} and is refused for DACL mutation.`,
        recoveryAction: 'Select a dedicated project workspace or temp directory instead of a system/profile root.',
      });
    } else {
      checks.push({
        id: 'safe-root',
        name: 'Target Root Safety',
        status: 'ok',
        detail: `Target "${targetPath}" is outside protected Windows roots.`,
      });
    }

    const probe = await this.driver.probeHost(targetPath);

    checks.push({
      id: 'platform',
      name: 'Windows Host Platform',
      status: probe.platform === 'win32' ? 'ok' : 'unsupported',
      detail:
        probe.platform === 'win32'
          ? 'Host platform is win32.'
          : `Host platform is ${probe.platform}; Windows ACL isolation requires win32.`,
      recoveryAction: probe.platform === 'win32' ? undefined : probe.recoveryAction,
    });

    if (probe.platform === 'win32') {
      checks.push({
        id: 'powershell',
        name: 'PowerShell Win32 Supervisor',
        status:
          probe.powershellPath && probe.languageMode === 'FullLanguage'
            ? 'ok'
            : 'error',
        detail: probe.powershellPath
          ? `PowerShell at "${probe.powershellPath}" (LanguageMode=${probe.languageMode ?? 'unknown'}).`
          : 'powershell.exe not found.',
        recoveryAction:
          probe.powershellPath && probe.languageMode === 'FullLanguage'
            ? undefined
            : probe.recoveryAction,
      });

      checks.push({
        id: 'filesystem',
        name: 'NTFS Volume & Reparse Guard',
        status: probe.isNtfs && !probe.isReparsePoint ? 'ok' : 'error',
        detail: `Filesystem=${probe.filesystem ?? 'unknown'}, reparsePoint=${probe.isReparsePoint}.`,
        recoveryAction: probe.isNtfs && !probe.isReparsePoint ? undefined : probe.recoveryAction,
      });

      checks.push({
        id: 'acl-rights',
        name: 'Effective WRITE_DAC / WRITE_OWNER',
        status: probe.hasWriteDac && probe.hasWriteOwner ? 'ok' : 'error',
        detail: `WRITE_DAC=${probe.hasWriteDac}, WRITE_OWNER=${probe.hasWriteOwner}.`,
        recoveryAction: probe.hasWriteDac && probe.hasWriteOwner ? undefined : probe.recoveryAction,
      });

      checks.push({
        id: 'job-object',
        name: 'Win32 Job Object (KILL_ON_JOB_CLOSE)',
        status: probe.jobObjectSupported ? 'ok' : 'error',
        detail: probe.jobObjectSupported
          ? 'CreateJobObjectW + JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE verified.'
          : 'Job Object capability probe failed.',
        recoveryAction: probe.jobObjectSupported ? undefined : probe.recoveryAction,
      });

      checks.push({
        id: 'foreign-package-sids',
        name: 'Foreign AppContainer Package ACEs',
        status: probe.foreignPackageSids.length > 0 ? 'warning' : 'ok',
        detail:
          probe.foreignPackageSids.length > 0
            ? `Detected foreign package SID(s) on target (${probe.foreignPackageSids.join(', ')}) which can block Low-integrity reads.`
            : 'No foreign AppContainer package SIDs detected on target.',
        recoveryAction:
          probe.foreignPackageSids.length > 0
            ? 'Remove foreign S-1-15-2-* package ACEs or copy the workspace to a clean directory if Low-integrity reads fail.'
            : undefined,
      });
    }

    checks.push({
      id: 'pending-backups',
      name: 'Orphaned Pre-Mutation DACL Backups',
      status: pendingBackups.length > 0 ? 'warning' : 'ok',
      detail:
        pendingBackups.length > 0
          ? `Found ${pendingBackups.length} uncleaned DACL backup record(s) in "${backupDir}".`
          : 'No orphaned DACL backup records pending.',
      recoveryAction:
        pendingBackups.length > 0
          ? 'Run WindowsAclDoctor.recoverOrphanedBackups() to safely restore any interrupted DACLs.'
          : undefined,
    });

    const canRun = Boolean(probe.supported && !dangerous);
    const status: WindowsAclDoctorReport['status'] =
      probe.platform !== 'win32'
        ? 'unsupported'
        : canRun
          ? pendingBackups.length > 0 || probe.foreignPackageSids.length > 0
            ? 'degraded'
            : 'ready'
          : 'blocked';

    return {
      checkedAt: this.now().toISOString(),
      platform: probe.platform,
      targetPath,
      canRun,
      status,
      checks,
      pendingBackups,
      recoveryAction: probe.recoveryAction ?? checks.find((c) => c.recoveryAction)?.recoveryAction ?? null,
      limitations: WINDOWS_ACL_LIMITATIONS,
    };
  }

  public async createBackup(targetPath: string, backupDir: string): Promise<DaclBackupRecord> {
    const resolved = path.resolve(targetPath);
    const dangerous = isDangerousWindowsRoot(resolved, this.env);
    if (dangerous) {
      throw new WindowsAclSandboxError(
        'DANGEROUS_ROOT_REFUSED',
        `Refused to back up or mutate protected ${dangerous}: "${resolved}".`,
        'Use a non-system workspace directory.',
        400,
      );
    }
    const sddl = await this.driver.snapshotSecurity(resolved);
    const id = crypto.randomUUID().slice(0, 12);
    const record: DaclBackupRecord = daclBackupRecordSchema.parse({
      version: 1,
      id,
      targetPath: resolved,
      sddl,
      createdAt: this.now().toISOString(),
      pid: process.pid,
      sha256: crypto.createHash('sha256').update(`${resolved}\0${sddl}`).digest('hex'),
    });
    fs.mkdirSync(backupDir, { recursive: true });
    const filePath = path.join(backupDir, `backup-${id}.json`);
    fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    return record;
  }

  public async restoreBackup(backup: DaclBackupRecord): Promise<DaclRestoreVerification> {
    const parsed = daclBackupRecordSchema.parse(backup);
    const dangerous = isDangerousWindowsRoot(parsed.targetPath, this.env);
    if (dangerous) {
      throw new WindowsAclSandboxError(
        'DANGEROUS_ROOT_REFUSED',
        `Refused to restore DACL on protected ${dangerous}: "${parsed.targetPath}".`,
        'Restore only workspace or temp directories.',
        400,
      );
    }
    const beforeRestoreSddl = await this.driver.snapshotSecurity(parsed.targetPath);
    await this.driver.restoreSecurity(parsed.targetPath, parsed.sddl);
    const afterRestoreSddl = await this.driver.snapshotSecurity(parsed.targetPath);
    const baselineDacl = extractDaclSegment(parsed.sddl);
    const restoredDacl = extractDaclSegment(afterRestoreSddl);
    const lowLabelCleared = !afterRestoreSddl.includes('ML;OICI;NW;;;LW');
    const verified = baselineDacl === restoredDacl && lowLabelCleared;

    return {
      backupId: parsed.id,
      targetPath: parsed.targetPath,
      restored: true,
      verified,
      beforeRestoreSddl,
      afterRestoreSddl,
      detail: verified
        ? 'Pre-mutation DACL restored and Low mandatory label cleared.'
        : 'DACL restore executed, but resulting SDDL differed from baseline DACL or retained Low label.',
    };
  }

  /**
   * Executes a non-destructive DACL snapshot -> grant -> restore round-trip inside an
   * isolated temporary directory to prove host ACL backup/restore works cleanly.
   */
  public async verifyBackupRestoreRoundTrip(parentDir?: string): Promise<DaclRoundTripCheckResult> {
    if (!this.isSupportedSync()) {
      throw new WindowsAclSandboxError(
        'UNSUPPORTED_PLATFORM',
        'Safe DACL backup/restore round-trip requires a supported Windows NTFS host.',
        'Run diagnostics on Windows 10/11 NTFS with PowerShell FullLanguage.',
        400,
      );
    }

    const baseParent = parentDir ? path.resolve(parentDir) : os.tmpdir();
    const probeDir = fs.mkdtempSync(path.join(baseParent, 'zavorth-acl-probe-'));
    const backupDir = path.join(probeDir, '_backups');
    const targetDir = path.join(probeDir, 'target');
    fs.mkdirSync(targetDir, { recursive: true });

    let backup: DaclBackupRecord | null = null;
    try {
      backup = await this.createBackup(targetDir, backupDir);
      const syntheticSid = deriveWorkspaceWriteSid(targetDir);
      await this.driver.grantWriteAndLowLabel(targetDir, syntheticSid);
      const mutatedSddl = await this.driver.snapshotSecurity(targetDir);
      const verification = await this.restoreBackup(backup);
      const passed =
        mutatedSddl.includes(syntheticSid) &&
        mutatedSddl.includes('ML;OICI;NW;;;LW') &&
        verification.verified;

      return {
        passed,
        probeDir,
        baselineSddl: backup.sddl,
        mutatedSddl,
        restoredSddl: verification.afterRestoreSddl,
        lowLabelCleared: !verification.afterRestoreSddl.includes('ML;OICI;NW;;;LW'),
        detail: passed
          ? 'DACL snapshot, capability grant + Low label, and clean restoration verified.'
          : 'Round-trip verification detected mismatch during grant or restore.',
      };
    } finally {
      if (backup) {
        try {
          await this.driver.restoreSecurity(targetDir, backup.sddl);
        } catch (cleanupErr: unknown) {
          logger.warn('[WindowsAclDoctor] Probe cleanup restore warning', cleanupErr);
        }
      }
      try {
        fs.rmSync(probeDir, { recursive: true, force: true });
      } catch (rmErr: unknown) {
        logger.warn('[WindowsAclDoctor] Probe directory removal warning', rmErr);
      }
    }
  }

  public async recoverOrphanedBackups(backupDir: string): Promise<DaclRecoveryReport> {
    const resolvedDir = path.resolve(backupDir);
    const files = this.listPendingBackupFiles(resolvedDir);
    const recovered: DaclRestoreVerification[] = [];
    const skippedActive: string[] = [];
    const failures: Array<{ file: string; error: string }> = [];

    for (const filePath of files) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = daclBackupRecordSchema.parse(JSON.parse(raw));
        if (parsed.pid !== process.pid && isPidAlive(parsed.pid)) {
          skippedActive.push(filePath);
          continue;
        }
        if (!fs.existsSync(parsed.targetPath)) {
          fs.rmSync(filePath, { force: true });
          continue;
        }
        const verification = await this.restoreBackup(parsed);
        recovered.push(verification);
        if (verification.verified) {
          fs.rmSync(filePath, { force: true });
        }
      } catch (err: unknown) {
        failures.push({
          file: filePath,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      scannedDir: resolvedDir,
      totalBackups: files.length,
      recovered,
      skippedActive,
      failures,
    };
  }

  private listPendingBackupFiles(backupDir: string): string[] {
    if (!fs.existsSync(backupDir)) {
      return [];
    }
    try {
      return fs
        .readdirSync(backupDir)
        .filter((name) => name.startsWith('backup-') && name.endsWith('.json'))
        .map((name) => path.join(backupDir, name));
    } catch (err: unknown) {
      logger.warn('[WindowsAclDoctor] Unable to list backup directory', { backupDir, err });
      return [];
    }
  }
}

function extractDaclSegment(sddl: string): string {
  const saclIdx = sddl.indexOf('S:');
  return saclIdx >= 0 ? sddl.slice(0, saclIdx) : sddl;
}
