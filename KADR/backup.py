"""Versioned, streaming library transfer. No plaintext temporary ZIP or executable SQL."""
from contextlib import closing
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import struct
import tempfile

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from session import Profile

MAGIC = b'KADR08\x00\x01'
CHUNK = 1024**2
MAX_STATE = 16 * CHUNK
AUDIO = {'.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.webm', '.aac'}
SCHEMA = 'CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, title,artist,album,num INTEGER,path,cover,source)'
ERROR = 'Неверный пароль или повреждённая копия. Фонотека не изменена.'


def cipher(password, salt):
    if not isinstance(password, str) or not 10 <= len(password) <= 256:
        raise ValueError('Пароль должен содержать от 10 до 256 символов.')
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**16, r=8, p=2, dklen=32, maxmem=128*CHUNK)
    return AESGCM(key)


def stamp():
    return datetime.now().strftime('%Y%m%d-%H%M%S-') + secrets.token_hex(3)


def export(profile, password):
    if profile.guest:
        raise ValueError('Только для личного профиля.')
    state = profile.read().encode()
    salt = os.urandom(16)
    aes = cipher(password, salt)
    folder = profile.path.parent / 'backups'
    folder.mkdir(exist_ok=True)
    name = folder / ('KADR-08-' + stamp() + '.kadr')
    tmp = name.with_suffix('.part')
    with closing(sqlite3.connect(profile.path/'catalog.sqlite')) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute('SELECT * FROM tracks ORDER BY rowid').fetchall()
    try:
        with tmp.open('xb') as out:
            out.write(MAGIC + salt)
            seq = 0

            def put(block):
                nonlocal seq
                seq += 1
                packet = aes.encrypt(seq.to_bytes(12, 'big'), block, MAGIC)
                out.write(struct.pack('>I', len(packet)))
                out.write(packet)

            if len(state) > MAX_STATE:
                raise ValueError('Слишком большой профиль.')
            put(state)
            put(str(len(rows)).encode())
            for row in rows:
                meta = {k: row[k] for k in ('id', 'artist', 'title', 'album', 'num', 'source')}
                media = []
                for key, allowed in [('path', AUDIO), ('cover', {'.jpg', '.png'})]:
                    if not row[key] and key == 'cover':
                        continue
                    path = (profile.path / row[key]).resolve()
                    if (not path.is_relative_to(profile.path.resolve()/'Музыка')
                            or path.suffix.lower() not in allowed or not path.is_file()):
                        raise ValueError('В фонотеке отсутствует файл. Проверь трек «' + row['title'] + '».')
                    meta[key] = [path.suffix.lower(), path.stat().st_size]
                    media.append(path)
                put(json.dumps(meta, ensure_ascii=False).encode())
                for path in media:
                    with path.open('rb') as src:
                        while block := src.read(CHUNK):
                            put(block)
            put(b'END')
            out.flush()
            os.fsync(out.fileno())
        tmp.rename(name)
    finally:
        tmp.unlink(missing_ok=True)
    return dict(count=len(rows), file=str(name), bytes=name.stat().st_size)


def unpack(src, size, password, stage):
    def take(n):
        nonlocal size
        if n > size:
            raise ValueError(ERROR)
        data = src.read(n)
        if len(data) != n:
            raise ValueError(ERROR)
        size -= n
        return data

    if take(len(MAGIC)) != MAGIC:
        raise ValueError(ERROR)
    aes = cipher(password, take(16))
    seq = 0

    def get(limit):
        nonlocal seq
        seq += 1
        length, = struct.unpack('>I', take(4))
        if not 16 <= length <= limit + 16:
            raise ValueError(ERROR)
        return aes.decrypt(seq.to_bytes(12, 'big'), take(length), MAGIC)

    state = json.loads(get(MAX_STATE))
    if not isinstance(state, dict):
        raise ValueError(ERROR)
    count = int(get(8))
    if not 0 <= count <= 1000000:
        raise ValueError(ERROR)
    with closing(sqlite3.connect(stage/'catalog.sqlite')) as db, db:
        db.execute(SCHEMA)
        for _ in range(count):
            row = json.loads(get(65536))
            key = row['id']
            if (not re.fullmatch('[a-f0-9]{64}', key) or type(row['num']) is not int
                    or any(not isinstance(row[k], str) for k in ('title','artist','album','source'))):
                raise ValueError(ERROR)
            folder = stage / 'Музыка' / key[:2]
            folder.mkdir(parents=True, exist_ok=True)
            # All names are derived from validated identifiers, never from archive paths.
            for field, formats, cap in [('path', AUDIO, 300*CHUNK), ('cover', {'.png','.jpg'}, 10*CHUNK)]:
                if field == 'cover' and field not in row:
                    row[field] = ''
                    continue
                ext, left = row[field]
                if ext not in formats or type(left) is not int or not 0 < left <= cap:
                    raise ValueError(ERROR)
                file = folder / (key + ' ' + key[:8] + ext)
                with file.open('xb') as out:
                    while left:
                        block = get(min(CHUNK, left))
                        if not block:
                            raise ValueError(ERROR)
                        out.write(block)
                        left -= len(block)
                row[field] = str(file.relative_to(stage))
            db.execute('INSERT INTO tracks VALUES (:id,:title,:artist,:album,:num,:path,:cover,:source)', row)
        if get(3) != b'END' or size:
            raise ValueError(ERROR)
    Profile(stage).write(state)
    return count


def restore(profile, src, size, password):
    if profile.guest:
        raise ValueError('Только для личного профиля.')
    data = profile.path.resolve()
    if data.name != 'data' or profile.path.is_symlink() or profile.path.is_junction():
        raise ValueError('Для восстановления нужна обычная папка data.')
    old = data.with_name('before-restore-' + stamp())
    with tempfile.TemporaryDirectory(dir=data.parent, prefix='restore-') as scratch:
        stage = Path(scratch) / 'data'
        stage.mkdir()
        try:
            count = unpack(src, size, password, stage)
        except (InvalidTag, KeyError, TypeError, ValueError, OverflowError, RecursionError, sqlite3.IntegrityError) as err:
            raise ValueError(ERROR) from err
        data.rename(old)
        try:
            stage.rename(data)
        except OSError:
            old.rename(data)
            raise
    return dict(count=count, previous=str(old))
