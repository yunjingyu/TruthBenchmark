"""Windows parent side. Only input, guest source, and a fixed execution mode cross this boundary."""
from __future__ import annotations

import atexit
import ctypes as ct
from ctypes import wintypes as wt
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time


def collect_errors(pipe, tail):
    with pipe:
        while chunk := pipe.read1(4096):
            tail.extend(chunk)
            del tail[:-8192]


def diagnostic(phase, reason, code, tail):
    # Only record known error categories, never the raw traceback or guest data.
    names = ("ModuleNotFoundError", "ImportError", "FileNotFoundError", "PermissionError",
             "MemoryError", "OSError", "RuntimeError", "UnicodeError", "WasmtimeError",
             "DLL load failed", "panicked", "allocation failed", "WinError 126", "WinError 193")
    if b"wasi-dll-missing" in tail:
        tags = "wasi-dll-missing"
    elif b"wasi-dll-load" in tail:
        tags = "wasi-dll-load"
    else:
        tags = ",".join(n for n in names if n.encode() in tail) or "unknown"
    status = f"0x{code & 0xffffffff:08X}" if code is not None else "running"
    message = f"WASI {phase}: {reason}, exit={status}, cause={tags}"
    log = Path(__file__).with_name("wasi-diagnostic.log")
    try:
        with log.open("w" if log.exists() and log.stat().st_size > 65536 else "a", encoding="utf8") as file:
            print(time.strftime("%Y-%m-%d %H:%M:%S"), sys.version.split()[0], message, file=file)
    except OSError:
        return message + " (log unavailable)"
    return message


class BasicLimit(ct.Structure):
    _fields_ = [
        ("ProcessTime", ct.c_int64), ("JobTime", ct.c_int64), ("Flags", wt.DWORD),
        ("MinimumWorkingSet", ct.c_size_t), ("MaximumWorkingSet", ct.c_size_t),
        ("ActiveProcessLimit", wt.DWORD), ("Affinity", ct.c_size_t),
        ("PriorityClass", wt.DWORD), ("SchedulingClass", wt.DWORD)
    ]


class ExtendedLimit(ct.Structure):
    _fields_ = [
        ("Basic", BasicLimit), ("IoCounters", ct.c_uint64 * 6),
        ("ProcessMemoryLimit", ct.c_size_t), ("JobMemoryLimit", ct.c_size_t),
        ("PeakProcessMemoryUsed", ct.c_size_t), ("PeakJobMemoryUsed", ct.c_size_t)
    ]


def restrict_process(proc):
    """Kill the isolated runner on parent exit, including cancellation by the desktop app."""
    k32 = ct.WinDLL("kernel32", use_last_error=True)
    create = k32.CreateJobObjectW
    create.argtypes = [wt.LPVOID, wt.LPCWSTR]
    create.restype = wt.HANDLE
    set_info = k32.SetInformationJobObject
    set_info.argtypes = [wt.HANDLE, ct.c_int, wt.LPVOID, wt.DWORD]
    assign = k32.AssignProcessToJobObject
    assign.argtypes = [wt.HANDLE, wt.HANDLE]
    close = k32.CloseHandle
    close.argtypes = [wt.HANDLE]
    job = create(None, None)
    if not job:
        raise ct.WinError(ct.get_last_error())
    limits = ExtendedLimit()
    # KILL_ON_JOB_CLOSE | PROCESS_MEMORY | ACTIVE_PROCESS
    limits.Basic.Flags = 0x2000 | 0x100 | 0x8
    limits.Basic.ActiveProcessLimit = 1
    limits.ProcessMemoryLimit = 2 * 1024**3
    if not set_info(job, 9, ct.byref(limits), ct.sizeof(limits)) or not assign(job, int(proc._handle)):
        error = ct.get_last_error()
        close(job)
        raise ct.WinError(error)
    return lambda: close(job)


class Isolate:
    proc = None
    release = None

    def __init__(self):
        atexit.register(self.stop)

    def stop(self):
        if self.proc:
            if self.proc.poll() is None:
                self.proc.kill()
            self.proc.wait()
            self.proc.stdin.close()
            self.proc.stdout.close()
            self.reader.join(timeout=1)
            self.proc = None
        if self.release:
            self.release()
            self.release = None

    def failure(self, request, reason, extra=b""):
        code = self.proc.poll()
        if code is None and reason == "closed":
            try:
                code = self.proc.wait(timeout=0.2)
            except subprocess.TimeoutExpired:
                pass
        self.stop()
        return diagnostic("init" if request.get("init") else "run", reason, code, bytes(self.tail) + extra)

    def exchange(self, request, timeout):
        proc = self.proc
        expired = threading.Event()

        def terminate():
            expired.set()
            if proc.poll() is None:
                proc.kill()

        # Wall clock also covers blocking WASI syscalls. The runtime cannot
        # suppress the deadline by catching exceptions in the guest.
        timer = threading.Timer(timeout, terminate)
        timer.start()
        try:
            data = json.dumps(request, ensure_ascii=False).encode("utf8") + b"\n"
            proc.stdin.write(data)
            proc.stdin.flush()
            line = proc.stdout.readline(32 * 1024**2)
        except OSError as exc:
            if not expired.is_set():
                raise RuntimeError(self.failure(request, f"pipe {exc.winerror}")) from exc
            line = b""
        finally:
            timer.cancel()
            timer.join()
        if expired.is_set():
            self.stop()
            return {"note": "timeout"}
        if not line.endswith(b"\n"):
            raise RuntimeError(self.failure(request, "truncated" if line else "closed"))
        try:
            result = json.loads(line)
            if not isinstance(result, dict):
                raise ValueError()
        except ValueError:
            raise RuntimeError(self.failure(request, "invalid record")) from None
        if result.get("error"):
            raise RuntimeError(self.failure(request, "runner error", str(result["error"]).encode()))
        return result

    def run(self, source, stdin, timeout):
        if self.proc is None:
            folder = Path(__file__).resolve().parent
            child_env = {k: os.environ[k] for k in ("SystemRoot", "TEMP", "TMP") if k in os.environ}
            self.proc = subprocess.Popen(
                [sys.executable, "-I", "-B", "-u", str(folder / "wasi_runner.py")],
                cwd=folder, env=child_env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW,
            )
            self.tail = bytearray()
            self.reader = threading.Thread(target=collect_errors, args=(self.proc.stderr, self.tail), daemon=True)
            self.reader.start()
            try:
                self.release = restrict_process(self.proc)
                result = self.exchange({"init": True}, 90)
                if result.get("ready") is not True:
                    raise RuntimeError("WASI initialization timed out")
            except BaseException:
                self.stop()
                raise
        return self.exchange({"source": source, "stdin": stdin}, timeout)
