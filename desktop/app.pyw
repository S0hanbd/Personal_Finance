"""Desktop launcher: serves the app locally and shows it in its own Edge window.

Run with backend\\venv\\Scripts\\pythonw.exe (no console). Closing the window stops the server.
"""
import ctypes
import os
import subprocess
import sys
import threading
import time
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

ROOT = Path(__file__).resolve().parent.parent
PORT = 8765
URL = f'http://127.0.0.1:{PORT}'
DATA = Path(os.environ['LOCALAPPDATA']) / 'FinanceTracer'
WINDOW_PID = DATA / 'window.pid'  # written when a server starts, so its date is the start time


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


def is_outdated():
    """True when the code or the built UI changed after the running copy started."""
    if not WINDOW_PID.is_file():
        return False
    files = [ROOT / 'frontend/dist-desktop/index.html']
    for folder in ('apps', 'config'):
        files += (ROOT / 'backend' / folder).rglob('*.py')
    return max(f.stat().st_mtime for f in files) > WINDOW_PID.stat().st_mtime


def close_running_copy():
    # A normal close request, not a kill: the running copy stops its server when its window closes.
    subprocess.run(['taskkill', '/PID', WINDOW_PID.read_text()],
                   capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)


def bind(application):
    # shortcut: stdlib server, fine for one local user; use waitress if it ever serves others
    return make_server('127.0.0.1', PORT, application, server_class=Server)


def bind_after_close(application):
    for _ in range(40):
        try:
            return bind(application)
        except OSError:
            time.sleep(0.25)
    raise RuntimeError('An older copy of the app is still running. Close its window and try again.')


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
        server = bind(application)
    except OSError:
        if not is_outdated():
            open_window()  # already running: just show another window
            return
        close_running_copy()
        server = bind_after_close(application)

    os.truncate(DATA / 'app.log', 0)  # fresh log, only for the copy that owns the server
    call_command('migrate', interactive=False, verbosity=0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    window = open_window()
    WINDOW_PID.write_text(str(window.pid))
    window.wait()
    server.shutdown()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        ctypes.windll.user32.MessageBoxW(None, f'{exc}\n\nLog: {DATA / "app.log"}', 'FinanceTracer', 0x10)
        raise
