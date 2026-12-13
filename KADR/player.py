"""Local desktop player. Only the UI and indexed media are served."""
import html, hashlib, http.client, ipaddress, json, mimetypes, os, re, secrets, socket
from contextlib import contextmanager, closing
import sqlite3, subprocess, sys, tempfile, threading, time, webbrowser, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlencode, unquote

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor'))
sys.path.insert(0, str(ROOT / 'vendor' / 'yt_dlp.zip'))
sys.path.insert(0,str(ROOT/'catalog_lib'))
import music_sources, catalogs
from session import open_profile, Locked
import backup
from accounts import Accounts
from kadr_server import Fault
from functools import lru_cache
import mutagen
from mutagen.id3 import ID3
from mutagen.mp4 import MP4

PORTABLE = True
DATA = (Path(sys.executable).parent if getattr(sys,'frozen',False) else ROOT) / 'data'
if getattr(sys, 'frozen', False) and (DATA.parent/'installed.flag').is_file():
    DATA=DATA.parent.parent/'data'
PERSONAL_DATA = DATA
closing_at = None
listeners = 0

def store_path(path):
    if not path:
        return ''
    return str(Path(path).relative_to(DATA) if PORTABLE else path)

def media_path(stored):
    if not stored:
        return None
    path = (DATA / stored).resolve()
    if PORTABLE and not path.is_relative_to(DATA.resolve()):
        return None
    return path if path.is_file() else None

MAX = 300 * 1024**2
ZIP_LIMIT = 900 * 1024**2
EXT = backup.AUDIO
STATIC = {'/accounts.js':'accounts.js','/accounts.css':'accounts.css','/signal.js':'signal.js','/vault.js':'vault.js','/lang.js':'lang.js','/profile.js':'profile.js','/eq.js':'eq.js','/mark.svg':'mark.svg','/':'index.html','/style.css':'style.css','/app.js':'app.js','/art.js':'art.js'}
TOKEN = secrets.token_hex(24)
lock = threading.RLock()
requests_lock = threading.Lock()
restoring = False
ACCESS = secrets.token_urlsafe(32)
last_seen = time.monotonic()
busy = 0

def init():
    DATA.mkdir(exist_ok=True)
    with db() as c:
        c.execute(backup.SCHEMA)

@contextmanager
def db():
    c = sqlite3.connect(DATA / 'catalog.sqlite')
    c.row_factory = sqlite3.Row
    with closing(c), c:
        yield c

@lru_cache(maxsize=6000)
def info(path, mtime):
    try:
        f=mutagen.File(path)
        return dict(seconds=round(f.info.length,2),rate=getattr(f.info,'sample_rate',0),
                    bitrate=round((getattr(f.info,'bitrate',0) or 0)/1000))
    except Exception:
        return {}

def catalog():
    with db() as c:
        rows=c.execute('SELECT * FROM tracks ORDER BY rowid DESC').fetchall()
    result=[]
    for r in rows:
        path=media_path(r['path'])
        if path:
            result.append({**{k:r[k] for k in ('id','title','artist','album','num','source')},
                 'format':path.suffix[1:].upper(), **info(path,path.stat().st_mtime_ns),
                 'url':'/media/'+r['id'], 'cover':'/cover/'+r['id'] if r['cover'] else ''})
    return result

def change_track(req,delete):
    key=music_sources.checked(req.get('id'),r'[0-9a-f]{64}')
    with lock, db() as c:
        row=c.execute('SELECT path FROM tracks WHERE id=?',(key,)).fetchone()
        if not row: raise ValueError('Трек уже недоступен.')
        if delete:
            path=media_path(row['path'])
            if (not path or not path.is_relative_to(DATA.resolve()/'Музыка')
                    or path.suffix.lower() not in EXT or not path.stem.endswith(' '+key[:8])):
                raise ValueError('Удаление возможно только внутри фонотеки.')
            if req.get('confirm')!=key: raise ValueError('Подтверди удаление.')
            try: path.unlink()
            except OSError as e: raise ValueError('Файл занят или защищён от записи.') from e
            c.execute('DELETE FROM tracks WHERE id=?',(key,))
        else:
            fields=[str(req.get(k,'')).strip()[:300] for k in ('title','artist','album')]
            if not all(fields): raise ValueError('Заполни все поля.')
            c.execute('UPDATE tracks SET title=?,artist=?,album=? WHERE id=?',(*fields,key))
    return True


def clean(s):
    v = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', str(s)).strip(' .')[:55].strip(' .')
    if re.match(r'^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)', v, re.I):
        v = '_' + v
    return v or 'Без названия'

def metadata(path, name, defaults):
    f = mutagen.File(path, easy=True)
    if f is None or not f.info.length:
        raise ValueError('Файл не содержит поддерживаемой аудиозаписи.')
    def field(key, default):
        v = (f.tags or {}).get(key)
        return str(v[0] if isinstance(v, list) else v or default)[:300]
    title = field('title',defaults.get('title') or Path(name).stem)
    artist = field('artist',defaults.get('artist') or 'Без исполнителя')
    album = field('album',defaults.get('album') or 'Без альбома')
    m = re.search(r'\d+', field('tracknumber',str(defaults.get('num',0))))
    num = int(m[0][:5]) if m else 0
    cover = None
    raw = mutagen.File(path)
    if getattr(raw,'pictures',None):
        cover = raw.pictures[0].data
    elif isinstance(raw.tags, ID3) and raw.tags.getall('APIC'):
        cover = raw.tags.getall('APIC')[0].data
    elif isinstance(raw, MP4) and raw.get('covr'):
        cover = bytes(raw['covr'][0])
    return title, artist, album, num, cover

def import_track(path, name, source, defaults, art=None):

    with path.open('rb') as f:
        ident = hashlib.file_digest(f, 'sha256').hexdigest()
    with lock, db() as c:
        old = c.execute('SELECT path FROM tracks WHERE id=?',(ident,)).fetchone()
        if old and media_path(old[0]):
            return 0
        try:
            title,artist,album,num,image = metadata(path,name,defaults)
        except Exception as e:
            raise ValueError('Не удалось прочитать аудио или теги. Проверь формат файла.') from e
        if path.suffix=='.mp3' and defaults:
            # Touch only the copy in the temporary import directory.
            try:
                tags=mutagen.File(path, easy=True)
                changed=False
                for field,value in [('artist',artist),('title',title),('album',album)]:
                    if not tags.get(field) and defaults.get(field):
                        tags[field]=[value]
                        changed=True
                if changed:
                    tags.save()
            except (mutagen.MutagenError, KeyError, ValueError):
                pass
        folder = DATA/'Музыка'/clean(artist)/clean(album)
        folder.mkdir(parents=True,exist_ok=True)
        dst = folder/((f'{num:02} ' if num else '')+clean(title)+' '+ident[:8]+path.suffix)
        if dst.exists():
            raise ValueError('Имя уже занято.')
        img = image or art
        cover = ''
        if img and len(img)<10*1024**2 and img.startswith((b'\xff\xd8\xff',b'\x89PNG')):
            cover = folder/('cover-'+hashlib.sha256(img).hexdigest()[:12]+('.png' if img.startswith(b'\x89') else '.jpg'))
            if not cover.exists():
                cover.write_bytes(img)
        # Renaming out of TemporaryDirectory on NTFS preserves its owner-only
        # ACL. Create the library copy here so it inherits the music folder ACL.
        if os.name=='nt':
            staging=folder/(secrets.token_hex(12)+'.part')
            try:
                with path.open('rb') as src, staging.open('xb') as out:
                    transfer(src,out,MAX)
                staging.rename(dst)
            finally:
                staging.unlink(missing_ok=True)
        else:
            path.rename(dst)
        c.execute('INSERT OR REPLACE INTO tracks VALUES (?,?,?,?,?,?,?,?)',
                  (ident,title,artist,album,num,store_path(dst),store_path(cover),source))
        return 1

def transfer(src, dst, limit):
    total = 0
    while block := src.read(1024*256):
        total += len(block)
        if total > limit:
            raise ValueError('Превышен размер файла.')
        dst.write(block)

def ingest(path,name,source,defaults=None):
    defaults = defaults or {}
    with path.open('rb') as src:
        is_zip = src.read(4)==b'PK\x03\x04'
    if is_zip or name.lower().endswith('.zip'):
        with zipfile.ZipFile(path) as z:
            defaults.setdefault('album',Path(name).stem)
            files=z.infolist()
            if len(files)>500 or sum(i.file_size for i in files)>ZIP_LIMIT:
                raise ValueError('Слишком большой архив (до 900 МБ в распакованном виде).')
            art=next((z.read(i) for i in files if Path(i.filename).suffix.lower() in ('.jpg','.jpeg','.png') and i.file_size<10*1024**2),None)
            count=bad=found=0
            for i in files:
                suffix=Path(i.filename).suffix.lower()
                if i.is_dir() or suffix not in EXT or Path(i.filename).name.startswith('._'):
                    continue
                found+=1
                item=path.parent/('track'+suffix)
                try:
                    with z.open(i) as src,item.open('wb') as dst:
                        transfer(src,dst,MAX)
                    count+=import_track(item,Path(i.filename).name,source,defaults,art)
                except (ValueError,zipfile.BadZipFile):
                    bad+=1
            if not found or found==bad:
                raise ValueError('В архиве нет читаемых аудиофайлов.')
            return {'added':count,'failed':bad}
    return {'added':import_track(path,name,source,defaults)}

# Resolve once, pin the public address for the TCP connection and verify TLS against the original host.
def remote(url, output=None, relay=None, agent=None, mime=None):
    retried=False
    for _ in range(6):
        u=urlsplit(url)
        if u.scheme!='https' or not u.hostname or u.username or u.password or u.port not in (443,None):
            raise ValueError('Нужна прямая HTTPS-ссылка на публичный файл.')
        ips=[r[4][0] for r in socket.getaddrinfo(u.hostname,443,socket.AF_INET,socket.SOCK_STREAM)]
        if not ips or not all(ipaddress.ip_address(i).is_global and not ipaddress.ip_address(i).is_multicast for i in ips):
            raise ValueError('Этот адрес недоступен.')
        con=http.client.HTTPSConnection(u.hostname,timeout=25)
        con._create_connection=lambda addr,*args,**kw:socket.create_connection((ips[0],443),25)
        try:
            headers={'User-Agent':agent or 'KADR-08/1.0', 'Accept':'*/*' if output or relay else 'application/json'}
            if relay:
                span=relay.headers.get('Range','')
                if re.fullmatch(r'bytes=[0-9]+-[0-9]*',span): headers['Range']=span
            con.request('GET',(u.path or '/')+('?' +u.query if u.query else ''),headers=headers)
            res=con.getresponse()
            if res.status in (301,302,303,307,308):
                url=urljoin(url,res.getheader('Location',''))
                continue
            if relay and res.status in (200,206):
                typ=res.getheader('Content-Type','').split(';')[0]
                if not typ.startswith(('audio/','video/mp4','application/octet-stream')):
                    raise ValueError('Аудиопоток недоступен.')
                send_stream(relay,res,res.status,res.headers,mime or typ)
                return
            if res.status==429:
                wait=res.getheader('Retry-After','10')
                if not retried and wait.isdigit() and int(wait)<=25:
                    retried=True
                    con.close()
                    time.sleep(max(5,int(wait)))
                    continue
                raise ValueError('Сервис просит сделать паузу между загрузками.')
            if res.status!=200:
                raise ValueError('Сервер отклонил запрос (HTTP %s).'%res.status)
            if output is None:
                try:
                    obj=json.loads(res.read(5*1024**2))
                except (ValueError,UnicodeError):
                    raise ValueError('Каталог вернул страницу вместо данных. Попробуй позже.')
                return obj
            if int(res.getheader('Content-Length',0))>ZIP_LIMIT:
                raise ValueError('Файл больше 900 МБ.')
            content_type=res.getheader('Content-Type','').split(';')[0].lower()
            if content_type in ('text/html','application/json','text/plain'):
                raise ValueError('Источник вернул страницу вместо аудиофайла.')
            with output.open('wb') as dst:
                transfer(res,dst,ZIP_LIMIT)
            if res.getheader('Content-Length') and output.stat().st_size!=int(res.getheader('Content-Length')):
                raise ValueError('Скачалась только часть файла. Повтори загрузку.')
            name=Path(unquote(u.path)).name
            disp=res.getheader('Content-Disposition','')
            match=re.search(r'filename="([^"]+)"',disp)
            if match:
                name=Path(match[1]).name
            return name,res.getheader('Content-Type','').split(';')[0]
        finally:
            con.close()
    raise ValueError('Слишком много перенаправлений.')

def source_track(req, folder):
    url,hint,defaults=music_sources.resolve(req,remote,folder)
    if req['provider']=='ytmusic':
        for k in ('title','artist','album'):
            if req.get(k): defaults[k]=str(req[k])[:300]
        defaults['num']=int(req.get('num') or 0)
    if url:
        tmp=folder/'audio'
        name,mime=remote(url,tmp)
        ext=Path(hint).suffix.lower() or Path(name).suffix.lower()
        if ext not in EXT:
            ext={'audio/wave':'.wav','audio/x-wav':'.wav','audio/mp4':'.m4a','audio/mpeg':'.mp3'}.get(mime,mimetypes.guess_extension(mime))
        if ext not in EXT:
            raise ValueError('Сервис вернул неподдерживаемый формат аудио.')
        path=tmp.with_suffix(ext)
        tmp.rename(path)
    else:
        path=folder/'audio.m4a'
    if path.stat().st_size>MAX:
        raise ValueError('Трек превышает 300 МБ.')
    audio=mutagen.File(path)
    if audio is None or audio.info.length<=0:
        raise ValueError('Сервис не отдал читаемый аудиофайл.')
    expected=float(defaults.get('duration') or 0)
    if audio.info.length+max(4,expected*.05)<expected:
        raise ValueError('Источник вернул короткий фрагмент. Файл не добавлен.')
    with path.open('rb') as f:
        ident=hashlib.file_digest(f,'sha256').hexdigest()
    added=import_track(path,defaults.get('title') or path.name,music_sources.LABELS[req['provider']],defaults)
    return {'added':added,'track':ident}

def send_stream(handler,response,status,headers,typ):
    handler.send_response(status)
    handler.send_header('Content-Type',typ)
    handler.send_header('X-Content-Type-Options','nosniff')
    handler.send_header('Cache-Control','no-store')
    handler.send_header('Cross-Origin-Resource-Policy','same-origin')
    for k in ('Content-Length','Content-Range','Accept-Ranges'):
        if headers.get(k): handler.send_header(k,headers.get(k))
    handler.end_headers()
    read=getattr(response,'read1',response.read)
    try:
        while chunk:=read(65536):
            handler.wfile.write(chunk)
    except Exception:
        # Closing or seeking the audio element cancels the previous range.
        handler.close_connection=True

def relay_youtube(handler,url,headers):
    from yt_dlp import YoutubeDL
    from yt_dlp.networking import Request
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname.endswith('.googlevideo.com'):
        return handler.send_error(403)
    span=handler.headers.get('Range','')
    h=dict(headers)
    if re.fullmatch(r'bytes=[0-9]+-[0-9]*',span): h['Range']=span
    with YoutubeDL(dict(quiet=True,logger=music_sources.Quiet(),socket_timeout=18,cachedir=False),auto_init=False) as client:
        try:
            with client.urlopen(Request(url,headers=h)) as res:
                if res.status not in (200,206): return handler.send_error(502)
                send_stream(handler,res,res.status,res.headers,'audio/mp4')
        except Exception:
            handler.send_error(502)


streams={}

def listen(req):
    url,ua,mime=music_sources.stream_info(req,remote)
    nonce=secrets.token_urlsafe(24)
    with lock:
        while len(streams)>=32: streams.pop(next(iter(streams)))
        streams[nonce]=(url,ua,mime)
    return {'url':'/stream/'+nonce}


class Upload:
    """Drain unread bytes on rejection so the browser receives the JSON error."""
    def __init__(self, src, size):
        self.src, self.left = src, size

    def read(self, n):
        block = self.src.read(min(n,self.left))
        self.left -= len(block)
        return block

    def drain(self):
        while self.left and self.read(backup.CHUNK):
            pass


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):
        pass
    def valid(self):
        return self.headers.get('Host')=='127.0.0.1:'+str(self.server.server_port)
    def headers_out(self,mime,n,status=200,extra=None):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(n))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://lh3.googleusercontent.com https://yt3.googleusercontent.com https://i.ytimg.com https://avatars.yandex.net; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
        for k,v in (extra or {}).items():
            self.send_header(k,v)
        self.end_headers()
    def send(self,result,status=200):
        b=json.dumps(result).encode()
        self.headers_out('application/json',len(b),status)
        self.wfile.write(b)
    def do_GET(self):
        global last_seen, closing_at, listeners
        if not self.valid():
            return self.send_error(403)
        if self.server.private:
            cookie = 'kadr' + str(self.server.server_port) + '=' + ACCESS
            if self.server.entry and self.path == self.server.entry:
                self.server.entry = None
                self.headers_out('text/plain',0,303,{'Location':'/', 'Set-Cookie':cookie+'; HttpOnly; SameSite=Strict; Path=/'})
                return
            if cookie not in self.headers.get('Cookie','').split('; '):
                return self.send_error(403)
        if PORTABLE and self.path=='/window/'+TOKEN:
            # Browser closes this stream even if a pagehide notification gets lost.
            self.send_response(200)
            self.send_header('Content-Type','text/event-stream')
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            with lock:
                listeners+=1
                closing_at=None
            try:
                while True:
                    self.wfile.write(b': connected\n\n')
                    self.wfile.flush()
                    time.sleep(.65)
            except OSError:
                pass
            finally:
                with lock:
                    listeners-=1
                    if not listeners: closing_at=time.monotonic()+3
            return
        if self.path.startswith('/stream/'):
            item=streams.get(self.path[8:])
            if not item: return self.send_error(404)
            try:
                if item[2]: return relay_youtube(self,item[0],item[1])
                return remote(item[0],relay=self,agent=item[1],mime=item[2])
            except (OSError,http.client.HTTPException,ValueError):
                return self.send_error(502)
        if self.path in STATIC:
            path=ROOT/STATIC[self.path]
            b=path.read_bytes()
            if self.path=='/':
                last_seen=time.monotonic()
                closing_at=None
                if PORTABLE:
                    with lock:
                        try:
                            data=self.server.profile.read()
                            locked=False
                        except Locked:
                            data='{}'
                            locked=True
                        b=b.replace(b'__LOCKED__', b'1' if locked else b'0')
                    b=b.replace(b'__GUEST__',b'1' if self.server.profile.guest else b'0')
                    b=b.replace(b'<title>', ('<meta name="volna-usb" content="'+html.escape(data,quote=True)+'"><title>').encode(),1)
                b=b.replace(b'__TOKEN__',TOKEN.encode())
            self.headers_out({'.svg':'image/svg+xml','.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.suffix]+'; charset=utf-8',len(b))
            self.wfile.write(b)
            return
        if not re.fullmatch('/(media|cover)/[a-f0-9]{64}',self.path):
            return self.send_error(404)
        _,kind,key=self.path.split('/')
        with db() as c:
            r=c.execute('SELECT path,cover FROM tracks WHERE id=?',(key,)).fetchone()
        path=media_path(r['path' if kind=='media' else 'cover']) if r else None
        if not path or not path.is_file():
            return self.send_error(404)
        n=path.stat().st_size
        extra={'Accept-Ranges':'bytes'}
        a,b=0,n-1
        m=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
        if m:
            a=int(m[1])
            b=min(int(m[2] or b),b)
            if a>b:
                return self.send_error(416)
            extra['Content-Range']=f'bytes {a}-{b}/{n}'
        self.headers_out(mimetypes.guess_type(path)[0] or 'application/octet-stream',b-a+1,206 if m else 200,extra)
        with path.open('rb') as f:
            f.seek(a)
            try:
                while a<=b:
                    chunk=f.read(min(131072,b-a+1))
                    if not chunk: break
                    a+=len(chunk)
                    self.wfile.write(chunk)
            except (ConnectionError,OSError):
                pass
    def do_POST(self):
        global last_seen,busy,restoring,TOKEN
        if not self.valid() or self.headers.get('X-Volna')!=TOKEN or self.headers.get('Origin')!='http://'+self.headers['Host']:
            return self.send_error(403)
        last_seen=time.monotonic()
        exclusive=self.path in ('/restore','/recover')
        with requests_lock:
            if restoring or (exclusive and busy) or self.headers.get('X-Volna')!=TOKEN:
                return self.send({'error':'Дождись завершения текущей операции.'},409)
            busy+=1
            restoring=exclusive
        try:
            n=int(self.headers.get('Content-Length','0'))
            profile=self.server.profile
            if self.path=='/account':
                if profile.guest:
                    return self.send_error(403)
                if not 0<n<=16790000: return self.send_error(413)
                try:
                    req=json.loads(self.rfile.read(n))
                    if not isinstance(req,dict): raise Fault('invalid')
                    if req.get('action')!='apply' and n>8192: raise Fault('size')
                    with requests_lock:
                        if self.headers.get('X-Volna')!=TOKEN: return self.send_error(403)
                    result=profile.handle(req)
                    if result.get('reload'):
                        with lock:
                            TOKEN=secrets.token_hex(24)
                            streams.clear()
                    return self.send(result)
                except Fault as e:
                    return self.send({'error':str(e)},400)
                except (OSError,sqlite3.Error,Locked):
                    return self.send({'error':'storage'},400)
                except (KeyError,ValueError,TypeError,AttributeError,RecursionError,OverflowError):
                    return self.send({'error':'invalid'},400)
            if self.path in ('/backup','/restore','/recover','/backups'):
                if profile.guest: return self.send_error(403)
                if self.path in ('/restore','/recover') and profile.doc:
                    return self.send({'error':'Сначала выйди из аккаунта.'},409)
                if self.path=='/restore':
                    if not 0<n<2**40: return self.send_error(413)
                    line=self.rfile.readline(min(n,2048))
                    if not line.endswith(b'\n'): return self.send_error(400)
                    password=json.loads(line)
                    upload=Upload(self.rfile,n-len(line))
                    self.connection.settimeout(45)
                    try:
                        with lock:
                            result=backup.restore(profile,upload,upload.left,password)
                            TOKEN=secrets.token_hex(24)
                            info.cache_clear()
                            streams.clear()
                    finally:
                        upload.drain()
                    return self.send(result)
                if not 0<n<=4096: return self.send_error(413)
                req=json.loads(self.rfile.read(n))
                if self.path=='/recover':
                    with lock:
                        profile.recover()
                        TOKEN=secrets.token_hex(24)
                    return self.send(True)
                if self.path=='/backups':
                    folder=DATA.parent/'backups'
                    folder.mkdir(exist_ok=True)
                    os.startfile(str(folder))
                    return self.send(True)
                with lock:
                    result=backup.export(profile,req.get('password'))
                return self.send(result)
            if PORTABLE and self.path=='/settings':
                if not 0<n<=16777216: return self.send_error(413)
                state=json.loads(self.rfile.read(n))
                with lock:
                    if self.headers.get('X-Volna')!=TOKEN: return self.send_error(403)
                    self.server.profile.write(state)
                return self.send(True)
            if self.path=='/import':
                name=Path(unquote(self.headers.get('X-Name',''))).name
                ext=Path(name).suffix.lower()
                if ext not in EXT|{'.zip'} or not 0<n<=(ZIP_LIMIT if ext=='.zip' else MAX):
                    raise ValueError('Нужен аудиофайл до 300 МБ или ZIP до 900 МБ.')
                with tempfile.TemporaryDirectory(dir=DATA) as d:
                    path=Path(d)/('input'+ext)
                    with path.open('wb') as out:
                        while n:
                            block=self.rfile.read(min(n,256*1024))
                            if not block: raise ValueError('Загрузка прервалась.')
                            out.write(block)
                            n-=len(block)
                    return self.send(ingest(path,name,'Импорт'))
            if n>16384: return self.send_error(413)
            req=json.loads(self.rfile.read(n) or '{}')
            if self.path=='/ping': return self.send(True)
            if self.path=='/catalog': return self.send(catalog())
            if self.path=='/suggest': return self.send(catalogs.suggest(req,remote))
            if self.path=='/search':
                return self.send(music_sources.search(req,remote))
            if self.path=='/listen': return self.send(listen(req))
            if self.path in ('/delete','/edit'): return self.send(change_track(req,self.path=='/delete'))
            if self.path=='/download':
                if self.server.profile.guest:
                    return self.send({'error':'Скачивание отключено в гостевом режиме.'},403)
                with tempfile.TemporaryDirectory(dir=DATA) as d:
                    return self.send(source_track(req,Path(d)))
            self.send_error(404)
        except (ValueError,zipfile.BadZipFile) as e:
            self.send({'error':str(e)},400)
        except (socket.timeout,TimeoutError):
            self.send({'error':'Сервис не ответил вовремя. Повтори запрос или выбери другой источник.'},504)
        except socket.gaierror:
            self.send({'error':'Не удалось найти сервер. Проверь интернет или выбери другой источник.'},502)
        except (http.client.HTTPException, OSError):
            self.send({'error':'Проверь сеть, доступ к файлу и свободное место.'},400)
        except Exception:
            self.send({'error':'Не удалось обработать файл или ответ сервера.'},400)
        finally:
            with requests_lock:
                busy-=1
                if exclusive: restoring=False
            last_seen=time.monotonic()

def launch():
    global DATA
    with open_profile(PERSONAL_DATA, '--guest' in sys.argv) as profile:
        DATA=profile.path
        try:
            if not profile.guest and os.name=='nt':
                import msvcrt
                with (DATA.parent/'.kadr-session.lock').open('a+b') as handle:
                    try:
                        msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
                    except OSError:
                        raise ValueError('Эта фонотека уже открыта. Закрой предыдущее окно KADR-08.')
                    run_app(profile)
            else:
                run_app(profile)
        finally:
            DATA=PERSONAL_DATA


def run_app(profile):
    init()
    test='--serve' in sys.argv
    isolated=test and '.tests' in PERSONAL_DATA.parts
    if test and not isolated:
        raise SystemExit('Run --serve only on disposable .tests copies.')
    port=int(os.environ.get('KADR_TEST_PORT','17866')) if isolated else 0
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
    root=(PERSONAL_DATA.parent/'account-test' if test else
          Path(os.environ.get('LOCALAPPDATA',Path.home()))/'KADR-08'/'Identity')
    server.profile=Accounts(profile,root,testing=test)
    port=server.server_port
    url=f'http://127.0.0.1:{port}/'
    server.private=not test
    host=None
    smoke='--smoke-host' in sys.argv

    def open_window(native):
        server.entry='/open/'+secrets.token_urlsafe(32)
        entry=url.rstrip('/')+server.entry
        exe=ROOT/'native'/'KadrHost.exe'
        if native and exe.is_file() and '--browser' not in sys.argv:
            try:
                return subprocess.Popen([str(exe), entry, 'guest' if profile.guest else 'personal'] + (['--smoke'] if smoke else []))
            except OSError:
                pass
        if smoke: raise SystemExit(3)
        for browser in ('Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'):
            path=next((Path(os.getenv(k,''))/browser for k in ('ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA') if (Path(os.getenv(k,''))/browser).is_file()),None)
            if path:
                subprocess.Popen([str(path),'--app='+entry,'--window-size=1450,930'])
                break
        else:
            webbrowser.open(entry)
    if not test:
        host=open_window(True)
    with server, closing(server.profile):
        server.timeout=.5 if PORTABLE else 2
        while listeners or busy or time.monotonic()-last_seen<180:
            if closing_at and time.monotonic()>=closing_at and not busy and not listeners: break
            if host and host.poll() is not None:
                if smoke: raise SystemExit(host.returncode)
                if host.returncode and not listeners:
                    host=open_window(False)
                elif not busy and not listeners:
                    break
            server.handle_request()
    if smoke: raise SystemExit(host.poll() if host and host.poll() is not None else 4)

if __name__=='__main__':
    try: launch()
    except Exception as e:
        if os.name=='nt':
            import ctypes
            ctypes.windll.user32.MessageBoxW(0,str(e),'KADR-08',16)
        raise



