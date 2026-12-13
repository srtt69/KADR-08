"""Build the WinForms host and per-user installer with the system C# compiler."""
import hashlib
import os
from pathlib import Path
import subprocess
from urllib.request import urlopen
import zipfile

ROOT = Path(__file__).resolve().parent
SDK = '1.0.3537.50'
URL = f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg'
SHA = '5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa'


def compile_cs(source, exe, *args):
    csc = Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    src = ROOT/'KADR'/'windows'
    subprocess.run([csc, '/nologo', '/platform:x64', '/target:winexe', '/optimize+', '/codepage:65001',
                    '/win32icon:'+str(ROOT/'KADR/mark.ico'), '/win32manifest:'+str(src/'app.manifest'),
                    '/out:'+str(exe), *args, src/source], check=True)


def build_host(dest):
    dest.mkdir(parents=True, exist_ok=True)
    package = ROOT/'.tests/webview.nupkg'
    if not package.exists():
        package = dest/'sdk.tmp'
        with urlopen(URL, timeout=60) as response:
            package.write_bytes(response.read())
    if hashlib.sha256(package.read_bytes()).hexdigest() != SHA:
        raise ValueError('WebView2 SDK checksum mismatch')
    refs = []
    with zipfile.ZipFile(package) as sdk:
        for name in ['lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
                     'runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt']:
            target = dest/Path(name).name
            target.write_bytes(sdk.read(name))
            if name.startswith('lib/'):
                refs.append('/reference:'+str(target))
    if package.name == 'sdk.tmp':
        package.unlink()
    compile_cs('Host.cs', dest/'KadrHost.exe', *refs)


def installer(package):
    setup = package.parent/'KADR-08-Setup.exe'
    remove = package.parent/'Uninstall.exe'
    refs = ['/reference:System.IO.Compression.dll', '/reference:System.IO.Compression.FileSystem.dll',
            '/reference:Microsoft.CSharp.dll']
    compile_cs('Setup.cs', remove, '/define:REMOVE', *refs)
    compile_cs('Setup.cs', setup, *refs, '/resource:'+str(package)+',payload', '/resource:'+str(remove)+',remover')
    return setup
