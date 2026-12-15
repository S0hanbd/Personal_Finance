from decimal import Decimal
from django.db import transaction as db_transaction
from django.core.exceptions import ValidationError
from django.db.models import DecimalField, Q, QuerySet, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from apps.accounts.models import FinancialAccount
from apps.transactions.services import create_transaction
from .models import Person, LoanRecord, LoanSettlement


def _outstanding(loan_type: str, prefix: str = 'loans__'):
    """SUM of remaining_amount over a person's active loans of one type (0 when none)."""
    money = DecimalField(max_digits=15, decimal_places=2)
    return Coalesce(
        Sum(f'{prefix}remaining_amount', filter=Q(**{f'{prefix}loan_type': loan_type, f'{prefix}status': 'active'}),
            output_field=money),
        Value(Decimal('0.00'), output_field=money),
    )


def with_loan_totals(qs: QuerySet) -> QuerySet:
    """Annotate people with total_lent / total_borrowed = what is still outstanding."""
    return qs.annotate(total_lent=_outstanding('lent'), total_borrowed=_outstanding('borrowed'))


def loan_totals(user) -> dict:
    """Outstanding totals across all of the user's people."""
    return LoanRecord.objects.filter(user=user).aggregate(
        total_lent=_outstanding('lent', prefix=''), total_borrowed=_outstanding('borrowed', prefix=''),
    )


def _get_or_create_person(user, person_name: str, *, phone: str = "", email: str = "") -> Person:
    """Find this user's person by name (case-insensitive) or create one."""
    name = person_name.strip()
    if not name:
        raise ValidationError({'person_name': 'Name is required.'})
    person = Person.objects.filter(user=user, name__iexact=name).first()
    if person is None:
        person = Person.objects.create(user=user, name=name, phone=phone, email=email)
    return person


@db_transaction.atomic
def lend_money(
    *,
    user,
    person_name: str,
    amount: Decimal,
    account: FinancialAccount,
    due_date=None,
    notes: str = "",
    phone: str = "",
    email: str = "",
    transaction_date=None,
) -> LoanRecord:
    """Lend money to a person. Creates a 'lending' transaction that deducts the account."""
    if amount <= Decimal('0.00'):
        raise ValidationError({'amount': 'Amount must be greater than zero.'})

    person = _get_or_create_person(user, person_name, phone=phone, email=email)

    loan = LoanRecord.objects.create(
        user=user,
        person=person,
        loan_type='lent',
        initial_amount=amount,
        remaining_amount=amount,
        due_date=due_date,
        notes=notes,
    )

    create_transaction(
        user=user,
        account=account,
        transaction_type='lending',
        amount=amount,
        transaction_date=transaction_date or timezone.localdate(),
        description=f"Lent to {person.name}: {notes}",
    )

    return loan


@db_transaction.atomic
def borrow_money(
    *,
    user,
    person_name: str,
    amount: Decimal,
    account: FinancialAccount,
    due_date=None,
    notes: str = "",
    phone: str = "",
    email: str = "",
    transaction_date=None,
) -> LoanRecord:
    """Borrow money from a person. Creates a 'borrowing' transaction that adds to the account."""
    if amount <= Decimal('0.00'):
        raise ValidationError({'amount': 'Amount must be greater than zero.'})

    person = _get_or_create_person(user, person_name, phone=phone, email=email)

    loan = LoanRecord.objects.create(
        user=user,
        person=person,
        loan_type='borrowed',
        initial_amount=amount,
        remaining_amount=amount,
        due_date=due_date,
        notes=notes,
    )

    create_transaction(
        user=user,
        account=account,
        transaction_type='borrowing',
        amount=amount,
        transaction_date=transaction_date or timezone.localdate(),
        description=f"Borrowed from {person.name}: {notes}",
    )

    return loan


@db_transaction.atomic
def save_earlier_loan(*, user, loan: LoanRecord | None = None, person_name: str, loan_type: str,
                      amount: Decimal, due_date=None, notes: str = "") -> LoanRecord:
    """Create or edit a loan from before tracking started. Never creates a transaction."""
    loan = loan or LoanRecord(user=user, before_tracking=True)
    loan.person = _get_or_create_person(user, person_name)
    loan.loan_type = loan_type
    loan.initial_amount = loan.remaining_amount = amount
    loan.due_date = due_date
    loan.notes = notes
    loan.save()
    return loan


@db_transaction.atomic
def record_settlement(
    *,
    loan: LoanRecord,
    amount: Decimal,
    account: FinancialAccount,
    settlement_date,
    notes: str = "",
) -> LoanSettlement:
    """Record a partial or full repayment/collection against a loan."""
    if amount <= Decimal('0.00'):
        raise ValidationError({'amount': 'Amount must be greater than zero.'})

    # remaining_amount is stored state: lock the loan so two settlements can't both pass the check.
    loan = LoanRecord.objects.select_for_update().select_related('person').get(pk=loan.pk)
    if loan.status == 'settled':
        raise ValueError("Cannot settle an already settled loan.")

    if amount > loan.remaining_amount:
        raise ValueError(
            f"Settlement amount ({amount}) exceeds remaining balance ({loan.remaining_amount})."
        )

    if loan.loan_type == 'lent':
        tx_type = 'loan_collection'
    else:
        tx_type = 'loan_repayment'

    tx = create_transaction(
        user=loan.user,
        account=account,
        transaction_type=tx_type,
        amount=amount,
        transaction_date=settlement_date,
        description=f"Settlement on {loan.person.name}: {notes}",
    )

    loan.remaining_amount -= amount
    if loan.remaining_amount <= Decimal('0.00'):
        loan.remaining_amount = Decimal('0.00')
        loan.status = 'settled'
    loan.save(update_fields=['remaining_amount', 'status', 'updated_at'])

    settlement = LoanSettlement.objects.create(
        loan=loan,
        transaction=tx,
        amount=amount,
        settlement_date=settlement_date,
        notes=notes,
    )

    return settlement
