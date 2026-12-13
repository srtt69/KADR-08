"""Allowlisted profile projection and three-way merge. No paths or media URLs."""
import hashlib
import math
import re
from kadr_server import check

FIELDS = ('name','likes','stars','history','lists','albums','saved')
PROVIDERS = {'youtube':'YouTube','ytmusic':'YouTube Music','archive':'Internet Archive','openverse':'Openverse'}


def text(value, limit=1024):
    check(isinstance(value,str) and len(value)<=limit,'format')
    return value


def track(value):
    check(re.fullmatch(r'(?:[a-f0-9]{64}|(?:youtube|ytmusic|archive|openverse):[a-zA-Z0-9_~.-]{1,180})',
                       text(value,220)), 'format')
    return value


def unique(values):
    return list(dict.fromkeys(values))


def strings(items, validator):
    check(isinstance(items,list) and len(items)<=50000,'format')
    return unique(validator(x) for x in items)


def project(state, local=None):
    """Retain metadata only for referenced tracks. Treat decrypted input as untrusted."""
    check(isinstance(state,dict),'format')
    result = dict(name=text(state.get('name',''),180),likes=strings(state.get('likes',[]),track),
                  stars=strings(state.get('stars',[]),text),history=[],lists=[],albums=[],saved={})
    linked = set(result['likes'])
    for field in ('lists','albums'):
        seen = set()
        for item in state.get(field,[]):
            key = text(item['id'],256)
            check(key not in seen and key,'format')
            seen.add(key)
            ids = strings(item['ids'],track)
            linked.update(ids)
            result[field].append(dict(id=key,name=text(item['name']),ids=ids))
    for h in state.get('history',[])[:3000]:
        key = track(h['id'])
        event = h.get('event') or hashlib.sha256(f"{key}:{h['at']}".encode()).hexdigest()
        check(re.fullmatch('[a-f0-9-]{32,64}',text(event,64)),'format')
        check(type(h['at']) is int and 0<=h['at']<=10**14 and type(h['seconds']) in (int,float)
              and 0<=h['seconds']<=1e9,'format')
        result['history'].append(dict(id=key,event=event,at=h['at'],seconds=h['seconds'],
                                      **{f:text(h.get(f,'') or '') for f in ('artist','title','album')}))
        linked.add(key)
    saved = state.get('saved',{})
    check(isinstance(saved,dict),'format')
    for key in sorted(linked):
        item = (local or {}).get(key) or saved.get(key)
        if not item:
            continue
        row = dict(id=key)
        for f in ('artist','title','album','albumArtist'):
            row[f] = text(item.get(f) or '')
        for f in ('seconds','num'):
            value = item.get(f) or 0
            check(type(value) in (float,int) and math.isfinite(value) and 0<=value<=1e9,'format')
            row[f] = value
        if ':' in key:
            provider, ident = key.split(':',1)
            row.update(provider=provider,key=ident,source=PROVIDERS[provider])
        else:
            row.update(missing=True,source='KADR')
        result['saved'][key]=row
    return result


def sequence(base, ours, theirs):
    # Deletion wins over an unchanged copy. A unilateral reorder is retained.
    if ours==base:
        return theirs[:]
    if theirs==base:
        return ours[:]
    drop = set(base)-(set(ours)&set(theirs))
    old, our_set = set(base), set(ours)
    order = ours
    extra = theirs
    if [x for x in ours if x in old] == [x for x in base if x in our_set]:
        order,extra = theirs,ours
    return [x for x in unique(order+extra) if x not in drop]


def merge(base, ours, theirs):
    if base==ours or ours==theirs:
        return theirs
    if base==theirs:
        return ours
    out = {'name':theirs['name'] if ours['name']==base['name'] else ours['name']}
    for field in ('likes','stars'):
        out[field] = sequence(base[field],ours[field],theirs[field])
    for field in ('lists','albums'):
        old, left, right = [{i['id']:i for i in snap[field]} for snap in (base,ours,theirs)]
        out[field] = []
        for key in sequence(list(old),list(left),list(right)):
            if key not in left or key not in right:
                out[field].append(left.get(key) or right[key])
                continue
            before = old.get(key,{'ids':[],'name':''})
            a,b = left[key],right[key]
            name = b['name'] if a['name']==before['name'] else a['name']
            out[field].append(dict(id=key,name=name,ids=sequence(before['ids'],a['ids'],b['ids'])))
    events = {}
    for h in theirs['history']+ours['history']:
        if h['seconds']>=events.get(h['event'],{}).get('seconds',-1):
            events[h['event']]=h
    out['history'] = sorted(events.values(),key=lambda h:(h['at'],h['event']),reverse=True)[:3000]
    out['saved'] = {**theirs['saved'],**{k:v for k,v in ours['saved'].items()
                     if k not in theirs['saved'] or v!=base['saved'].get(k)}}
    return project(out)
