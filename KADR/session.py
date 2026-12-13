"""Per-user Windows profile and ephemeral guest sessions."""
import ctypes
import json
import os
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

FIELDS = frozenset((
    'monoTheme', 'noise', 'fade', 'vol', 'eq', 'history', 'rack', 'likes',
    'lists', 'saved', 'stars', 'name', 'last', 'loop', 'shuffle', 'albums',
    'prefs', 'recent', 'layoutVersion', 'period', 'byPlays',
))


class Locked(ValueError):
    def __init__(self):
        super().__init__('Профиль повреждён или принадлежит другой учётной записи Windows.')


class Blob(ctypes.Structure):
    _fields_ = [('size', ctypes.c_uint32), ('data', ctypes.c_void_p)]


def protect(data, decrypt=False):
    if os.name != 'nt':
        raise Locked()
    buf = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(buf))
    result = Blob()
    api = ctypes.windll.crypt32
    fn = api.CryptUnprotectData if decrypt else api.CryptProtectData
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise Locked()
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.memset(result.data, 0, result.size)
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(result.data))


def serialize(state):
    if not isinstance(state, dict):
        raise ValueError('Некорректный формат настроек.')
    return json.dumps({k: v for k, v in state.items() if k in FIELDS},
                      ensure_ascii=False, allow_nan=False)


class Profile:
    def __init__(self, path, guest=False):
        self.path = Path(path)
        self.guest = guest
        self._memory = '{}'
        self.file = self.path / 'profile.dat'
        self.legacy = self.path / 'settings.json'

    def read(self):
        if self.guest:
            return self._memory
        try:
            if self.file.exists():
                return serialize(json.loads(protect(self.file.read_bytes(), True)))
            if self.legacy.exists():
                state = json.loads(self.legacy.read_text(encoding='utf-8-sig'))
                value = serialize(state)
                self._save(value)
                self.legacy.unlink()
                return value
            if (self.path/'profile.prev').exists():
                raise Locked()
            return '{}'
        except (ValueError, OSError, RecursionError) as err:
            raise Locked() from err

    def _save(self, value):
        raw = value.encode('utf-8')
        tmp = self.path / 'profile.new'
        with tmp.open('wb') as stream:
            stream.write(protect(raw))
            stream.flush()
            os.fsync(stream.fileno())
        if protect(tmp.read_bytes(), True) != raw:
            raise Locked()
        if self.file.exists():
            previous = self.path / 'previous.new'
            previous.write_bytes(self.file.read_bytes())
            previous.replace(self.path / 'profile.prev')
        tmp.replace(self.file)

    def write(self, state):
        value = serialize(state)
        if self.guest:
            self._memory = value
        else:
            if self.read() != value:
                self._save(value)

    def recover(self):
        if self.guest:
            raise Locked()
        previous = self.path/'profile.prev'
        raw = protect(previous.read_bytes(), True)
        serialize(json.loads(raw))
        if self.file.exists():
            from uuid import uuid4
            self.file.rename(self.path/('profile-' + uuid4().hex + '.old'))
        previous.replace(self.file)


@contextmanager
def open_profile(personal_path, guest=False):
    if not guest:
        yield Profile(personal_path)
        return
    with TemporaryDirectory(prefix='kadr-guest-') as scratch:
        yield Profile(scratch, guest=True)
