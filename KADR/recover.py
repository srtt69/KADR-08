"""Upgrade a settings copy using verified catalog responses, preserving custom lists."""
from pathlib import Path
import sys,json

def migrate(source,responses):
    state=json.loads(source.read_text(encoding="utf-8-sig"))
    albums=state.setdefault('albums',[])
    playlists=state.get('lists',[])
    saved=state.setdefault('saved',{})
    known={tuple('ytmusic:'+t['id'] for t in a['tracks']):a for a in responses}
    for l in list(playlists):
        found=known.get(tuple(l['ids']))
        if not found:continue
        a=found['album']
        for t in found['tracks']:
            key='ytmusic:'+t['id']
            row=dict(t,key=t['id'],id=key,link=t['url'],source='YouTube Music',provider='ytmusic')
            row.pop('url')
            saved.setdefault(key,row)
        if l['name'].casefold()!=a['title'].casefold():continue
        if not any(x['ids']==l['ids'] for x in albums):
            albums.append(dict(id='ytmusic:'+a['id'],name=l['name'],ids=l['ids']))
        playlists.remove(l)
    for t in state.get('history',[]):
        before,_,key=t['id'].partition(':')
        if before in ('ytmusic','youtube','openverse') and key:
            saved.setdefault(t['id'],dict(id=t['id'],key=key,title=t['title'],artist=t['artist'],
                    album=t.get('album') or 'YouTube',source=before,provider=before))
    state['layoutVersion']=2
    print('History',len(state.get('history',[])),'Playlists',len(playlists),'Albums',len(albums),'Tracks in albums',sum(len(a['ids']) for a in albums))
    return state

if __name__=='__main__':
    source=Path(sys.argv[1])
    target=Path(sys.argv[3])
    state=migrate(source,json.loads(Path(sys.argv[2]).read_text(encoding='utf-8')))
    with target.open('x',encoding='utf-8') as f:json.dump(state,f,ensure_ascii=False)

