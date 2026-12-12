# KADR-08

Приватный проект музыкального плеера для Windows x64. Интерфейс на русском и английском языках, локальная фонотека, поиск, восьмиполосный эквалайзер и генеративная графика.

[Руководство](KADR/guide.txt) · [Защита данных](PRIVACY.md) · [План разработки](ROADMAP.md)

## Запуск

Распакуйте переносную сборку в доступную для записи папку. Для окна требуется установленный Chrome или Edge. В сборку входит Python.

| Запуск | Поведение |
|---|---|
| `KADR-08.exe` | Личная фонотека и профиль в папке `data` |
| `KADR-Guest.cmd` или `KADR-08.exe --guest` | Пустая временная фонотека. История и настройки живут до закрытия процесса |

Перед установкой обновления закройте плеер и сохраните свою папку `data`. Для передачи другу используйте чистый ZIP, созданный сборщиком.

## Сборка из исходников

В корне проекта в PowerShell на Windows с Python 3.12 x64 выполните

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-windows.txt
.\.venv\Scripts\python.exe -B -m unittest discover -s KADR -p "test_*.py" -v
.\.venv\Scripts\python.exe -B build_windows.py
Get-FileHash .\dist\KADR-08-Windows-x64.zip -Algorithm SHA256
```

Сборщик берёт файлы по списку и создаёт три демотрека в отдельной временной папке. Проверенный ZIP и контрольная сумма появятся в `dist`. Демо генерирует `make_tracks.py`. При сборке не используется личная библиотека.

Для запуска из исходников в гостевом режиме выполните `.\.venv\Scripts\python.exe -B KADR\player.py --guest`.

## Проверка интерфейса

Нужны Node.js 22 или новее, Playwright и Google Chrome. Тесты изменяют данные только на выделенных тестовых копиях. Перед каждым прогоном распакуйте ZIP в новую подпапку `.tests`.

```powershell
npm install --no-save --no-package-lock playwright
$case = Join-Path '.tests' ([guid]::NewGuid().ToString())
Expand-Archive -LiteralPath 'dist/KADR-08-Windows-x64.zip' -DestinationPath $case
Push-Location KADR
try {
    node test.cjs (Join-Path '..' "$case/KADR-08") guest
} finally {
    Pop-Location
}
```

Другие сценарии включают `rev` для управления и настроек, `disposable` для локального воспроизведения, импорта и удаления, `flow` для визуализации. Запускайте их по очереди. Онлайн-каталоги проверяются отдельно.

## Устройство

- `KADR/player.py` запускает локальный сервер, обрабатывает запросы и управляет музыкой.
- `KADR/session.py` разделяет личный профиль и гостевое хранилище.
- `KADR/catalogs.py` и `KADR/music_sources.py` работают с внешними каталогами.
- `KADR/app.js`, `profile.js`, `eq.js` и `art.js` отвечают за интерфейс, статистику, звук и графику.

Проект пока не готов к публичному распространению. Онлайн-функции зависят от сторонних сервисов. Используйте файлы, на работу с которыми у вас есть права.
