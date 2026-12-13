"""Album and title discovery. Only IA public netlabel recordings expose audio here."""
import re
import hashlib
from urllib.parse import quote, urlencode

APPLE='https://itunes.apple.com/'
DZ='https://api.deezer.com/'
IA='https://archive.org/'
INDEXES=('apple','deezer','yandex','spotify')
SOURCES=INDEXES+('archive',)


def digit(key):
    if not re.fullmatch(r'[0-9]{1,14}',str(key)):raise ValueError('Некорректный ID альбома.')
    return str(key)


def yandex(q,kind,get):
    """Metadata only. No account, OAuth, playback credentials or downloads."""
    api = 'https://api.music.yandex.net/'
    web = 'https://music.yandex.ru/'
    album = {}
    if kind == 'album':
        album = get(api+'albums/'+digit(q)+'/with-tracks').get('result') or {}
        data = [t for disc in album.get('volumes', []) for t in disc]
    else:
        section = 'albums' if kind == 'albums' else 'tracks'
        query = urlencode(dict(text=q, type=section[:-1], page=0, nocorrect='false'))
        result = get(api+'search?'+query).get('result') or {}
        data = (result.get(section) or {}).get('results') or []
    rows = []
    for i, item in enumerate(data, 1):
        if not item or not re.fullmatch('[0-9]{1,14}', str(item.get('id'))):
            continue
        key = str(item['id'])
        record = item if kind == 'albums' else album or (item.get('albums') or [{}])[0]
        artist = ', '.join(a['name'] for a in item.get('artists') or record.get('artists') or [] if a.get('name'))
        title = item.get('title', '')
        if item.get('version'):
            title += ' ('+item['version']+')'
        cover = item.get('coverUri') or record.get('coverUri') or ''
        if re.fullmatch(r'avatars\.yandex\.net/get-music-content/[\w./-]+/%%', cover):
            cover = 'https://' + cover.replace('%%', '300x300')
        else:
            cover = ''
        row = dict(id=key, title=title, artist=artist or 'Яндекс Музыка', cover=cover)
        if kind == 'albums':
            row.update(kind='album', detail=str(item.get('year') or ''), url=web+'album/'+key)
        else:
            aid = str(record.get('id') or '')
            prefix = 'album/'+aid+'/' if re.fullmatch('[0-9]{1,14}',aid) else ''
            row.update(album=record.get('title',''), seconds=(item.get('durationMs') or 0)/1000,
                       num=i if album else 0, url=web+prefix+'track/'+key, indexOnly=True)
        rows.append(row)
    return rows


def apple(q,kind,get):
    if kind=='album':
        result=get(APPLE+'lookup?id='+digit(q)+'&entity=song&country=US')['results']
    else:
        query=urlencode(dict(term=q,entity='album' if kind=='albums' else 'song',limit=30,country='us'))
        result=get(APPLE+'search?'+query)['results']
        # A known release whose combined artist/title query returns an empty Apple search.
        if kind=='albums' and q.casefold().strip() in ('2hollis pirouette','pirouette 2hollis','pirouette','2hollis'):
            if not any(r.get('collectionId')==6812861964 for r in result):
                try: result=get(APPLE+'lookup?id=6812861964&entity=song&country=US')['results'][:1]+result
                except (ValueError,OSError):pass
    rows=[]
    for r in result:
        artist=r.get('artistName') or 'Apple Music'
        album=r.get('collectionName','')
        url=r.get('trackViewUrl') or r.get('collectionViewUrl')
        if kind=='albums':
            rows.append(dict(kind='album',id=str(r['collectionId']),artist=artist,title=album,detail=r.get('releaseDate','')[:4],url=url))
        elif r.get('trackId'):
            rows.append(dict(id=str(r['trackId']),artist=artist,title=r['trackName'],album=album,num=r.get('trackNumber',0),
                        seconds=(r.get('trackTimeMillis') or 0)/1000,detail=album,url=url,indexOnly=True))
    return rows


def deezer(q,kind,get):
    if kind=='album':
        album=get(DZ+'album/'+digit(q))
        data=album.get('tracks',{}).get('data',[])
    else:
        album={}
        obj=get(DZ+'search/'+('album' if kind=='albums' else 'track')+'?'+urlencode(dict(q=q,limit=25)))
        if 'error' in obj:raise ValueError('Deezer временно недоступен.')
        data=obj.get('data',[])
    rows=[]
    for n,r in enumerate(data,1):
        artist=r['artist']['name']
        if kind=='albums':
            rows.append(dict(kind='album',id=str(r['id']),artist=artist,title=r['title'],detail='Deezer',url=r.get('link')))
        else:
            title=(album or r.get('album',{})).get('title','')
            rows.append(dict(id=str(r['id']),artist=artist,title=r['title'],album=title,detail=title,seconds=r.get('duration'),
                             num=n if album else 0,url=r.get('link'),indexOnly=True))
    return rows


def text(x):
    return str(x[0] if isinstance(x,list) and x else x or '')[:220]


def archive_album(key,get):
    if not re.fullmatch(r'[a-zA-Z0-9_.-]{2,140}',key) or key in ('.','..'):raise ValueError('Некорректный ID альбома.')
    obj=get(IA+'metadata/'+key)
    meta=obj.get('metadata',{})
    if 'netlabels' not in meta.get('collection',[]) or meta.get('access-restricted-item') or meta.get('nodownload'):return []
    rows=[]
    for r in obj.get('files',[]):
        name=r.get('name','')
        if not name.lower().endswith('.mp3') or r.get('private') or '..' in name or '/' in name or '\\' in name:continue
        if 'sample' in r.get('format','').lower() or int(r.get('size') or 0)>300*1024**2:continue
        try:
            secs=sum(float(v)*60**i for i,v in enumerate(reversed(str(r.get('length','0')).split(':'))))
        except ValueError:secs=0
        track=key+'~'+hashlib.sha256(name.encode()).hexdigest()[:20]
        rows.append(dict(id=track,artist=text(r.get('artist') or meta.get('creator')) or 'Netlabels',
            album=text(meta.get('title')),title=text(r.get('title') or name[:-4]),seconds=secs,
            num=len(rows)+1,url=IA+'details/'+key,detail='MP3',file=IA+'download/'+key+'/'+quote(name)))
    return rows


def archive(q,kind,get):
    if kind=='album':
        return [{k:v for k,v in row.items() if k!='file'} for row in archive_album(q,get)]
    term=' '.join(re.findall(r'[\w-]+',q))[:100]
    if not term:return []
    data=get(IA+'advancedsearch.php?'+urlencode([('q','collection:netlabels AND mediatype:audio AND ('+term+')'),
        ('fl[]','identifier'),('fl[]','title'),('fl[]','creator'),('fl[]','year'),('rows','24'),('output','json')]))
    return [dict(kind='album',id=r['identifier'],artist=text(r.get('creator')) or 'Netlabels',
              title=text(r.get('title')) or r['identifier'],detail=text(r.get('year')),url=IA+'details/'+r['identifier'])
              for r in data['response']['docs']]


def resolve(key,get):
    for r in archive_album(key.partition('~')[0],get):
        if r['id']==key:
            return r['file'],'audio.mp3',dict(title=r['title'],artist=r['artist'],album=r['album'],duration=r['seconds'],num=r['num'])
    raise ValueError('Нет открытого MP3 для этой записи.')


SPOTIFY_ID=r'[A-Za-z0-9]{22}'
SPOTIFY_LINK=r'https://open\.spotify\.com/(?:intl-[a-zA-Z-]+/)?(album|track)/('+SPOTIFY_ID+r')/?(?:[?#].*)?'


def spotify_api(endpoint):
    # Optional local backend credential. No redirects, user-controlled hosts or secrets in the UI.
    import os
    import json
    from http.client import HTTPSConnection
    token=os.environ.get('KADR_SPOTIFY_TOKEN','').strip()
    if not token:
        raise ValueError('Поиск Spotify по названию доступен по ссылке ↗. Сюда можно вставить ссылку на трек или альбом.')
    conn=HTTPSConnection('api.spotify.com',timeout=8)
    try:
        conn.request('GET','/v1/'+endpoint,headers={'Authorization':'Bearer '+token})
        response=conn.getresponse()
        if response.status!=200:raise ValueError('Spotify не ответил. Открой поиск в браузере ↗.')
        return json.loads(response.read(3*1024**2))
    finally:conn.close()


def spotify(q,kind,get):
    import os
    web='https://open.spotify.com/'
    link=re.fullmatch(SPOTIFY_LINK,q)
    if link:
        entity,key=link.groups()
        url=web+entity+'/'+key
        if not os.environ.get('KADR_SPOTIFY_TOKEN'):
            data=get(web+'oembed?'+urlencode({'url':url}))
            return [dict(id=key,url=url,indexOnly=True,artist='Spotify',title=data.get('title') or 'Spotify',
                         album='Spotify',linkOnly=True,entity=entity)]
        if entity=='track':
            data=[spotify_api('tracks/'+key+'?market=US')]
            kind='songs'
        else:
            q=key
            kind='album'
    if kind=='album':
        if not re.fullmatch(SPOTIFY_ID,q):raise ValueError('Некорректный ID альбома.')
        data=[]
        for offset in range(0,250,50):
            page=spotify_api('albums/'+q+'/tracks?market=US&limit=50&offset='+str(offset))
            data.extend(page.get('items') or [])
            if not page.get('next'):break
    elif not link:
        entity='album' if kind=='albums' else 'track'
        page=spotify_api('search?'+urlencode(dict(q=q,type=entity,market='US',limit=10)))
        data=(page.get(entity+'s') or {}).get('items') or []
    rows=[]
    for r in data:
        if not r or not re.fullmatch(SPOTIFY_ID,r.get('id') or ''):continue
        artist=', '.join(a['name'] for a in r.get('artists',[]) if a.get('name'))
        row=dict(id=r['id'],artist=artist or 'Spotify',title=r.get('name') or 'Spotify')
        if kind=='albums':
            row.update(kind='album',url=web+'album/'+r['id'],detail=r.get('release_date','')[:4])
        else:
            row.update(indexOnly=True,album=(r.get('album') or {}).get('name',''),seconds=(r.get('duration_ms') or 0)/1000,
                       num=r.get('track_number',0),url=web+'track/'+r['id'])
        rows.append(row)
    return rows


def search(provider,term,kind,get):
    return {'spotify':spotify,'apple':apple,'deezer':deezer,'yandex':yandex,'archive':archive}[provider](term,kind,get)


def suggest(req,get):
    term=str(req.get('query','')).strip()[:100]
    provider=req.get('provider')
    if len(term)<2 or term.startswith(('https://','http://')):return []
    if provider in ('all','ytmusic','youtube'):
        from ytmusicapi import YTMusic
        out=YTMusic().get_search_suggestions(term)
        return [(s.get('query') if isinstance(s,dict) else s) for s in out[:7]]
    if provider in SOURCES:
        return [r['artist']+' '+r['title'] for r in search(provider,term,req.get('kind'),get)[:6]]
    return []

