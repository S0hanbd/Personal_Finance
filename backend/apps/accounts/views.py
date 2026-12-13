from django.db.models import ProtectedError
from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from .models import FinancialAccount
from .serializers import FinancialAccountSerializer
from .services import with_balances


class FinancialAccountViewSet(viewsets.ModelViewSet):
    serializer_class = FinancialAccountSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return with_balances(FinancialAccount.objects.filter(user=self.request.user))

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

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
