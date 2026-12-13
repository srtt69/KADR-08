# -*- mode: python ; coding: utf-8 -*-
from PyInstaller.utils.hooks import collect_submodules
from pathlib import Path
import ssl,sys
sys.path[:0]=['catalog_lib','vendor']

# Some Python distributions require a CA policy file next to ssl.py.
policy = Path(ssl.__file__).with_name('codex-rejected-cas.pem')
ssl_files = [(str(policy), '.')] if policy.exists() else []

hiddenimports = ['yt_dlp.utils._legacy','yt_dlp.compat._legacy','yt_dlp.utils._deprecated','yt_dlp.compat._deprecated']
hiddenimports += collect_submodules('mutagen')


a = Analysis(
    ['player.py'],
    pathex=['catalog_lib','vendor', 'vendor/yt_dlp.zip'],
    binaries=[],
    datas=ssl_files+[('catalog_lib/ytmusicapi/locales','ytmusicapi/locales'),('accounts.js','.'),('accounts.css','.'),('vault.js','.'),('signal.js','.'),('lang.js','.'),('profile.js','.'),('eq.js','.'),('mark.svg','.'),('index.html', '.'), ('style.css', '.'), ('art.js', '.'), ('app.js', '.')],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='KADR-08',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['mark.ico'],
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='KADR-08',
)
