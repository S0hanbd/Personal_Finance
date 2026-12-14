from django.db import transaction
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import AccountChangeLog, FinancialAccount
from .serializers import AccountChangeLogSerializer, FinancialAccountSerializer
from .services import account_balance, with_balances

LOGGED_FIELDS = ('name', 'account_type', 'opening_balance', 'description', 'status')


def _log(account, verb, changes, name):
    AccountChangeLog.objects.create(
        user=account.user, account=account, account_name=name, action=verb, changes=changes)


class FinancialAccountViewSet(viewsets.ModelViewSet):
    serializer_class = FinancialAccountSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        live = FinancialAccount.objects.filter(user=self.request.user).exclude(status='removed')
        return with_balances(live)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @transaction.atomic
    def perform_update(self, serializer):
        before = {f: str(getattr(serializer.instance, f)) for f in LOGGED_FIELDS}
        account = serializer.save()
        changes = {f: [old, str(getattr(account, f))] for f, old in before.items()
                   if old != str(getattr(account, f))}
        if changes:
            _log(account, 'edited', changes, before['name'])

    def destroy(self, request, *args, **kwargs):
        # Soft delete: past transactions stay, so other accounts' balances never move.
        account = self.get_object()
        with transaction.atomic():
            balance = f'{account_balance(account):.2f}'
            account.status = 'removed'
            account.save(update_fields=['status', 'updated_at'])
            account.preferred_recurring_expenses.update(preferred_account=None)
            _log(account, 'removed', {'balance': [balance, None]}, account.name)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False)
    def history(self, request):
        # shortcut: unpaginated, paginate if one user ever logs thousands of changes
        logs = AccountChangeLog.objects.filter(user=request.user)
        return Response(AccountChangeLogSerializer(logs, many=True).data)
