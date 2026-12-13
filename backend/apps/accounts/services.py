from decimal import Decimal
from django.db.models import Case, DecimalField, F, OuterRef, QuerySet, Subquery, Sum, Value, When
from django.db.models.functions import Coalesce
from apps.transactions.models import AccountTransfer, Transaction
from apps.transactions.services import DECREMENT_TYPES, INCREMENT_TYPES
from .models import FinancialAccount

MONEY = DecimalField(max_digits=15, decimal_places=2)
ZERO = Value(Decimal('0.00'), output_field=MONEY)


def _sum_per_account(qs, account_field: str, expr):
    """Correlated subquery: SUM(expr) of `qs` rows pointing at the outer account (0 when none)."""
    total = (
        qs.filter(**{account_field: OuterRef('pk')})
        .order_by()
        .values(account_field)
        .annotate(total=Sum(expr, output_field=MONEY))
        .values('total')
    )
    return Coalesce(Subquery(total, output_field=MONEY), ZERO)


def with_balances(qs: QuerySet) -> QuerySet:
    """Annotate `current_balance` = opening + transaction deltas + transfers in - transfers out.

    This is the only definition of an account balance; nothing is cached on the row.
    """
    tx_delta = Case(
        When(transaction_type__in=INCREMENT_TYPES, then=F('amount')),
        When(transaction_type__in=DECREMENT_TYPES, then=-F('amount')),
        default=ZERO,
        output_field=MONEY,
    )
    return qs.annotate(
        current_balance=F('opening_balance')
        + _sum_per_account(Transaction.objects.all(), 'account', tx_delta)
        + _sum_per_account(AccountTransfer.objects.all(), 'destination_account', F('amount'))
        - _sum_per_account(AccountTransfer.objects.all(), 'source_account', F('amount'))
    )


def account_balance(account: FinancialAccount) -> Decimal:
    """Current balance of one account, computed from the ledger."""
    return with_balances(FinancialAccount.objects.filter(pk=account.pk)).get().current_balance
