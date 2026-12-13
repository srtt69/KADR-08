"""Two independent client stores and a real private TLS server on loopback."""
import copy
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from accounts import Accounts
import kadr_server as server
from kadr_server import Fault, token
from session import Profile
import sync_client as client
from sync_data import merge,project


class NetworkTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.h = server.serve(self.root/'host',port=0)
        self.addCleanup(server.stop,self.h)
        self.a,self.b = self.device('one'),self.device('two')
        self.pw = token()
        self.params = dict(code=self.h.code,name='Some_Listener',password=self.pw,label='two')
        self.initial = dict(name='PRIVATE_LISTENER',stars=['Initial'],likes=['a'*64],
                            recent=['PRIVATE_QUERY'],lists=[dict(id='mix',name='PRIVATE_MIX',ids=['a'*64])])
        self.a.write(self.initial)
        self.b.write({'name':'other'})
        self.invite = self.h.code+'/'+self.h.registry.invite()
        self.reg = dict(self.params,action='register',label='one',importProfile=True,code=self.invite)

    def device(self,name):
        folder=self.root/name/'data'
        folder.mkdir(parents=True)
        with closing(sqlite3.connect(folder/'catalog.sqlite')) as db,db:
            db.execute('CREATE TABLE tracks (id, artist, title, album, num)')
            db.execute('INSERT INTO tracks VALUES (?,?,?,?,?)',('a'*64,'Artist','PRIVATE_TRACK','Album',3))
        return Accounts(Profile(folder),folder.parent/'storage',testing=True)

    def connect(self):
        rec = self.a.handle(self.reg)['recovery']
        self.b.handle(dict(self.params,action='login'))
        return rec

    def sync(self,dev):
        ticket = dev.handle(dict(action='sync'))['ticket']
        dev.handle(dict(action='apply',ticket=ticket,state=json.loads(dev.read())))

    def test_registration_reservation_and_wrong_password(self):
        self.a.handle(self.reg)
        with self.assertRaisesRegex(Fault,'invite'):
            self.b.handle(dict(self.reg,name='another'))
        code=self.h.code+'/'+self.h.registry.invite()
        with self.assertRaisesRegex(Fault,'taken'):
            self.b.handle(dict(self.reg,name='some_LISTENER',code=code))
        with self.assertRaisesRegex(Fault,'auth'):
            self.b.handle(dict(self.params,action='login',password=token()))
        with self.assertRaisesRegex(Fault,'nickname'):
            self.b.handle(dict(self.params,action='login',name='bad.name'))
        with self.assertRaisesRegex(Fault,'password'):
            self.b.handle(dict(self.params,action='login',password='short'))
        self.assertIsNone(self.b.doc)

    def test_pinning_and_tamper(self):
        wrong = self.h.code.rsplit('/',1)[0]+'/'+token()
        with self.assertRaisesRegex(Fault,'pin'):
            client.Remote(wrong).call('salt',dict(name='trial'))
        self.connect()
        with self.h.registry.transaction() as con:
            row = con.execute('SELECT payload FROM members').fetchone()[0]
            con.execute('UPDATE members SET payload=?,rev=rev+1',(row,))
        before=self.b.read()
        with self.assertRaisesRegex(Fault,'integrity'):
            self.sync(self.b)
        self.assertEqual(self.b.read(),before)

    def test_sync_and_isolation(self):
        rec = self.connect()
        self.assertNotIn('PRIVATE_QUERY',self.b.read())
        self.assertIn('PRIVATE_TRACK',self.b.read())
        self.assertTrue(json.loads(self.b.read())['saved']['a'*64]['missing'])
        self.assertNotIn('secret',self.a.status())
        self.assertNotIn('master',self.a.status())
        for data in [(self.root/'host/accounts.sqlite').read_bytes(), self.a.device_file.read_bytes()]:
            for txt in [self.pw,rec,'PRIVATE_LISTENER','PRIVATE_QUERY','PRIVATE_MIX','PRIVATE_TRACK',
                        self.a.doc['secret'],self.a.doc['master']]:
                self.assertNotIn(txt.encode(),data)
        old = copy.deepcopy(self.b.doc)
        for dev,k in [(self.a,'b'),(self.b,'c')]:
            data = json.loads(dev.read())
            data['lists'][0]['ids'].append(k*64)
            data['history']=[dict(at=1234,id=k*64,seconds=34,artist=k)]
            if dev==self.a:
                data['stars']=[]
            dev.write(data)
        self.sync(self.a)
        with self.assertRaisesRegex(Fault,'conflict'):
            client.contact(old,'push',rev=1,payload=server.token(40))
        self.sync(self.b)
        self.sync(self.a)
        self.assertEqual(self.a.doc['base'],self.b.doc['base'])
        base=self.a.doc['base']
        self.assertEqual(len(base['lists'][0]['ids']),3)
        self.assertEqual(len(base['history']),2)
        self.assertFalse(base['stars'])
        restarted=Accounts(self.a.personal,self.a.root,testing=True)
        self.assertEqual(restarted.read(),self.a.read())
        ticket=self.b.handle(dict(action='sync'))['ticket']
        current=json.loads(self.b.read())
        current['stars'].append('during sync')
        self.b.handle(dict(action='apply',ticket=ticket,state=current))
        self.sync(self.b)
        self.sync(self.a)
        self.assertEqual(self.a.doc['base']['stars'],['during sync'])
        self.a.handle(dict(action='logout'))
        self.assertEqual(json.loads(self.a.read()),self.initial)
        self.assertFalse(self.a.device_file.exists())

    def test_revoke_rotate_recover_delete(self):
        first=self.connect()
        old=copy.deepcopy(self.a.doc)
        self.a.handle(dict(action='revoke',device=self.b.doc['device']))
        self.assertTrue(self.b.handle({'action':'sync'})['expired'])
        self.assertIsNone(self.b.doc)
        newpass=token()
        second=self.a.handle(dict(action='password',old=self.pw,password=newpass))['recovery']
        self.assertNotEqual(first,second)
        self.assertNotEqual(old['master'],self.a.doc['master'])
        with self.assertRaisesRegex(Fault,'expired'):
            client.contact(old,'devices')
        with self.assertRaisesRegex(Fault,'auth'):
            self.b.handle(dict(self.params,action='login'))
        with self.assertRaisesRegex(Fault,'auth'):
            self.b.handle(dict(self.params,action='reset',recovery=first))
        self.b.handle(dict(self.params,action='reset',recovery=second))
        self.assertIn('PRIVATE_LISTENER',self.b.read())
        self.assertTrue(self.a.handle({'action':'sync'})['expired'])
        self.assertIsNone(self.a.doc)
        self.b.handle(dict(action='remove',password=self.pw))
        self.assertEqual(json.loads(self.b.read()),{'name':'other'})
        with self.h.registry.transaction() as db:
            for table in ('members','devices'):
                self.assertEqual(db.execute('SELECT count(*) FROM '+table).fetchone()[0],0)

    def test_other_user_and_guest(self):
        self.a.handle(self.reg)
        self.b.handle(dict(self.reg,code=self.h.code+'/'+self.h.registry.invite(),
                           name='someone_else',importProfile=False))
        with self.assertRaisesRegex(Fault,'device'):
            self.b.handle(dict(action='revoke',device=self.a.doc['device']))
        self.assertNotIn('PRIVATE',self.b.read())
        self.sync(self.a)
        guest = Accounts(Profile(self.a.path,guest=True),self.root,testing=True)
        with self.assertRaisesRegex(Fault,'guest'):
            guest.handle(dict(action='status'))
        with self.assertRaisesRegex(Fault,'guest'):
            guest.handle(self.reg)

    def test_reauthentication_restores_only_same_account_edits(self):
        self.connect()
        self.b.write({'stars':['not synced yet']})
        self.a.handle(dict(action='revoke',device=self.b.doc['device']))
        self.assertTrue(self.b.handle({'action':'sync'})['expired'])
        self.assertFalse(self.b.device_file.exists())
        self.assertNotIn('not synced yet', self.b.read())
        self.b.handle(dict(self.params,action='login'))
        self.assertIn('not synced yet',self.b.read())
        self.sync(self.b)
        self.sync(self.a)
        self.assertIn('not synced yet',self.a.read())

    def test_expired_limits_and_offline(self):
        self.connect()
        self.a.write(dict(name='OFFLINE'))
        with patch.object(client.Remote,'call',side_effect=Fault('network')):
            with self.assertRaisesRegex(Fault,'network'):
                self.sync(self.a)
        self.assertIn('OFFLINE',self.a.read())
        self.sync(self.a)
        with self.h.registry.transaction() as db:
            db.execute('UPDATE devices SET seen=1')
        self.assertTrue(self.b.handle({'action':'sync'})['expired'])
        self.assertIsNone(self.b.doc)
        limits=server.Limits()
        limits.charge('address',1,60)
        with self.assertRaisesRegex(Fault,'rate'):
            limits.charge('address',1,60)


if __name__=='__main__':
    unittest.main()
