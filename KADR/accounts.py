"""Per-device DPAPI vault, profile switching and optional in-process private host."""
import ipaddress
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
from contextlib import closing
import threading
import time

import kadr_server as server
from kadr_server import Fault, check
from session import Locked, protect, serialize
import sync_client as client
from sync_data import merge, project


def store(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    raw = client.binary(data)
    tmp = path.with_suffix('.'+secrets.token_hex(8)+'.new')
    try:
        with tmp.open('xb') as f:
            f.write(protect(raw))
            f.flush()
            os.fsync(f.fileno())
        check(protect(tmp.read_bytes(),True)==raw,'storage')
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def read(path):
    return json.loads(protect(path.read_bytes(),True))


def addresses():
    allowed = [ipaddress.ip_network(net) for net in
               ['10.0.0.0/8','192.168.0.0/16','172.16.0.0/12','100.64.0.0/10']]
    try:
        ips = {row[4][0] for row in socket.getaddrinfo(socket.gethostname(),None,socket.AF_INET)}
    except OSError:
        ips = set()
    return sorted(ip for ip in ips if any(ipaddress.ip_address(ip) in net for net in allowed))+['127.0.0.1']


class Accounts:
    def __init__(self,profile,root,testing=False):
        self.personal = profile
        self.path,self.guest = profile.path,profile.guest
        self.root = root
        self.testing = testing
        self.doc = self.pending = self.host = None
        self.actions = threading.Lock()
        self.lock = threading.RLock()
        self.host_file = root/'host.dat'
        self.identity = self.path/'.kadr-library'
        self.device_file = None
        self.warning = ''
        self.auto = False
        if self.guest:
            return
        if self.identity.is_file():
            try:
                key = self.identity.read_text(encoding='ascii')
                server.decode(key,24)
                self.device_file = self.root/'sessions'/(key+'.dat')
                if self.device_file.exists():
                    doc = read(self.device_file)
                    if doc['expires']>time.time():
                        self.doc = doc
                    else:
                        self.suspend(doc)
            except (OSError,ValueError,TypeError,KeyError):
                self.warning = 'storage'
        if self.host_file.exists():
            try:
                bind = read(self.host_file)['bind']
                self.auto = True
                self.start_host(bind)
            except (OSError,ValueError,KeyError,sqlite3.Error):
                self.warning = 'host'

    def commit(self,doc):
        if not self.device_file or not self.identity.exists():
            key = server.token(24)
            self.identity.write_text(key,encoding='ascii')
            self.device_file = self.root/'sessions'/(key+'.dat')
        store(self.device_file,doc)
        self.doc = doc

    def pending_path(self,doc):
        remote = client.Remote(doc['code'])
        return self.device_file.parent/(server.digest(self.device_file.stem+remote.pin+doc['uid'])+'.pending')

    def suspend(self,doc):
        # A revoked session must not remain usable locally. Pending edits
        # can only be offered back to the same account on the same host.
        dirty = project(doc['state'],self.catalog())
        if dirty!=doc['base']:
            store(self.pending_path(doc),dict(base=doc['base'],edits=dirty))
        self.forget()
        self.warning = 'expired'

    def forget(self):
        if self.device_file:
            self.device_file.unlink(missing_ok=True)
        self.doc = self.pending = None
        self.warning = ''

    def read(self):
        with self.lock:
            return serialize(self.doc['state']) if self.doc else self.personal.read()

    def write(self,state):
        with self.lock:
            if self.doc:
                value = json.loads(serialize(state))
                if self.doc['state']!=value:
                    self.commit({**self.doc,'state':value})
            else:
                self.personal.write(state)

    def recover(self):
        check(not self.doc)
        return self.personal.recover()

    def catalog(self):
        with closing(sqlite3.connect(self.path/'catalog.sqlite')) as db:
            db.row_factory = sqlite3.Row
            return {r['id']:dict(r) for r in db.execute('SELECT id,artist,title,album,num FROM tracks')}

    def start_host(self,bind):
        check(not self.host and bind in (['127.0.0.1'] if self.testing else addresses()),'host')
        self.host = server.serve(self.root/'host',bind,0 if self.testing else server.PORT)

    def close(self):
        if self.host:
            server.stop(self.host)
            self.host = None

    def status(self):
        result = dict(connected=bool(self.doc),warning=self.warning,host=self.host.code if self.host else '',
                      addresses=['127.0.0.1'] if self.testing else addresses(),auto=self.auto)
        if self.doc:
            result.update({k:self.doc[k] for k in ('name','label','device','last','code','expires','rev')})
        return result

    def handle(self,req):
        check(not self.guest,'guest')
        check(self.actions.acquire(False),'busy')
        try:
            return self.action(req)
        finally:
            self.actions.release()

    def action(self,req):
        op = req['action']
        if op=='status':
            return self.status()
        if op=='host':
            self.start_host(req['bind'])
            self.auto = req.get('auto') is True
            if self.auto:
                store(self.host_file,dict(bind=req['bind']))
            else:
                self.host_file.unlink(missing_ok=True)
            return self.status()
        if op=='stop':
            self.host_file.unlink(missing_ok=True)
            self.auto = False
            self.close()
            return self.status()
        if op=='invite':
            check(self.host,'host')
            return {'invite':self.host.code+'/'+self.host.registry.invite()}
        if op in ('login','register','reset'):
            check(not self.doc,'connected')
            current = json.loads(self.personal.read())
            state = current if op=='register' and req.get('importProfile') is True else {
                k:current[k] for k in ('prefs','monoTheme','noise','vol','fade') if k in current}
            doc,key = client.sign_in(req,state,self.catalog())
            with self.lock:
                waiting = self.pending_path(doc) if self.device_file else None
                if waiting and waiting.exists():
                    pending = read(waiting)
                    doc['state'].update(merge(pending['base'],pending['edits'],doc['base']))
                self.commit(doc)
                if waiting:
                    waiting.unlink(missing_ok=True)
                self.warning = ''
            return dict(reload=True,recovery=key)
        doc = self.doc
        check(doc,'expired')
        if op=='logout':
            offline = False
            try:
                client.contact(doc,'logout')
            except Fault as e:
                offline = str(e)!='expired'
            with self.lock:
                self.forget()
            return dict(reload=True,offline=offline)
        if op=='remove':
            client.remove(doc,req['password'])
            with self.lock:
                self.forget()
            return dict(reload=True)
        if op=='password':
            updated,key = client.change_password(doc,req['old'],req['password'],self.catalog())
            with self.lock:
                self.commit(updated)
                self.pending = None
            return dict(reload=True,recovery=key)
        if op=='address':
            remote = client.Remote(req['code'])
            check(remote.pin==client.Remote(doc['code']).pin,'pin')
            remote.call('devices',{},doc['secret'])
            with self.lock:
                self.commit({**self.doc,'code':remote.code})
            return self.status()
        if op=='devices':
            return client.contact(doc,'devices')
        if op=='revoke':
            return client.contact(doc,'revoke',device=req['device'])
        if op=='sync':
            # Do not lock profile writes during network I/O. Rebase any new
            # listening events or edits made while this snapshot was in flight.
            try:
                check(doc['expires']>time.time(),'expired')
                ours,remote,rev = client.exchange(doc,self.catalog())
            except Fault as e:
                if str(e)!='expired':
                    raise
                with self.lock:
                    self.suspend(self.doc)
                return dict(reload=True,expired=True)
            ticket = server.token(16)
            self.pending = (ticket,ours,remote,rev)
            return dict(ticket=ticket)
        if op=='apply':
            check(self.pending and self.pending[0]==req['ticket'],'conflict')
            _,ours,remote,rev = self.pending
            with self.lock:
                state = json.loads(serialize(req['state']))
                current = project(state,self.catalog())
                updated = merge(ours,current,remote)
                state.update(updated)
                check(len(client.binary(state))<=16*1024**2,'size')
                now = int(time.time())
                self.commit({**self.doc,'last':now,'rev':rev,'base':remote,'state':state})
                self.pending = None
            return dict(fields=updated,last=now,rev=rev)
        raise Fault('invalid')
