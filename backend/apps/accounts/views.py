from django.db import transaction
from decimal import Decimal
from django.utils import timezone
from rest_framework import serializers, viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import AccountChangeLog, FinancialAccount
from .serializers import AccountChangeLogSerializer, FinancialAccountSerializer
from .services import account_balance, with_balances
from apps.transactions.models import ExpenseCategory
from apps.transactions.services import create_transaction

UNACCOUNTED = 'Unaccounted'


class ReconcileItemSerializer(serializers.Serializer):
    category = serializers.PrimaryKeyRelatedField(queryset=ExpenseCategory.objects.all())
    amount = serializers.DecimalField(max_digits=15, decimal_places=2, min_value=Decimal('0.01'))
    note = serializers.CharField(required=False, allow_blank=True, default='')


class ReconcileSerializer(serializers.Serializer):
    counted = serializers.DecimalField(max_digits=15, decimal_places=2, min_value=Decimal('0.00'))
    items = ReconcileItemSerializer(many=True)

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

    @action(detail=True, methods=['post'])
    def reconcile(self, request, pk=None):
        """Record the gap between the recorded balance and the counted money as expenses."""
        account = self.get_object()
        if account.status != 'active':
            return Response({'detail': 'Only active accounts can be counted.'}, status=400)
        data = ReconcileSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        counted, items = data.validated_data['counted'], data.validated_data['items']
        with transaction.atomic():
            gap = account_balance(account) - counted
            if gap < 0:
                return Response({'counted': 'You have more than recorded. Add income or fix the balance instead.'}, status=400)
            explained = sum((i['amount'] for i in items), Decimal('0.00'))
            if explained > gap:
                return Response({'items': 'Items add up to more than the gap.'}, status=400)
            if any(i['category'].user_id != request.user.id for i in items):
                return Response({'items': 'Unknown category.'}, status=400)
            today = timezone.localdate()
            for i in items:
                create_transaction(user=request.user, account=account, transaction_type='expense',
                                   amount=i['amount'], transaction_date=today,
                                   category=i['category'], description=i['note'])
            rest = gap - explained
            if rest > 0:
                cat, _ = ExpenseCategory.objects.get_or_create(user=request.user, name=UNACCOUNTED)
                create_transaction(user=request.user, account=account, transaction_type='expense',
                                   amount=rest, transaction_date=today, category=cat,
                                   description='Unaccounted (balance count)')
        return Response({'created': len(items) + (1 if rest > 0 else 0), 'unaccounted': f'{rest:.2f}'})
