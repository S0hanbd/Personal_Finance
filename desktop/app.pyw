"""Desktop launcher: serves the app locally and shows it in its own Edge window.

Run with backend\\venv\\Scripts\\pythonw.exe (no console). Closing the window stops the server.
"""
import ctypes
import os
import subprocess
import sys
import threading
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

ROOT = Path(__file__).resolve().parent.parent
PORT = 8765
URL = f'http://127.0.0.1:{PORT}'
DATA = Path(os.environ['LOCALAPPDATA']) / 'FinanceTracer'


class Server(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    # On Windows, address reuse would let a second copy bind the same port.
    allow_reuse_address = False


def find_edge():
    for base in ('PROGRAMFILES(X86)', 'PROGRAMFILES'):
        edge = Path(os.environ.get(base, '')) / 'Microsoft/Edge/Application/msedge.exe'
        if edge.is_file():
            return edge
    raise FileNotFoundError('Microsoft Edge was not found.')


def open_window():
    # Its own profile, so this process lives exactly as long as the app window.
    return subprocess.Popen([
        str(find_edge()), f'--app={URL}', f'--user-data-dir={DATA / "window"}',
        '--no-first-run', '--disable-background-mode',
    ])


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    # pythonw has no console; Django and wsgiref need somewhere to write.
    sys.stdout = sys.stderr = open(DATA / 'app.log', 'a', encoding='utf-8', buffering=1)

    if not (ROOT / 'frontend/dist-desktop/index.html').is_file():
        raise FileNotFoundError('The app is not built. Run "pnpm build:desktop" in the frontend folder.')

    os.chdir(ROOT / 'backend')
    sys.path.insert(0, str(ROOT / 'backend'))
    os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings.desktop'
    from django.core.management import call_command
    from django.core.wsgi import get_wsgi_application
    application = get_wsgi_application()

    try:
        # shortcut: stdlib server, fine for one local user; use waitress if it ever serves others
        server = make_server('127.0.0.1', PORT, application, server_class=Server)
    except OSError:
        open_window()  # already running: just show another window
        return

    os.truncate(DATA / 'app.log', 0)  # fresh log, only for the copy that owns the server
    call_command('migrate', interactive=False, verbosity=0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    open_window().wait()
    server.shutdown()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        ctypes.windll.user32.MessageBoxW(None, f'{exc}\n\nLog: {DATA / "app.log"}', 'FinanceTracer', 0x10)
        raise
