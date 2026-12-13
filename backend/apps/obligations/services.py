from datetime import date
from decimal import Decimal
from django.db import transaction
from django.utils import timezone
from apps.transactions.services import create_transaction
from .models import FinancialObligation


@transaction.atomic
def pay_obligation(
    obligation: FinancialObligation,
    account,
    payment_date: date | None = None,
    description: str | None = None,
    amount: Decimal | None = None,
) -> tuple[FinancialObligation, object]:
    """Record the expense for an upcoming payment and mark it paid.

    `amount` overrides the estimate when the real price differed; the item then
    keeps the amount actually paid.
    """
    obligation = FinancialObligation.objects.select_for_update().get(pk=obligation.pk)
    if obligation.status == 'paid':
        raise ValueError("This payment has already been made.")
    if obligation.status == 'cancelled':
        raise ValueError("This payment was cancelled and cannot be paid.")

    tx = create_transaction(
        user=obligation.user,
        account=account,
        transaction_type='expense',
        amount=amount if amount is not None else obligation.amount,
        category=obligation.category,
        description=description or f"Payment: {obligation.name}",
        transaction_date=payment_date or timezone.localdate(),
    )

    obligation.amount = tx.amount
    obligation.status = 'paid'
    obligation.paid_transaction = tx
    obligation.paid_at = timezone.now()
    obligation.save(update_fields=['amount', 'status', 'paid_transaction', 'paid_at', 'updated_at'])

    return obligation, tx
