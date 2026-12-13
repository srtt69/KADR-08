"""Second launches bring back this installation's personal WinForms window."""
import ctypes
from ctypes import wintypes as wt
import os
from pathlib import Path
import time


def restore_player(host_path):
    if os.name!='nt' or not host_path.is_file():
        return False

    user = ctypes.WinDLL('user32')
    kernel = ctypes.WinDLL('kernel32')
    kernel.OpenProcess.argtypes = [wt.DWORD,wt.BOOL,wt.DWORD]
    kernel.OpenProcess.restype = wt.HANDLE
    kernel.QueryFullProcessImageNameW.argtypes = [wt.HANDLE,wt.DWORD,wt.LPWSTR,ctypes.POINTER(wt.DWORD)]
    kernel.CloseHandle.argtypes = [wt.HANDLE]
    user.FindWindowExW.argtypes = [wt.HWND,wt.HWND,wt.LPCWSTR,wt.LPCWSTR]
    user.FindWindowExW.restype = wt.HWND
    user.GetWindowThreadProcessId.argtypes = [wt.HWND,ctypes.POINTER(wt.DWORD)]
    user.GetClassNameW.argtypes = [wt.HWND,wt.LPWSTR,ctypes.c_int]
    user.IsIconic.argtypes = user.IsWindowVisible.argtypes = [wt.HWND]
    user.ShowWindowAsync.argtypes = [wt.HWND,ctypes.c_int]
    user.SetForegroundWindow.argtypes = [wt.HWND]
    user.FlashWindow.argtypes = [wt.HWND,wt.BOOL]
    user.AllowSetForegroundWindow.argtypes = [wt.DWORD]
    expected = host_path.resolve()
    # FindWindowEx includes hidden top-level windows. This also handles a
    # minimized 0.4/0.5 host still running during a launcher update.
    window = None
    while True:
        window = user.FindWindowExW(None,window,None,'KADR-08')
        if not window:
            return False
        klass = ctypes.create_unicode_buffer(256)
        user.GetClassNameW(window,klass,len(klass))
        if not klass.value.startswith('WindowsForms10.Window.'):
            continue
        pid = wt.DWORD()
        user.GetWindowThreadProcessId(window,ctypes.byref(pid))
        process = kernel.OpenProcess(0x1000,False,pid.value)  # QUERY_LIMITED_INFORMATION
        if not process:
            continue
        try:
            path = ctypes.create_unicode_buffer(32768)
            length = wt.DWORD(len(path))
            if not kernel.QueryFullProcessImageNameW(process,0,path,ctypes.byref(length)):
                continue
            if Path(path.value).resolve()!=expected:
                continue
        finally:
            kernel.CloseHandle(process)
        user.AllowSetForegroundWindow(pid.value)
        if user.IsIconic(window) or not user.IsWindowVisible(window):
            user.ShowWindowAsync(window,9)  # SW_RESTORE
            for _ in range(25):
                if user.IsWindowVisible(window) and not user.IsIconic(window):
                    break
                time.sleep(.02)
        if not user.IsWindowVisible(window) or user.IsIconic(window):
            return False
        if not user.SetForegroundWindow(window):
            user.FlashWindow(window,True)
        return True


def acquire_or_raise(handle,host_path,attempts=25):
    """Retry while an earlier instance starts or finishes closing. Never break its lock."""
    import msvcrt
    for attempt in range(attempts):
        try:
            handle.seek(0)
            msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
            return True
        except OSError:
            if restore_player(host_path):
                return False
            if attempt+1<attempts:
                time.sleep(.12)
    raise ValueError('Фонотека занята. Проверь окно KADR-08 на панели задач, в трее или в браузере. Если плеер закрывается, повтори запуск через несколько секунд.')
