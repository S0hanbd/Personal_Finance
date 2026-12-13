from decimal import Decimal
from django.db import transaction
from django.core.exceptions import ValidationError
from django.utils import timezone
from apps.accounts.models import FinancialAccount
from .models import Transaction, AccountTransfer

INCREMENT_TYPES = {'income', 'borrowing', 'loan_collection'}
DECREMENT_TYPES = {'expense', 'lending', 'loan_repayment'}


def get_balance_delta(transaction_type: str, amount: Decimal) -> Decimal:
    """Return the signed change in account balance for a given transaction type."""
    if transaction_type in INCREMENT_TYPES:
        return amount
    elif transaction_type in DECREMENT_TYPES:
        return -amount
    return Decimal('0.00')


# Types the generic /transactions/ endpoint may create or edit. Loan and
# transfer movements are owned by their own endpoints (People, Transfers).
USER_EDITABLE_TYPES = {'income', 'expense'}
LOAN_TYPES = {'lending', 'borrowing', 'loan_repayment', 'loan_collection'}
LOAN_MANAGED_MESSAGE = (
    'This transaction belongs to a loan. Manage it from the People page instead.'
)


def _validate_ownership(user, *, account=None, category=None, income_source=None, project_item=None) -> None:
    """Raise ValidationError if any related object belongs to another user."""
    if account is not None and account.user_id != user.id:
        raise ValidationError({'account': 'Invalid account for this user.'})
    if category is not None and category.user_id != user.id:
        raise ValidationError({'category': 'Invalid category for this user.'})
    if income_source is not None and income_source.user_id != user.id:
        raise ValidationError({'income_source': 'Invalid income source for this user.'})
    if project_item is not None and project_item.project.user_id != user.id:
        raise ValidationError({'project_item': 'This project item does not belong to your projects.'})


def create_transaction(*, user, account: FinancialAccount, transaction_type: str,
                       amount: Decimal, transaction_date, category=None,
                       income_source=None, description: str = "",
                       project_item=None) -> Transaction:
    """Create a ledger transaction. Account balances are computed from the ledger."""
    if amount <= Decimal('0.00'):
        raise ValidationError({'amount': 'Amount must be strictly positive.'})

    _validate_ownership(user, account=account, category=category,
                        income_source=income_source, project_item=project_item)

    return Transaction.objects.create(
        user=user,
        account=account,
        transaction_type=transaction_type,
        amount=amount,
        category=category,
        income_source=income_source,
        description=description,
        transaction_date=transaction_date,
        project_item=project_item,
    )


def update_transaction(tx: Transaction, **validated_data) -> Transaction:
    """Update an income/expense transaction. Any past entry can be corrected."""
    if tx.transaction_type in LOAN_TYPES:
        raise ValidationError(LOAN_MANAGED_MESSAGE)
    if validated_data.get('amount', tx.amount) <= Decimal('0.00'):
        raise ValidationError({'amount': 'Amount must be strictly positive.'})
    _validate_ownership(
        tx.user,
        account=validated_data.get('account'),
        category=validated_data.get('category'),
        income_source=validated_data.get('income_source'),
        project_item=validated_data.get('project_item'),
    )

    for field, val in validated_data.items():
        setattr(tx, field, val)
    tx.save()
    return tx


def _reopen_linked_payments(tx: Transaction) -> None:
    """Put any bill / upcoming payment paid by `tx` back to its unpaid state."""
    # Local imports: those apps import this module.
    from apps.bills.models import RecurringExpenseOccurrence
    from apps.obligations.models import FinancialObligation

    now = timezone.now()
    RecurringExpenseOccurrence.objects.filter(paid_transaction=tx).update(
        status='unpaid', paid_transaction=None, paid_at=None, updated_at=now,
    )
    FinancialObligation.objects.filter(paid_transaction=tx).update(
        status='pending', paid_transaction=None, paid_at=None, updated_at=now,
    )


@transaction.atomic
def delete_transaction(tx: Transaction) -> None:
    """Delete a transaction and reopen whatever it paid for."""
    if tx.transaction_type in LOAN_TYPES:
        raise ValidationError(LOAN_MANAGED_MESSAGE)
    _reopen_linked_payments(tx)
    tx.delete()


def create_transfer(*, user, source_account: FinancialAccount,
                    destination_account: FinancialAccount, amount: Decimal,
                    transaction_date, description: str = "") -> AccountTransfer:
    """Record money moving between two of the user's accounts."""
    if source_account.id == destination_account.id:
        raise ValidationError({'destination_account': 'Source and destination accounts must be different.'})
    if amount <= Decimal('0.00'):
        raise ValidationError({'amount': 'Transfer amount must be strictly positive.'})
    if source_account.user_id != user.id or destination_account.user_id != user.id:
        raise ValidationError({'account': 'Both accounts must belong to the authenticated user.'})

    return AccountTransfer.objects.create(
        user=user,
        source_account=source_account,
        destination_account=destination_account,
        amount=amount,
        description=description,
        transaction_date=transaction_date,
    )
