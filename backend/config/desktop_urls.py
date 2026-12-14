from django.conf import settings
from django.http import FileResponse
from django.urls import re_path

from .urls import urlpatterns as api_urls


def spa(request):
    # React Router owns every other path (/accounts, /plan, ...).
    return FileResponse(open(settings.WHITENOISE_ROOT / 'index.html', 'rb'))


urlpatterns = api_urls + [re_path(r'^(?!api/|admin/|assets/).*$', spa)]
