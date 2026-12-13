"""Keyless music sources. Keep credentials, cookies and third-party plugins out of the player."""
import catalogs
import os
import sys
import re
from urllib.parse import parse_qs, urlencode, urlsplit

LABELS = {'archive':'Internet Archive','ytmusic':'YouTube Music','openverse':'Openverse', 'youtube':'YouTube'}
OV = 'https://api.openverse.org/v1/audio/'
YT = 'https://www.youtube.com/watch?v='
VIDEO = r'[A-Za-z0-9_-]{11}'


def checked(value, pattern):
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ValueError('Некорректный идентификатор записи.')
    return value


def youtube_url(url):
    u = urlsplit(url)
    if u.scheme != 'https' or u.hostname not in {
        'youtu.be', 'www.youtube.com', 'm.youtube.com', 'youtube.com', 'music.youtube.com'
    }:
        return None
    params = parse_qs(u.query)
    path = u.path.strip('/').split('/')
    if path[0] == 'playlist':
        key = checked(params.get('list', [''])[0], r'[\w-]{8,100}')
        return 'https://www.youtube.com/playlist?list=' + key
    key = path[-1] if u.hostname == 'youtu.be' or path[0] in ('shorts','embed') else params.get('v',[''])[0]
    return YT + checked(key, VIDEO)


class Quiet:
    def debug(self, msg): pass
    def warning(self, msg): pass
    def error(self, msg): pass


def youtube(target, folder=None, stream=False):
    os.environ['YTDLP_NO_PLUGINS']='1'
    if sys.stdout is None: sys.stdout=open(os.devnull,'w')
    if sys.stderr is None: sys.stderr=open(os.devnull,'w')
    from yt_dlp import YoutubeDL
    from yt_dlp.extractor.youtube import YoutubeIE, YoutubeSearchIE, YoutubeTabIE
    from yt_dlp.utils import DownloadError

    def reject_live(info, *, incomplete=False):
        if info.get('is_live') or info.get('live_status') in ('is_live','is_upcoming'):
            return 'live stream'
    options = dict(quiet=True, logger=Quiet(), noprogress=True, cachedir=False, socket_timeout=14,
                   retries=1, extractor_retries=1, playlistend=40, fixup='never', js_runtimes={},
                   remote_components=set(), match_filter=reject_live, ffmpeg_location='',
                   format='bestaudio[ext=m4a][protocol=https]', max_filesize=300*1024**2)
    if folder:
        options.update(outtmpl=str(folder/'audio.m4a'), noplaylist=True)
    else:
        options.update(extract_flat='in_playlist',skip_download=True)
    try:
        with YoutubeDL(options, auto_init=False) as client:
            for extractor in (YoutubeSearchIE, YoutubeTabIE, YoutubeIE):
                client.add_info_extractor(extractor())
            data = client.extract_info(target, download=bool(folder))
            if not data:
                raise ValueError('Запись недоступна или это прямая трансляция.')
            if stream:
                if not data.get('url','').startswith('https://') or data.get('is_live'):
                    raise ValueError('Нет открытого аудиопотока.')
                return data
            if folder:
                if not (folder/'audio.m4a').is_file():
                    raise ValueError('Нет полного аудиофайла M4A до 300 МБ.')
                return data
            entries = data.get('entries', [data])
            return [dict(id=r['id'],title=r.get('title') or 'Без названия',
                         artist=r.get('channel') or r.get('uploader') or 'YouTube',
                         seconds=r.get('duration'),url=YT+r['id'],detail='M4A')
                    for r in entries if r and re.fullmatch(VIDEO,r.get('id') or '')
                    and r.get('live_status') not in ('is_live','is_upcoming')
                    and r.get('availability') not in ('private','premium_only','subscriber_only','needs_auth')]
    except DownloadError as e:
        msg=str(e).lower()
        if 'drm' in msg or 'private' in msg or 'sign in' in msg or 'age' in msg and 'confirm' in msg:
            raise ValueError('Запись защищена или требует входа. Выбери другую.') from e
        if 'format' in msg:
            raise ValueError('YouTube не отдал доступную аудиодорожку M4A. Попробуй другую запись.') from e
        if '403' in msg or '429' in msg:
            raise ValueError('YouTube временно ограничил доступ. Попробуй позже или выбери другой источник.') from e
        raise ValueError('YouTube не ответил или запись недоступна. Попробуй другой результат или источник.') from e


def audio_type(row):
    ext=(row.get('filetype') or '').lower()
    return 'mp3' if ext=='mp32' else ext


def search(req, remote):
    term = str(req.get('query','')).strip()[:300]
    if not term:
        raise ValueError('Введи название трека или исполнителя.')
    provider=req['provider']
    if provider in catalogs.SOURCES:return catalogs.search(provider,term,req.get('kind','songs'),remote)
    if provider=='ytmusic':
        try:
            return music_catalog(term,req.get('kind'))
        except ValueError: raise
        except Exception as e:
            raise ValueError('YouTube Music не ответил. Выбери YouTube или повтори поиск.') from e
    if provider=='youtube':
        if term.startswith(('https://','http://')):
            target=youtube_url(term)
            if not target:
                raise ValueError('Вставь ссылку YouTube или введи запрос словами.')
        else:
            target='ytsearch15:'+term[:130]
        return youtube(target)
    if provider=='openverse':
        rows=remote(OV+'?'+urlencode({'q':term,'length':'medium,long','page_size':20}))['results']
        rows.sort(key=lambda r:r.get('source')=='jamendo')
        return [dict(id=r['id'],title=r.get('title') or 'Без названия',artist=r.get('creator') or 'Openverse',
                     seconds=(r.get('duration') or 0)/1000,url=r.get('foreign_landing_url'),
                     detail=' · '.join(v for v in [r.get('source'),audio_type(r),r.get('license'),r.get('license_version')] if v).upper())
                for r in rows if (r.get('url') or '').startswith('https://')
                and audio_type(r) in ('mp3','ogg','m4a','wav','flac','opus','aac')]
    raise ValueError('Неизвестный источник.')


def resolve(req, remote, folder):
    """Re-check availability at download time. URLs from search are never trusted."""
    provider,key=req['provider'],req['id']
    if provider=='archive':return catalogs.resolve(key,remote)
    if provider in ('youtube','ytmusic'):
        r=youtube(YT+checked(key,VIDEO),folder)
        return None,'audio.m4a',dict(title=r.get('track') or r['title'],
            artist=r.get('artist') or r.get('channel') or r.get('uploader') or 'YouTube',
            album=r.get('album') or 'YouTube',duration=r.get('duration'))
    if provider=='openverse':
        r=remote(OV+checked(key,r'[0-9a-fA-F-]{36}')+'/')
        return r['url'],'audio.'+(audio_type(r) or 'mp3'),dict(
            title=r.get('title'),artist=r.get('creator'),album=(r.get('audio_set') or {}).get('title') or 'Openverse',
            duration=(r.get('duration') or 0)/1000)
    raise ValueError('Неизвестный источник.')


def artwork(row):
    images=row.get('thumbnails') or []
    for img in sorted(images,key=lambda i:abs((i.get('width') or 0)-300)):
        url=img.get('url') or ''
        if urlsplit(url).hostname in ('lh3.googleusercontent.com','yt3.googleusercontent.com','i.ytimg.com') and url.startswith('https://'):
            return url
    return ''


def names(row):
    return ', '.join(a['name'] for a in row.get('artists') or [] if a.get('name'))

def music_catalog(term,kind):
    from ytmusicapi import YTMusic
    client=YTMusic()
    if kind=='albums':
        return [dict(id=a['browseId'], artist=names(a), title=a['title'],kind='album',cover=artwork(a),
                     detail=' · '.join(str(t) for t in (a.get('type'),a.get('year')) if t))
                for a in client.search(term,filter='albums',limit=20) if a.get('browseId')][:24]
    album=None
    if kind=='album':
        album=client.get_album(checked(term,r'MPRE[a-zA-Z0-9_-]{6,120}'))
        rows=album['tracks']
    else:
        rows=client.search(term,filter='songs',limit=20)
    return music_rows(rows,album)


def radio(req):
    from ytmusicapi import YTMusic
    client=YTMusic()
    key=req.get('id')
    if not key:
        term=str(req.get('query','')).strip()[:180]
        if not term:return []
        seed=client.search(term,filter='songs',limit=3)
        key=next((r.get('videoId') for r in seed if r.get('videoId')),None)
        if not key:return []
    data=client.get_watch_playlist(videoId=checked(key,VIDEO),radio=True,limit=24)
    unique={r['id']:r for r in music_rows(data.get('tracks') or []) if r['id']!=key}
    return list(unique.values())[:24]


def music_rows(rows,album=None):
    out=[]
    for n,r in enumerate(rows,1):
        key=r.get('videoId')
        if not key or not re.fullmatch(VIDEO,key) or r.get('isAvailable') is False: continue
        a=r.get('album')
        title=album['title'] if album else (a.get('name') if isinstance(a,dict) else a)
        out.append(dict(id=key, cover=artwork(album or r),albumArtist=names(album or {}),artist=names(r) or names(album or {}) or 'YouTube Music',
                        title=r['title'],album=title or 'YouTube Music', num=n if album else 0,
                        detail=title or '', seconds=r.get('duration_seconds'),url=YT+key))
    return out


def stream_info(req, remote):
    if req['provider'] in ('youtube','ytmusic'):
        data=youtube(YT+checked(req['id'],VIDEO), stream=True)
        return data['url'],data.get('http_headers',{}), 'audio/mp4'
    url,_,_=resolve(req,remote,None)
    return url,None,None

