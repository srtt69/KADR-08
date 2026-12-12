"""On-disk personal state, or an isolated guest library for one process."""
import json
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

FIELDS = frozenset((
    'monoTheme', 'noise', 'fade', 'vol', 'eq', 'history', 'rack', 'likes',
    'lists', 'saved', 'stars', 'name', 'last', 'loop', 'shuffle', 'albums',
    'prefs', 'recent', 'layoutVersion', 'period', 'byPlays',
))


class Profile:
    def __init__(self, path, guest=False):
        self.path = Path(path)
        self.guest = guest
        self._memory = '{}'

    def read(self):
        if self.guest:
            return self._memory
        path = self.path / 'settings.json'
        return path.read_text(encoding='utf-8-sig') if path.exists() else '{}'

    def write(self, state):
        if not isinstance(state, dict):
            raise ValueError('Некорректный формат настроек.')
        value = json.dumps({k: v for k, v in state.items() if k in FIELDS},
                           ensure_ascii=False, allow_nan=False)
        if self.guest:
            self._memory = value
        else:
            tmp = self.path / 'settings.new'
            tmp.write_text(value, encoding='utf-8')
            tmp.replace(self.path / 'settings.json')


@contextmanager
def open_profile(personal_path, guest=False):
    if not guest:
        yield Profile(personal_path)
        return
    # Never use the personal directory as a fallback, even if temp creation fails.
    with TemporaryDirectory(prefix='kadr-guest-') as scratch:
        yield Profile(scratch, guest=True)
