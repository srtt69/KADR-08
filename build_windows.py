"""Build from an allowlist in a new directory, without copying any user data."""
import hashlib
from importlib.metadata import distribution
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile
from windows_build import build_host, installer

ROOT = Path(__file__).resolve().parent
SOURCES = """KADR.spec player.py instance.py music_sources.py catalogs.py accounts.py kadr_server.py sync_data.py sync_client.py accounts.js accounts.css session.py backup.py vault.js signal.js
index.html style.css app.js eq.js profile.js lang.js art.js mark.svg mark.ico
guide.txt KADR-Guest.cmd pack_windows.py""".split()


def copy_distribution(name, target):
    dist = distribution(name)
    package = name.replace('-', '_')
    for file in dist.files or []:
        if file.parts[0] != package and not file.parts[0].startswith(package + '-'):
            continue
        if '..' in file.parts or '__pycache__' in file.parts or file.suffix == '.pyc':
            continue
        dest = target / file
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dist.locate_file(file), dest)


def build(stage):
    app = stage/'KADR'
    app.mkdir()
    for name in SOURCES:
        shutil.copyfile(ROOT/'KADR'/name, app/name)
    shutil.copyfile(ROOT/'make_tracks.py', stage/'make_tracks.py')
    for package in ('ytmusicapi','certifi','charset-normalizer','idna','requests','urllib3'):
        copy_distribution(package, app/'catalog_lib')
    vendor = app/'vendor'
    copy_distribution('mutagen', vendor)
    yt = distribution('yt-dlp')
    with zipfile.ZipFile(vendor/'yt_dlp.zip','w',zipfile.ZIP_DEFLATED) as z:
        for f in yt.files or []:
            if f.parts[0] == 'yt_dlp' and f.suffix == '.py' and '..' not in f.parts:
                z.write(yt.locate_file(f), str(f).replace('\\','/'))
        if 'yt_dlp/__init__.py' not in z.namelist():
            raise RuntimeError('Missing yt-dlp package')
    license_file = next(f for f in yt.files if f.name == 'LICENSE' and '.dist-info' in f.parts[0])
    shutil.copyfile(yt.locate_file(license_file), vendor/'yt_dlp-LICENSE.txt')

    def run(cwd, *args):
        subprocess.run([sys.executable,'-B',*args],cwd=cwd,check=True)
    run(stage, 'make_tracks.py')
    run(app, '-m','PyInstaller','--log-level','WARN','KADR.spec')
    build_host(app/'dist/KADR-08/_internal/native')
    run(app,'pack_windows.py','dist')
    return app/'KADR-08-Windows-x64.zip'


def main():
    if sys.platform != 'win32' or sys.version_info[:2] != (3,12) or sys.maxsize < 2**32:
        raise SystemExit('Use Windows with Python 3.12 x64')
    dest = ROOT/'dist'
    dest.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='build-',dir=dest) as folder:
        package = build(Path(folder))
        with zipfile.ZipFile(package) as z:
            if z.testzip() is not None:
                raise RuntimeError('Archive verification failed')
            data = [n for n in z.namelist() if '/data/' in n]
            if len(data)!=4 or data.count('KADR-08/data/catalog.sqlite')!=1 or sum(n.endswith('.mp3') for n in data)!=3:
                raise RuntimeError('Unexpected data in clean build')
        setup = installer(package)
        subprocess.run([setup, '--verify'], check=True, timeout=180)
        sums = []
        for f in (package, setup):
            with f.open('rb') as binary:
                sha = hashlib.file_digest(binary,'sha256').hexdigest()
            # New file inherits the destination ACL instead of the temporary
            # build directory's owner-only permissions on Windows.
            ready = dest/(f.name+'.next')
            shutil.copyfile(f,ready)
            ready.replace(dest/f.name)
            sums.append(f'{sha}  {f.name}\n')
            print(dest/f.name,sha)
        (dest/'SHA256SUMS.txt').write_text(''.join(sums),encoding='ascii')


if __name__ == '__main__':
    main()
