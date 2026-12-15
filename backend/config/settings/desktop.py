"""Single-user desktop app: Django serves the built UI and the API on one local port."""
from .base import *  # noqa: F403

DEBUG = False
ALLOWED_HOSTS = ['127.0.0.1']
ROOT_URLCONF = 'config.desktop_urls'
WHITENOISE_ROOT = BASE_DIR.parent / 'frontend' / 'dist-desktop'  # noqa: F405
WHITENOISE_INDEX_FILE = True
# The UI can be rebuilt while the app is open: look files up per request and never serve a cached index.html
WHITENOISE_AUTOREFRESH = True
WHITENOISE_MAX_AGE = 0
