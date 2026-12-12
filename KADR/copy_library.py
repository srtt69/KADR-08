"""Copy a Volna folder's indexed library to an empty KADR-08 folder."""
import json
import shutil
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

def migrate(source, target):
    root, dest=source.resolve()/'data', target.resolve()/'data'
    if dest.exists() or not (root/'catalog.sqlite').is_file():
        raise ValueError('Нужны исходный каталог и новая папка без данных.')
    dest.mkdir()
    with closing(sqlite3.connect((root/'catalog.sqlite').as_uri()+'?mode=ro',uri=True)) as src, closing(sqlite3.connect(dest/'catalog.sqlite')) as out:
        src.backup(out)
        rows=out.execute('SELECT id,path,cover FROM tracks').fetchall()
        for key,audio,cover in rows:
            paths=[]
            for name in (audio,cover):
                if not name:
                    paths.append('')
                    continue
                path=(root/name).resolve(strict=True)
                if not path.is_relative_to(root/'Музыка'):
                    raise ValueError('Внешний путь. Перенос остановлен.')
                rel=path.relative_to(root)
                paths.append(str(rel))
                file=dest/rel
                file.parent.mkdir(parents=True,exist_ok=True)
                if not file.exists():
                    shutil.copyfile(path,file)
                if path.stat().st_size!=file.stat().st_size:
                    raise ValueError('Ошибка копирования')
            out.execute('UPDATE tracks SET path=?,cover=? WHERE id=?',(*paths,key))
        out.commit()
    settings=root/'settings.json'
    if settings.is_file():
        state=json.loads(settings.read_text(encoding='utf-8-sig'))
        fields=('history','monoTheme','noise','fade','vol','eq','last','likes','lists','saved','stars','name','rack','loop','shuffle','albums','prefs','recent','layoutVersion','period','byPlays')
        (dest/'settings.json').write_text(json.dumps({k:state[k] for k in fields if k in state},ensure_ascii=False),encoding='utf-8')
        print('History:',len(state.get('history',[])))
    print('Tracks:',len(rows))

if __name__=='__main__':
    migrate(*map(Path,sys.argv[1:]))

