"""Offline regression tests. No real library or network required."""
import json
from pathlib import Path
import tempfile
import unittest

from session import open_profile


class ProfileTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.library = Path(tmp.name) / 'data'
        self.library.mkdir()
        self.settings = self.library / 'settings.json'

    def test_guest_never_reads_or_overwrites_owner(self):
        self.settings.write_bytes(b'owner data, not valid JSON')
        with open_profile(self.library, guest=True) as session:
            self.assertEqual(json.loads(session.read()), {})
            self.assertNotEqual(session.path, self.library)
            session.write({'likes': ['demo'], 'recent': ['sample']})
            self.assertEqual(json.loads(session.read())['likes'], ['demo'])
            self.assertFalse((session.path/'settings.json').exists())
            (session.path/'sample.mp3').write_bytes(b'guest')
        self.assertFalse(session.path.exists())
        self.assertEqual(self.settings.read_bytes(), b'owner data, not valid JSON')
        with open_profile(self.library, guest=True) as second:
            self.assertEqual(json.loads(second.read()), {})

    def test_guest_cleanup_on_exception(self):
        self.library.rmdir()
        with self.assertRaises(RuntimeError):
            with open_profile(self.library, guest=True) as session:
                (session.path/'sample').write_text('temporary')
                raise RuntimeError('interrupted')
        self.assertFalse(session.path.exists())
        self.assertFalse(self.library.exists())

    def test_personal_profile_roundtrip_and_allowlist(self):
        profile = {'name':'Слушатель', 'prefs':{'lang':'ru'}, 'history':[{'seconds':7}],
                   'likes':['1'], 'albums':[], 'lists':[], 'saved':{}}
        with open_profile(self.library) as session:
            session.write({**profile, 'unknown':'discard'})
            self.assertFalse((self.library/'settings.new').exists())
        with open_profile(self.library) as session:
            self.assertEqual(json.loads(session.read()), profile)
            with self.assertRaises(ValueError):
                session.write([])
            self.assertEqual(json.loads(session.read()), profile)


if __name__ == '__main__':
    unittest.main()
