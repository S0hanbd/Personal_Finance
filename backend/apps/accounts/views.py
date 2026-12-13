from django.db import transaction
from django.db.models import ProtectedError
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import FinancialAccount
from .serializers import FinancialAccountSerializer
from apps.transactions.services import reconcile_account


class FinancialAccountViewSet(viewsets.ModelViewSet):
    serializer_class = FinancialAccountSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return FinancialAccount.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        account = serializer.save(user=self.request.user)
        account.current_balance = account.opening_balance
        account.save(update_fields=['current_balance'])

    @transaction.atomic
    def perform_update(self, serializer):
        # Lock the row so a concurrent transaction can't interleave with the balance shift.
        locked = FinancialAccount.objects.select_for_update().get(pk=serializer.instance.pk)
        old_opening = locked.opening_balance
        serializer.instance = locked
        account = serializer.save()
        diff = account.opening_balance - old_opening
        if diff:
            account.current_balance += diff
            account.save(update_fields=['current_balance', 'updated_at'])

    def destroy(self, request, *args, **kwargs):
        account = self.get_object()
        try:
            account.delete()
        except ProtectedError:
            return Response(
                {'detail': 'This account has transactions or transfers. Archive it instead of deleting it.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'], url_path='reconcile')
    def reconcile(self, request, pk=None):
        account = self.get_object()
        new_balance = reconcile_account(account)
        return Response({
            'status': 'reconciled',
            'current_balance': str(new_balance)
        }, status=status.HTTP_200_OK)
