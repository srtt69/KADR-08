"""Pinned TLS client. Credentials, keys and profile are separated from the HTTP UI."""
import hashlib
import hmac
import http.client
import ipaddress
import json
import os
import re
import ssl
import time

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from kadr_server import Fault, LIMIT, check, decode, encode, nick, token, valid_label
from sync_data import project, merge


def binary(data):
    return json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()


def derive(password,salt):
    check(isinstance(password,str) and 15<=len(password)<=256 and len(password.strip())>=12,'password')
    return Argon2id(salt=decode(salt,16),length=32,iterations=3,lanes=4,
                    memory_cost=65536).derive(password.encode('utf-8'))


def expand(root,label):
    return HKDF(algorithm=hashes.SHA256(),length=32,salt=None,
                info=b'kadr-profile-v1/'+label).derive(root)


def seal(key,data,context):
    nonce = os.urandom(12)
    return encode(nonce+AESGCM(key).encrypt(nonce,data,context.encode()))


def unseal(key,packet,context):
    raw = decode(packet)
    check(len(raw)>=28,'integrity')
    try:
        return AESGCM(key).decrypt(raw[:12],raw[12:],context.encode())
    except InvalidTag:
        raise Fault('integrity') from None


def credentials(name,uid,password):
    master = os.urandom(32)
    salt = token(16)
    root = derive(password,salt)
    rescue = os.urandom(32)
    data = dict(salt=salt, auth=encode(expand(root,b'login')),
                rescue=encode(expand(rescue,b'recover')),
                wrap=seal(expand(root,b'wrap'),master,f'pw/{uid}/{name}'),
                spare=seal(expand(rescue,b'spare'),master,f'key/{uid}/{name}'))
    return data,master,'K08-'+encode(rescue)


def encrypted(master,uid,rev,value):
    raw = binary(value)
    check(len(raw)<11*1024**2,'size')
    return seal(master,raw,f'v1/{uid}/{rev}')


def decrypted(master,uid,rev,packet):
    check(type(rev) is int and rev>=1,'integrity')
    return project(json.loads(unseal(master,packet,f'v1/{uid}/{rev}')))


class Remote:
    def __init__(self,code):
        check(isinstance(code,str),'code')
        m = re.fullmatch(r'kadr1://([0-9.]{7,15}):([0-9]{1,5})/([A-Za-z0-9_-]{43})(?:/([A-Za-z0-9_-]{32}))?',code.strip())
        check(m,'code')
        ip = ipaddress.IPv4Address(m[1])
        self.host,self.port,self.pin,self.invite = str(ip),int(m[2]),m[3],m[4]
        check(not (ip.is_multicast or ip.is_unspecified or ip.is_link_local or ip.is_reserved)
              and 1<=self.port<=65535,'code')
        self.code = f'kadr1://{self.host}:{self.port}/{self.pin}'

    def call(self,op,obj,bearer=None):
        data = binary(obj)
        check(len(data)<=LIMIT,'size')
        # The out-of-band SHA-256 certificate pin is the trust anchor for a
        # private host. Connect explicitly and verify BEFORE sending any HTTP.
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        conn = http.client.HTTPSConnection(self.host,self.port,timeout=10,context=ctx)
        try:
            conn.connect()
            actual = encode(hashlib.sha256(conn.sock.getpeercert(binary_form=True)).digest())
            check(hmac.compare_digest(self.pin,actual),'pin')
            headers = {'Content-Type':'application/json','Connection':'close'}
            if bearer:
                decode(bearer,32)
                headers['Authorization']='Bearer '+bearer
            conn.request('POST','/v1/'+op,data,headers)
            res = conn.getresponse()
            check(res.status in (200,400,429) and res.getheader('Content-Type')=='application/json','network')
            buf = res.read(LIMIT+1)
            check(len(buf)<=LIMIT,'size')
            result = json.loads(buf)
            check(isinstance(result,dict),'format')
            if res.status!=200:
                error = result.get('error')
                raise Fault(error if error in ('auth','expired','device','rate','conflict','taken','full','invite','size') else 'invalid')
            return result
        except (OSError,http.client.HTTPException):
            raise Fault('network') from None
        finally:
            conn.close()


def proof(remote,name,password,recover=False):
    if recover:
        check(isinstance(password,str) and password.strip().startswith('K08-'),'auth')
        root = decode(password.strip()[4:],32)
    else:
        salt = remote.call('salt',dict(name=name))['salt']
        root = derive(password,salt)
    return root, dict(name=name,method='rescue' if recover else 'auth',
                      proof=encode(expand(root,b'recover' if recover else b'login')))


def session(remote,name,label,result,master,base,rev,state):
    for field,n in (('secret',32),('device',16),('uid',16)):
        decode(result[field],n)
    return dict(code=remote.code,name=name,label=label,uid=result['uid'],device=result['device'],
                secret=result['secret'],master=encode(master),base=base,rev=rev,
                last=int(time.time()),expires=result['expires'],state={**state,**base})


def sign_in(req,initial,local):
    op = req['action']
    name,label = nick(req['name']),valid_label(req['label'])
    remote = Remote(req['code'])
    password = req['password']
    if op=='register':
        check(remote.invite,'invite')
        uid = token(16)
        fields,master,recovery = credentials(name,uid,password)
        base = project(initial,local)
        packet = encrypted(master,uid,1,base)
        result = remote.call('register',dict(**fields,name=name,label=label,uid=uid,invite=remote.invite,payload=packet))
        check(result['uid']==uid,'integrity')
        return session(remote,name,label,result,master,base,1,initial),recovery
    recover = op=='reset'
    root,params = proof(remote,name,req['recovery'] if recover else password,recover)
    result = remote.call('unlock' if recover else 'login',dict(**params,label=label))
    uid,rev = result['uid'],result['rev']
    key = expand(root,b'spare' if recover else b'wrap')
    master = unseal(key,result['wrap'],('key/' if recover else 'pw/')+uid+'/'+name)
    check(len(master)==32,'integrity')
    base = decrypted(master,uid,rev,result['payload'])
    if recover:
        return rotate(remote,name,label,uid,params,password,rev,base,initial)
    return session(remote,name,label,result,master,base,rev,initial),None


def rotate(remote,name,label,uid,params,password,rev,base,state):
    keys,master,recovery = credentials(name,uid,password)
    packet = encrypted(master,uid,rev+1,base)
    result = remote.call('rotate',dict(**params,**keys,uid=uid,label=label,rev=rev,payload=packet))
    check(result['uid']==uid,'integrity')
    return session(remote,name,label,result,master,base,rev+1,state),recovery


def change_password(doc,old,new,local):
    remote = Remote(doc['code'])
    name,uid = doc['name'],doc['uid']
    _,params = proof(remote,name,old)
    data = remote.call('unlock',params)
    check(data['uid']==uid and data['rev']>=doc['rev'],'integrity')
    remote_state = decrypted(decode(doc['master'],32),uid,data['rev'],data['payload'])
    combined = merge(doc['base'],project(doc['state'],local),remote_state)
    return rotate(remote,name,doc['label'],uid,params,new,data['rev'],combined,doc['state'])


def remove(doc,password):
    remote = Remote(doc['code'])
    _,params = proof(remote,doc['name'],password)
    return remote.call('remove',dict(**params,uid=doc['uid']))


def contact(doc,op,**args):
    return Remote(doc['code']).call(op,args,doc['secret'])


def exchange(doc,local):
    master = decode(doc['master'],32)
    ours = project(doc['state'],local)
    for _ in range(3):
        data = contact(doc,'pull',rev=doc['rev'])
        rev = data['rev']
        check(type(rev) is int and rev>=doc['rev'],'integrity')
        if rev==doc['rev']:
            remote = doc['base']
        else:
            remote = decrypted(master,doc['uid'],rev,data['payload'])
        combined = merge(doc['base'],ours,remote)
        if combined!=remote:
            try:
                reply = contact(doc,'push',rev=rev,payload=encrypted(master,doc['uid'],rev+1,combined))
                check(reply['rev']==rev+1,'integrity')
                rev += 1
            except Fault as e:
                if str(e)=='conflict':
                    continue
                raise
        return ours,combined,rev
    raise Fault('conflict')
