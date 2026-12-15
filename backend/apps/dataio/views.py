import re
from datetime import date

from django.http import HttpResponse
from rest_framework import permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import FinancialAccount
from .export import export_tables
from .formats import FormatError, MAX_UPLOAD_BYTES, dump_json, dump_zip, load
from .importer import import_tables


class ExportView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        file_format = request.query_params.get('fmt', 'json')
        if file_format not in ('json', 'csv'):
            raise ValidationError({'fmt': 'Use json or csv.'})

        account, label = None, 'all'
        if request.query_params.get('account'):
            try:
                account_id = int(request.query_params['account'])
            except ValueError:
                raise ValidationError({'account': 'Must be a number.'})
            account = FinancialAccount.objects.exclude(status='removed').filter(user=request.user, pk=account_id).first()
            if account is None:
                return Response({'detail': 'Account not found.'}, status=status.HTTP_404_NOT_FOUND)
            label = re.sub(r'[^a-z0-9]+', '-', account.name.lower()).strip('-') or 'account'

        tables = export_tables(request.user, account)
        stem = f'finance-tracer-{label}-{date.today().isoformat()}'
        if file_format == 'json':
            response = HttpResponse(dump_json(tables, 'account' if account else 'all'), content_type='application/json')
            response['Content-Disposition'] = f'attachment; filename="{stem}.json"'
        else:
            response = HttpResponse(dump_zip(tables), content_type='application/zip')
            response['Content-Disposition'] = f'attachment; filename="{stem}.zip"'
        return response


class ImportView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload = request.FILES.get('file')
        if upload is None:
            return Response({'detail': 'Choose a file to import.'}, status=status.HTTP_400_BAD_REQUEST)
        if upload.size > MAX_UPLOAD_BYTES:
            return Response({'detail': 'The file is larger than 20 MB.'}, status=status.HTTP_400_BAD_REQUEST)
        # Anything except an explicit "false" is a preview, so a forgotten flag can never write.
        dry_run = request.data.get('dry_run', 'true').lower() != 'false'
        try:
            tables = load(upload.read())
        except FormatError as err:
            return Response({'detail': str(err)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(import_tables(request.user, tables, dry_run=dry_run))
