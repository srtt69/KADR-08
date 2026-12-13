"""Private KADR sync host. No audio, passwords or plaintext music metadata."""
import argparse
import base64
from collections import deque, OrderedDict
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import ssl
import threading
import time

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

PORT = 41808
LIMIT = 16 * 1024**2
LIFE = 30 * 86400
IDLE = 14 * 86400


class Fault(ValueError):
    pass


def check(ok, error='invalid'):
    if not ok:
        raise Fault(error)


def encode(raw):
    return base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')


def decode(text, expected=None):
    check(isinstance(text, str) and len(text) <= LIMIT)
    try:
        raw = base64.b64decode(text+'='*(-len(text)%4), altchars=b'-_', validate=True)
    except ValueError:
        raise Fault('invalid') from None
    check((expected is None or len(raw) == expected) and encode(raw) == text)
    return raw


def token(size=32):
    return encode(secrets.token_bytes(size))


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def nick(value):
    check(isinstance(value, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{2,23}', value), 'nickname')
    return value.lower()


def valid_label(value):
    check(isinstance(value, str) and 1 <= len(value.strip()) <= 40 and value.isprintable(), 'label')
    return value.strip()


def check_snapshot(data):
    check(isinstance(data, str) and len(data) < LIMIT-4096 and len(decode(data)) >= 29, 'size')
    return data


def keys(obj):
    for key, size in [('salt',16),('auth',32),('rescue',32),('wrap',60),('spare',60)]:
        decode(obj[key],size)
    return obj['salt'],digest(obj['auth']),digest(obj['rescue']),obj['wrap'],obj['spare']


class Limits:
    def __init__(self):
        self.items = OrderedDict()
        self.lock = threading.Lock()

    def charge(self, key, maximum, window):
        with self.lock:
            now = time.monotonic()
            q = self.items.setdefault(key, deque())
            self.items.move_to_end(key)
            if len(self.items) > 4096:
                self.items.popitem(last=False)
            while q and q[0] < now-window:
                q.popleft()
            check(len(q) < maximum, 'rate')
            q.append(now)


class Registry:
    def __init__(self, path):
        self.path = path
        self.limits = Limits()
        with self.transaction() as con:
            con.executescript('''
                CREATE TABLE IF NOT EXISTS members(
                    name TEXT PRIMARY KEY COLLATE NOCASE, uid TEXT UNIQUE NOT NULL,
                    salt TEXT, auth TEXT, rescue TEXT, wrap TEXT, spare TEXT, rev INTEGER, payload TEXT);
                CREATE TABLE IF NOT EXISTS devices(
                    id TEXT PRIMARY KEY, uid TEXT REFERENCES members(uid) ON DELETE CASCADE,
                    label TEXT, hashed TEXT UNIQUE, issued INTEGER, seen INTEGER);
                CREATE TABLE IF NOT EXISTS invites(hashed TEXT PRIMARY KEY, until INTEGER);
                CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, salt TEXT);
            ''')
            con.execute('INSERT OR IGNORE INTO config VALUES(1,?)',(token(),))
            self.secret = con.execute('SELECT salt FROM config WHERE id=1').fetchone()[0].encode()

    @contextmanager
    def transaction(self):
        with closing(sqlite3.connect(self.path,timeout=8)) as con, con:
            con.row_factory = sqlite3.Row
            con.execute('PRAGMA foreign_keys=ON')
            con.execute('PRAGMA secure_delete=ON')
            con.execute('BEGIN IMMEDIATE')
            yield con

    def invite(self):
        code = token(24)
        with self.transaction() as db:
            db.execute('DELETE FROM invites')
            db.execute('INSERT INTO invites VALUES(?,?)',(digest(code),int(time.time())+900))
        return code

    def issue(self, db, uid, label, now):
        device, secret = token(16), token()
        db.execute('DELETE FROM devices WHERE issued<=? OR seen<=?',(now-LIFE,now-IDLE))
        check(db.execute('SELECT COUNT(*) FROM devices WHERE uid=?',(uid,)).fetchone()[0] < 16,'full')
        db.execute('INSERT INTO devices VALUES(?,?,?,?,?,?)',
                   (device,uid,valid_label(label),digest(secret),now,now))
        return dict(device=device,secret=secret,uid=uid,expires=now+LIFE)

    def verify(self, row, obj):
        kind = obj.get('method','auth')
        check(kind in ('auth','rescue'))
        decode(obj['proof'],32)
        check(row and hmac.compare_digest(row[kind],digest(obj['proof'])),'auth')
        return kind

    def call(self, operation, obj, bearer='', peer='local'):
        check(isinstance(obj,dict))
        now = int(time.time())
        if operation in ('salt','register','login','unlock','rotate','remove'):
            name = nick(obj['name'])
            self.limits.charge(('auth',peer),80,60)
            self.limits.charge((operation,name),12,60)
        with self.transaction() as db:
            if operation == 'register':
                decode(obj['invite'],24)
                check(db.execute('DELETE FROM invites WHERE hashed=? AND until>?',
                                 (digest(obj['invite']),now)).rowcount,'invite')
                check(not db.execute('SELECT 1 FROM members WHERE name=?',(name,)).fetchone(),'taken')
                uid = obj['uid']
                decode(uid,16)
                db.execute('INSERT INTO members VALUES(?,?,?,?,?,?,?,?,?)',
                           (name,uid,*keys(obj),1,check_snapshot(obj['payload'])))
                return self.issue(db,uid,obj['label'],now)
            if operation in ('salt','login','unlock','rotate','remove'):
                user = db.execute('SELECT * FROM members WHERE name=?',(name,)).fetchone()
                if operation == 'salt':
                    fake = encode(hmac.digest(self.secret,name.encode(),'sha256')[:16])
                    return dict(salt=user['salt'] if user else fake)
                method = self.verify(user,obj)
                uid = user['uid']
                if operation == 'remove':
                    check(method=='auth' and user['uid']==obj['uid'],'auth')
                    db.execute('DELETE FROM members WHERE uid=?',(uid,))
                    return {}
                if operation == 'rotate':
                    check(user['rev']==obj['rev'] and uid==obj['uid'],'conflict')
                    db.execute('UPDATE members SET salt=?,auth=?,rescue=?,wrap=?,spare=?,rev=rev+1,payload=? WHERE uid=?',
                               (*keys(obj),check_snapshot(obj['payload']),uid))
                    db.execute('DELETE FROM devices WHERE uid=?',(uid,))
                    return self.issue(db,uid,obj['label'],now)
                check(operation!='login' or method=='auth')
                result = dict(uid=uid,rev=user['rev'],payload=user['payload'],
                              wrap=user['wrap' if method=='auth' else 'spare'])
                if operation == 'login':
                    result.update(self.issue(db,uid,obj['label'],now))
                return result

            check(len(bearer)==43,'expired')
            row = db.execute('SELECT * FROM devices WHERE hashed=? AND issued>? AND seen>?',
                             (digest(bearer),now-LIFE,now-IDLE)).fetchone()
            check(row,'expired')
            uid, device = row['uid'],row['id']
            if now-row['seen']>=30:
                db.execute('UPDATE devices SET seen=? WHERE id=?',(now,device))
            if operation == 'devices':
                rows = db.execute('SELECT id,label,issued,seen FROM devices WHERE uid=? AND issued>? AND seen>? ORDER BY seen DESC',
                                  (uid,now-LIFE,now-IDLE))
                return dict(devices=[dict(r) for r in rows])
            if operation in ('revoke','logout'):
                target = device if operation=='logout' else obj['device']
                check(operation=='logout' or target!=device)
                check(db.execute('DELETE FROM devices WHERE uid=? AND id=?',(uid,target)).rowcount,'device')
                return {}
            if operation == 'pull':
                result = db.execute('SELECT rev,payload FROM members WHERE uid=?',(uid,)).fetchone()
                return dict(rev=result['rev'],payload=None if obj.get('rev')==result['rev'] else result['payload'])
            if operation == 'push':
                check(type(obj['rev']) is int)
                check(db.execute('UPDATE members SET rev=rev+1,payload=? WHERE uid=? AND rev=?',
                                 (check_snapshot(obj['payload']),uid,obj['rev'])).rowcount,'conflict')
                return dict(rev=obj['rev']+1)
            raise Fault('invalid')


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,code,body):
        data = json.dumps(body,separators=(',',':')).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            peer = self.client_address[0]
            registry = self.server.registry
            registry.limits.charge(('requests',peer),240,60)
            check(self.headers.get_content_type()=='application/json' and 'Origin' not in self.headers)
            check('Transfer-Encoding' not in self.headers and len(self.headers.get_all('Content-Length',[]))==1)
            match = re.fullmatch(r'/v1/([a-z]+)',self.path)
            check(match)
            op = match[1]
            n = int(self.headers['Content-Length'])
            check(0<n<=(LIMIT if op in ('rotate','register','push') else 4096),'size')
            auth = self.headers.get('Authorization','')
            obj = json.loads(self.rfile.read(n))
            result = registry.call(op,obj,auth[7:] if auth.startswith('Bearer ') else '',peer)
        except Fault as e:
            return self.reply(429 if str(e)=='rate' else 400,{'error':str(e)})
        except (KeyError,ValueError,TypeError,OverflowError,RecursionError,sqlite3.Error):
            return self.reply(400,{'error':'invalid'})
        self.reply(200,result)


class Service(ThreadingHTTPServer):
    # Handshake in bounded workers, never on the accept thread.
    request_queue_size = 16
    allow_reuse_address = False

    def process_request(self,request,address):
        if not self.slots.acquire(False):
            request.close()
            return
        try:
            super().process_request(request,address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, address):
        try:
            request.settimeout(12)
            with self.tls.wrap_socket(request,server_side=True) as channel:
                self.finish_request(channel,address)
        except (OSError,ValueError):
            pass
        finally:
            request.close()
            self.slots.release()


def certificate(folder):
    pem, private = folder/'host.pem', folder/'host.key'
    password = None
    if os.name=='nt':
        from session import protect
        vault=folder/'tls.dat'
        if not vault.exists() and not private.exists():
            vault.write_bytes(protect(token().encode()))
        password=protect(vault.read_bytes(),True)
    if not pem.exists() and not private.exists():
        key = ec.generate_private_key(ec.SECP256R1())
        subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'KADR private sync')])
        now = datetime.now(timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
                .serial_number(x509.random_serial_number()).public_key(key.public_key())
                .not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=3650))
                .sign(key,hashes.SHA256()))
        with private.open('xb') as f:
            os.chmod(private,0o600)
            f.write(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,
                                      serialization.BestAvailableEncryption(password) if password else serialization.NoEncryption()))
        pem.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    cert = x509.load_pem_x509_certificate(pem.read_bytes())
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version = ssl.TLSVersion.TLSv1_2
    tls.load_cert_chain(pem,private,password=password)
    return tls, encode(cert.fingerprint(hashes.SHA256()))


def serve(folder, address='127.0.0.1', port=PORT):
    address = str(ipaddress.IPv4Address(address))
    folder = Path(folder)
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    tls,pin = certificate(folder)
    registry = Registry(folder/'accounts.sqlite')
    http = Service((address,port),Handler)
    http.registry,http.tls,http.pin = registry,tls,pin
    http.slots = threading.BoundedSemaphore(8)
    http.code = f'kadr1://{address}:{http.server_port}/{pin}'
    thread = threading.Thread(target=http.serve_forever,kwargs={'poll_interval':.1},daemon=True)
    thread.start()
    return http


def stop(http):
    http.shutdown()
    http.server_close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Private KADR sync, TLS with certificate pinning')
    parser.add_argument('--bind',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=PORT)
    parser.add_argument('--directory',type=Path,required=True)
    options = parser.parse_args()
    os.umask(0o077)
    host = serve(options.directory,options.bind,options.port)
    try:
        print(host.code)
        while True:
            cmd = input('invite / quit > ').strip()
            if cmd=='quit':
                break
            if cmd=='invite':
                print(host.code+'/'+host.registry.invite())
    except (KeyboardInterrupt,EOFError):
        pass
    finally:
        stop(host)
