"""Package a clean app directory after running PyInstaller with KADR.spec."""
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile
import player
from importlib.metadata import distribution

root=Path(__file__).resolve().parent
app=Path(sys.argv[1]).resolve()/'KADR-08'
assert (app/'KADR-08.exe').is_file()
ep=sorted((root.parent/'.tests/ep').glob('*.mp3'))
assert len(ep)==3

def add_songs():
    player.init()
    for path in ep:
        with tempfile.TemporaryDirectory(dir=player.DATA) as d:
            copy=Path(d)/path.name
            shutil.copyfile(path,copy)
            print(path.name,player.ingest(copy,path.name,'Волна'))

if '--local' in sys.argv:
    add_songs()
    sys.exit()

if (app/'data').exists():
    raise RuntimeError('Package only a fresh build without a data directory.')
player.PORTABLE=True
player.DATA=app/'data'
add_songs()
assert len(player.catalog())==3
assert not (player.DATA/'settings.json').exists()
with player.db() as db:
    assert all(not Path(r[0]).is_absolute() for r in db.execute('select path from tracks'))
shutil.copyfile(root/'guide.txt',app/'Прочти меня.txt')
shutil.copyfile(root/'KADR-Guest.cmd',app/'KADR-Guest.cmd')
lic=app/'_internal'/'licenses'
lic.mkdir(exist_ok=True)
shutil.copyfile(Path(sys.base_prefix)/'LICENSE.txt',lic/'Python.txt')
for f in root.glob('catalog_lib/*.dist-info/licenses/LICENSE*'):
    shutil.copyfile(f,lic/(f.parents[1].name.split('.dist-info')[0]+'.txt'))
shutil.copyfile(root/'vendor/mutagen-1.47.0.dist-info/COPYING',lic/'Mutagen.txt')
for pkg in ('cryptography','cffi','pycparser'):
    dist=distribution(pkg)
    for f in dist.files:
        if 'LICENSE' in f.name and '.dist-info' in f.parts[0]:
            shutil.copyfile(dist.locate_file(f),lic/(pkg+'-'+f.name+'.txt'))
pi=distribution('pyinstaller')
shutil.copyfile(pi.locate_file(next(f for f in pi.files if f.name=='COPYING.txt' and '.dist-info' in f.parts[0])),lic/'PyInstaller.txt')
shutil.copyfile(root/'vendor/yt_dlp-LICENSE.txt',lic/'yt-dlp.txt')
with zipfile.ZipFile(lic/'sources.zip','w',zipfile.ZIP_DEFLATED) as z:
    for pat in ['accounts.py','kadr_server.py','sync_data.py','sync_client.py','accounts.js','accounts.css','session.py','backup.py','vault.js','signal.js','KADR-Guest.cmd','music_sources.py','vendor/yt_dlp.zip','vendor/yt_dlp-LICENSE.txt','player.py','instance.py','app.js','art.js','style.css','index.html','KADR.spec','catalogs.py','lang.js','profile.js','eq.js','mark.svg','pack_windows.py','guide.txt','catalog_lib/ytmusicapi/**/*.py','vendor/mutagen/**/*.py','mark.ico','vendor/mutagen-1.47.0.dist-info/COPYING']:
        for f in root.glob(pat): z.write(f,f.relative_to(root))
with zipfile.ZipFile(root/'KADR-08-Windows-x64.zip','w',zipfile.ZIP_DEFLATED) as z:
    for f in app.rglob('*'):
        if f.is_file(): z.write(f,f.relative_to(app.parent))
    print('Files',len(z.namelist()))

