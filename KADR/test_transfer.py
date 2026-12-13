from contextlib import closing
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import backup
import catalogs
from session import Profile, Locked


class Transfer(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name)/'data'
        self.data.mkdir()
        self.person = Profile(self.data)
        self.password = 'пример пароля 1'
        self.settings = {'likes':['a'*64], 'name':'私人 профиль', 'lists':[{'ids':['a'*64]}]}

    def sample(self):
        self.person.write(self.settings)
        folder = self.data/'Музыка'
        folder.mkdir()
        self.audio = b'test audio' * 120000
        (folder/'sample.mp3').write_bytes(self.audio)
        (folder/'cover.png').write_bytes(b'demo cover')
        with closing(sqlite3.connect(self.data/'catalog.sqlite')) as db, db:
            db.execute(backup.SCHEMA)
            db.execute('INSERT INTO tracks VALUES (?,?,?,?,?,?,?,?)',
                       ('a'*64, '../../Title', 'A', 'B', 1, 'Музыка/sample.mp3', 'Музыка/cover.png', 'test'))
        return Path(backup.export(self.person, self.password)['file']).read_bytes()

    def test_migration_previous_and_corruption(self):
        old = self.data/'settings.json'
        old.write_text(json.dumps(self.settings), encoding='utf-8-sig')
        self.assertEqual(self.settings, json.loads(self.person.read()))
        self.assertFalse(old.exists())
        self.assertNotIn(self.settings['name'].encode(), self.person.file.read_bytes())
        self.person.write({'name':'changed'})
        self.person.file.write_bytes(b'broken')
        with self.assertRaises(Locked):
            self.person.write({})
        self.assertEqual(self.person.file.read_bytes(), b'broken')
        self.person.recover()
        self.assertEqual(self.settings, json.loads(self.person.read()))

    def test_invalid_legacy_preserved(self):
        old = self.data/'settings.json'
        old.write_bytes(b'{')
        with self.assertRaises(Locked):
            self.person.write({})
        self.assertEqual(old.read_bytes(), b'{')
        self.assertFalse(self.person.file.exists())

    def test_roundtrip(self):
        archive = self.sample()
        self.assertNotIn(self.settings['name'].encode(), archive)
        self.assertNotIn(b'test audio', archive)
        self.person.write({'name':'keep me'})
        result = backup.restore(self.person, io.BytesIO(archive), len(archive), self.password)
        self.assertEqual(result['count'], 1)
        self.assertEqual(json.loads(Profile(result['previous']).read()), {'name':'keep me'})
        self.assertEqual(json.loads(self.person.read()), self.settings)
        with closing(sqlite3.connect(self.data/'catalog.sqlite')) as db:
            key, title, path, cover = db.execute('SELECT id,title,path,cover FROM tracks').fetchone()
        self.assertEqual(key, 'a'*64)
        self.assertEqual(title, '../../Title')
        self.assertTrue((self.data/path).resolve().is_relative_to(self.data/'Музыка'))
        self.assertEqual((self.data/path).read_bytes(), self.audio)
        self.assertEqual((self.data/cover).read_bytes(), b'demo cover')

    def test_reject_damaged_and_guest(self):
        archive = self.sample()
        for data, pwd in [(archive,'wrong password'), (archive[:-2], self.password),
                          (archive+b'extra', self.password), (archive[:600]+bytes([archive[600]^1])+archive[601:], self.password)]:
            with self.assertRaises(ValueError):
                backup.restore(self.person, io.BytesIO(data), len(data), pwd)
            self.assertEqual(json.loads(self.person.read()), self.settings)
            self.assertEqual((self.data/'Музыка/sample.mp3').read_bytes(), self.audio)
        self.assertFalse(list(self.data.parent.glob('*restore-*')))
        with self.assertRaises(ValueError):
            backup.export(Profile(self.data, True), self.password)
        with self.assertRaises(ValueError):
            backup.restore(Profile(self.data, True), io.BytesIO(archive), len(archive), self.password)

    def test_catalog(self):
        album = {'id':11,'title':'Example','artists':[{'name':'Band'}],
                 'coverUri':'avatars.yandex.net/get-music-content/123/abc.a.11/%%',
                 'volumes':[[{'id':22,'title':'One','durationMs':123000}], [{'id':23,'title':'Two'}]]}
        rows = catalogs.search('yandex','11','album',lambda url: {'result':album})
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]['seconds'],123)
        self.assertTrue(rows[0]['cover'].endswith('/300x300'))
        self.assertEqual(rows[1]['url'],'https://music.yandex.ru/album/11/track/23')
        self.assertTrue(all(r['indexOnly'] for r in rows))
        with self.assertRaises(ValueError):
            catalogs.search('yandex','../11','album',lambda url: self.fail())


if __name__ == '__main__':
    unittest.main()
