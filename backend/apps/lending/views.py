from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import MethodNotAllowed, ValidationError
from rest_framework.response import Response
from django.utils import timezone
from .models import Person, LoanRecord, LoanSettlement
from .serializers import (
    PersonSerializer,
    EarlierLoanSerializer,
    LoanRecordSerializer,
    LoanSettlementSerializer,
    LendMoneySerializer,
    BorrowMoneySerializer,
    SettleLoanSerializer,
)
from .services import lend_money, borrow_money, record_settlement, save_earlier_loan, with_loan_totals, loan_totals
from apps.accounts.models import FinancialAccount


class PersonViewSet(viewsets.ModelViewSet):
    serializer_class = PersonSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return with_loan_totals(Person.objects.filter(user=self.request.user)).order_by('name')

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        totals = loan_totals(request.user)
        lent, borrowed = totals['total_lent'], totals['total_borrowed']
        return Response({
            'total_lent': f"{lent:.2f}",
            'total_borrowed': f"{borrowed:.2f}",
            'net_position': f"{lent - borrowed:.2f}",
        })


class LoanRecordViewSet(viewsets.ModelViewSet):
    # Loans that moved money change only through lend/borrow/settle so balances stay in sync.
    # Create, update and delete are for loans from before tracking started.
    http_method_names = ['get', 'post', 'put', 'delete', 'head', 'options']
    serializer_class = LoanRecordSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return LoanRecord.objects.filter(user=self.request.user).select_related('person')

    def create(self, request, *args, **kwargs):
        return self._save_earlier(request, None, status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        return self._save_earlier(request, self._editable_loan(), status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        self._editable_loan().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _editable_loan(self):
        loan = self.get_object()
        if not loan.before_tracking:
            raise MethodNotAllowed(self.request.method, detail='This loan has a transaction, so it cannot be changed here.')
        if loan.settlements.exists():
            raise ValidationError({'detail': 'Part of this loan is already repaid, so it cannot be changed.'})
        return loan

    def _save_earlier(self, request, loan, status_code):
        serializer = EarlierLoanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = save_earlier_loan(user=request.user, loan=loan, **serializer.validated_data)
        return Response(LoanRecordSerializer(loan).data, status=status_code)

    @action(detail=False, methods=['post'], url_path='lend')
    def lend(self, request):
        serializer = LendMoneySerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        account = FinancialAccount.objects.get(
            id=serializer.validated_data['account_id'],
            user=request.user,
        )
        try:
            loan = lend_money(
                user=request.user,
                person_name=serializer.validated_data['person_name'],
                amount=serializer.validated_data['amount'],
                account=account,
                due_date=serializer.validated_data.get('due_date'),
                notes=serializer.validated_data.get('notes', ''),
                phone=serializer.validated_data.get('phone', ''),
                email=serializer.validated_data.get('email', ''),
                transaction_date=serializer.validated_data.get('transaction_date'),
            )
            return Response(
                LoanRecordSerializer(loan).data,
                status=status.HTTP_201_CREATED,
            )
        except ValueError as err:
            return Response({'error': str(err)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=['post'], url_path='borrow')
    def borrow(self, request):
        serializer = BorrowMoneySerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        account = FinancialAccount.objects.get(
            id=serializer.validated_data['account_id'],
            user=request.user,
        )
        try:
            loan = borrow_money(
                user=request.user,
                person_name=serializer.validated_data['person_name'],
                amount=serializer.validated_data['amount'],
                account=account,
                due_date=serializer.validated_data.get('due_date'),
                notes=serializer.validated_data.get('notes', ''),
                phone=serializer.validated_data.get('phone', ''),
                email=serializer.validated_data.get('email', ''),
                transaction_date=serializer.validated_data.get('transaction_date'),
            )
            return Response(
                LoanRecordSerializer(loan).data,
                status=status.HTTP_201_CREATED,
            )
        except ValueError as err:
            return Response({'error': str(err)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'], url_path='settle')
    def settle(self, request, pk=None):
        loan = self.get_object()
        serializer = SettleLoanSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        account = FinancialAccount.objects.get(
            id=serializer.validated_data['account_id'],
            user=request.user,
        )
        settlement_date = serializer.validated_data.get(
            'settlement_date', timezone.localdate()
        )
        try:
            settlement = record_settlement(
                loan=loan,
                amount=serializer.validated_data['amount'],
                account=account,
                settlement_date=settlement_date,
                notes=serializer.validated_data.get('notes', ''),
            )
            return Response(
                LoanSettlementSerializer(settlement).data,
                status=status.HTTP_201_CREATED,
            )
        except ValueError as err:
            return Response({'error': str(err)}, status=status.HTTP_400_BAD_REQUEST)


class LoanSettlementViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = LoanSettlementSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return LoanSettlement.objects.filter(
            loan__user=self.request.user
        ).select_related('loan', 'loan__person', 'transaction')

