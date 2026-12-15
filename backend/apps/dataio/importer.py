"""Merge exported data into one user's data. Adds what is missing, never changes or deletes anything.

How overlap is handled:
  * accounts, categories, income sources, people, projects: matched by name; an existing one is reused.
  * transactions, transfers, loans, upcoming payments: a row identical to one already stored is skipped
    (identical rows are counted, so two real coffees on one day survive).
  * budgets and recurring bills: skipped when the same month / name exists.
  * accounts and people are never created from a mere mention in another row; categories and income
    sources are (they are only labels).
A preview is the real import run inside a transaction that is rolled back, so it cannot disagree
with what the import then does.
"""
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction

from apps.accounts.models import ACCOUNT_TYPES, FinancialAccount
from apps.accounts.services import with_balances
from apps.bills.models import RecurringExpense
from apps.budgets.models import BudgetCategory, MonthlyBudget
from apps.lending.models import LoanRecord, LoanSettlement, Person
from apps.obligations.models import FinancialObligation
from apps.projects.models import Project, ProjectItem
from apps.transactions.models import (
    TRANSACTION_TYPES, AccountTransfer, ExpenseCategory, IncomeSource, Transaction,
)
from apps.transactions.services import create_transaction

TEXT_MAX = 5000
MAX_PROBLEMS_SHOWN = 50
ACCOUNT_STATUSES = ('active', 'archived')
LABEL_STATUSES = ('active', 'archived')


class Problem(Exception):
    """A single row cannot be imported; the row is skipped and reported."""


# ── Reading values from a row ────────────────────────────────────────────────
def _text(row, key, *, max_len, required=False):
    value = row.get(key)
    if value is None:
        if required:
            raise Problem(f'"{key}" is empty')
        return ''
    if len(value) > max_len:
        raise Problem(f'"{key}" is longer than {max_len} characters')
    return value


def _choice(row, key, options, default=None):
    value = row.get(key)
    if value is None and default is not None:
        return default
    if value not in options:
        raise Problem(f'"{key}" must be one of: {", ".join(options)} (got {value!r})')
    return value


def _money(row, key, *, allow_zero=False, required=True, default=None):
    value = row.get(key)
    if value is None:
        if required:
            raise Problem(f'"{key}" is empty')
        return default
    try:
        amount = Decimal(value)
    except InvalidOperation:
        raise Problem(f'"{key}" is not a number ({value!r})')
    if not amount.is_finite() or amount != amount.quantize(Decimal('0.01')):
        raise Problem(f'"{key}" must have at most 2 decimal places ({value!r})')
    if amount < 0 or (amount == 0 and not allow_zero):
        raise Problem(f'"{key}" must be {"zero or more" if allow_zero else "more than zero"}')
    if amount >= Decimal(10) ** 13:
        raise Problem(f'"{key}" is too large')
    return amount.quantize(Decimal('0.01'))


def _date(row, key, *, required=True):
    value = row.get(key)
    if value is None:
        if required:
            raise Problem(f'"{key}" is empty')
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise Problem(f'"{key}" must be a date like 2026-12-31 (got {value!r})')


def _whole(row, key, low, high, default=None):
    value = row.get(key)
    if value is None and default is not None:
        return default
    try:
        number = int(value)
    except (TypeError, ValueError):
        raise Problem(f'"{key}" must be a whole number (got {value!r})')
    if not low <= number <= high:
        raise Problem(f'"{key}" must be between {low} and {high}')
    return number


class Importer:
    def __init__(self, user, tables):
        self.user = user
        self.tables = tables
        self.stats = {t: {'added': 0, 'duplicates': 0, 'matched': 0, 'problems': 0} for t in tables}
        self.problems = []
        self.problem_count = 0
        self.created_from_references = Counter()

        self.accounts = {a.name: a for a in FinancialAccount.objects.filter(user=user).exclude(status='removed')}
        self.categories = {c.name: c for c in ExpenseCategory.objects.filter(user=user)}
        self.sources = {s.name: s for s in IncomeSource.objects.filter(user=user)}
        self.people = {p.name.lower(): p for p in Person.objects.filter(user=user)}
        self.projects = {p.name: p for p in Project.objects.filter(user=user)}
        self.items = {(i.project.name, i.name): i for i in ProjectItem.objects.filter(project__user=user).select_related('project')}
        self.budgets = {(b.year, b.month) for b in MonthlyBudget.objects.filter(user=user)}
        self.bill_names = set(RecurringExpense.objects.filter(user=user).values_list('name', flat=True))

        self.tx_seen = Counter(
            (t.account.name, t.transaction_type, t.amount, t.transaction_date, t.description)
            for t in Transaction.objects.filter(user=user).select_related('account')
        )
        self.transfer_seen = Counter(
            (t.source_account.name, t.destination_account.name, t.amount, t.transaction_date, t.description)
            for t in AccountTransfer.objects.filter(user=user).select_related('source_account', 'destination_account')
        )
        self.loan_seen = Counter(
            (loan.person.name.lower(), loan.loan_type, loan.initial_amount, loan.due_date, loan.notes)
            for loan in LoanRecord.objects.filter(user=user).select_related('person')
        )
        self.upcoming_seen = Counter(
            (o.name, o.amount, o.due_date) for o in FinancialObligation.objects.filter(user=user)
        )
        self.loan_refs = {}      # file ref -> LoanRecord created now, or None when it already existed
        self.new_budgets = {}    # (year, month) -> MonthlyBudget created now

    # ── Row loop ─────────────────────────────────────────────────────────────
    def _each(self, table, handler):
        for number, row in enumerate(self.tables.get(table, []), start=1):
            try:
                with transaction.atomic():  # a row that fails halfway leaves nothing behind
                    outcome = handler(row)
            except (Problem, DjangoValidationError, IntegrityError) as err:
                self.stats[table]['problems'] += 1
                self.problem_count += 1
                if len(self.problems) < MAX_PROBLEMS_SHOWN:
                    detail = '; '.join(err.messages) if isinstance(err, DjangoValidationError) else str(err)
                    if isinstance(err, IntegrityError):
                        detail = 'conflicts with another row in the file'
                    self.problems.append(f'{table}, row {number}: {detail}')
            else:
                self.stats[table][outcome] += 1

    # ── References ───────────────────────────────────────────────────────────
    def _account(self, row, key, *, required=True):
        name = _text(row, key, max_len=100, required=required)
        if not name:
            return None
        if name not in self.accounts:
            raise Problem(f'account "{name}" does not exist (create it first or include it in the file)')
        return self.accounts[name]

    def _label(self, row, key, cache, model, kind):
        name = _text(row, key, max_len=100)
        if not name:
            return None
        if name not in cache:
            cache[name] = model.objects.create(user=self.user, name=name)
            self.created_from_references[kind] += 1
        return cache[name]

    def _person(self, name):
        if name.lower() not in self.people:
            self.people[name.lower()] = Person.objects.create(user=self.user, name=name)
            self.created_from_references['people'] += 1
        return self.people[name.lower()]

    def _project_item(self, row):
        project, item = row.get('project'), row.get('project_item')
        if not project and not item:
            return None
        if not (project and item) or (project, item) not in self.items:
            raise Problem(f'project item "{project} / {item}" does not exist')
        return self.items[(project, item)]

    # ── Tables ───────────────────────────────────────────────────────────────
    def _accounts_row(self, row):
        name = _text(row, 'name', max_len=100, required=True)
        if name in self.accounts:
            return 'matched'  # keeps your existing opening balance
        self.accounts[name] = FinancialAccount.objects.create(
            user=self.user, name=name,
            account_type=_choice(row, 'account_type', [c for c, _ in ACCOUNT_TYPES], 'cash'),
            opening_balance=_money(row, 'opening_balance', allow_zero=True, required=False, default=Decimal('0.00')),
            description=_text(row, 'description', max_len=TEXT_MAX),
            status=_choice(row, 'status', ACCOUNT_STATUSES, 'active'),
        )
        return 'added'

    def _label_row(self, model, cache):
        def handle(row):
            name = _text(row, 'name', max_len=100, required=True)
            if name in cache:
                return 'matched'
            cache[name] = model.objects.create(
                user=self.user, name=name, description=_text(row, 'description', max_len=TEXT_MAX),
                status=_choice(row, 'status', LABEL_STATUSES, 'active'),
            )
            return 'added'
        return handle

    def _projects_row(self, row):
        name = _text(row, 'name', max_len=200, required=True)
        if name in self.projects:
            return 'matched'
        self.projects[name] = Project.objects.create(
            user=self.user, name=name, description=_text(row, 'description', max_len=TEXT_MAX),
            status=_choice(row, 'status', [c for c, _ in Project.STATUS_CHOICES], 'active'),
            start_date=_date(row, 'start_date', required=False), end_date=_date(row, 'end_date', required=False),
        )
        return 'added'

    def _project_items_row(self, row):
        project = _text(row, 'project', max_len=200, required=True)
        name = _text(row, 'name', max_len=200, required=True)
        if project not in self.projects:
            raise Problem(f'project "{project}" does not exist')
        if (project, name) in self.items:
            return 'matched'
        self.items[(project, name)] = ProjectItem.objects.create(
            project=self.projects[project], name=name,
            estimated_amount=_money(row, 'estimated_amount', allow_zero=True, required=False, default=Decimal('0.00')),
            notes=_text(row, 'notes', max_len=TEXT_MAX), order=_whole(row, 'order', 0, 1_000_000, default=0),
        )
        return 'added'

    def _people_row(self, row):
        name = _text(row, 'name', max_len=100, required=True)
        if name.lower() in self.people:
            return 'matched'
        email = _text(row, 'email', max_len=254)
        if email:
            validate_email(email)
        self.people[name.lower()] = Person.objects.create(
            user=self.user, name=name, phone=_text(row, 'phone', max_len=20), email=email,
            notes=_text(row, 'notes', max_len=TEXT_MAX),
        )
        return 'added'

    def _transactions_row(self, row):
        account = self._account(row, 'account')
        tx_type = _choice(row, 'transaction_type', [c for c, _ in TRANSACTION_TYPES])
        amount, day = _money(row, 'amount'), _date(row, 'transaction_date')
        description = _text(row, 'description', max_len=TEXT_MAX)
        key = (account.name, tx_type, amount, day, description)
        if self.tx_seen[key] > 0:
            self.tx_seen[key] -= 1
            return 'duplicates'
        item = self._project_item(row)
        create_transaction(
            user=self.user, account=account, transaction_type=tx_type, amount=amount, transaction_date=day,
            description=description, project_item=item,
            category=self._label(row, 'category', self.categories, ExpenseCategory, 'categories'),
            income_source=self._label(row, 'income_source', self.sources, IncomeSource, 'income_sources'),
        )
        return 'added'

    def _transfers_row(self, row):
        source, destination = self._account(row, 'source_account'), self._account(row, 'destination_account')
        if source == destination:
            raise Problem('source and destination account are the same')
        amount, day = _money(row, 'amount'), _date(row, 'transaction_date')
        description = _text(row, 'description', max_len=TEXT_MAX)
        key = (source.name, destination.name, amount, day, description)
        if self.transfer_seen[key] > 0:
            self.transfer_seen[key] -= 1
            return 'duplicates'
        AccountTransfer.objects.create(
            user=self.user, source_account=source, destination_account=destination, amount=amount,
            transaction_date=day, description=description,
        )
        return 'added'

    def _loans_row(self, row):
        ref = _text(row, 'ref', max_len=50)
        person_name = _text(row, 'person', max_len=100, required=True)
        loan_type = _choice(row, 'loan_type', [c for c, _ in LoanRecord.LOAN_TYPE_CHOICES])
        initial = _money(row, 'initial_amount')
        remaining = _money(row, 'remaining_amount', allow_zero=True, required=False, default=initial)
        if remaining > initial:
            raise Problem('"remaining_amount" is more than "initial_amount"')
        due, notes = _date(row, 'due_date', required=False), _text(row, 'notes', max_len=TEXT_MAX)
        key = (person_name.lower(), loan_type, initial, due, notes)
        if self.loan_seen[key] > 0:
            self.loan_seen[key] -= 1
            if ref:
                self.loan_refs[ref] = None
            return 'duplicates'
        loan = LoanRecord.objects.create(
            user=self.user, person=self._person(person_name), loan_type=loan_type, initial_amount=initial,
            remaining_amount=remaining, due_date=due, notes=notes,
            status='settled' if remaining == 0 else 'active',
            before_tracking=_choice(row, 'before_tracking', ('yes', 'no'), default='no') == 'yes',
        )
        if ref:
            self.loan_refs[ref] = loan
        return 'added'

    def _settlements_row(self, row):
        ref = _text(row, 'loan_ref', max_len=50, required=True)
        if ref not in self.loan_refs:
            raise Problem(f'loan "{ref}" is not in this file')
        loan = self.loan_refs[ref]
        if loan is None:
            return 'duplicates'  # the loan already existed, so its repayments did too
        account = self._account(row, 'account')
        amount, day = _money(row, 'amount'), _date(row, 'settlement_date')
        if amount > loan.initial_amount:
            raise Problem('"amount" is more than the loan')
        notes = _text(row, 'notes', max_len=TEXT_MAX)
        tx = create_transaction(
            user=self.user, account=account, amount=amount, transaction_date=day,
            transaction_type='loan_collection' if loan.loan_type == 'lent' else 'loan_repayment',
            description=f'Settlement on {loan.person.name}: {notes}',
        )
        LoanSettlement.objects.create(loan=loan, transaction=tx, amount=amount, settlement_date=day, notes=notes)
        return 'added'

    def _budgets_row(self, row):
        key = (_whole(row, 'year', 1990, 2200), _whole(row, 'month', 1, 12))
        total = _money(row, 'total_amount', allow_zero=True)
        if key in self.budgets or key in self.new_budgets:
            return 'duplicates'
        self.new_budgets[key] = MonthlyBudget.objects.create(
            user=self.user, year=key[0], month=key[1], total_amount=total, notes=_text(row, 'notes', max_len=TEXT_MAX),
        )
        return 'added'

    def _allocations_row(self, row):
        key = (_whole(row, 'year', 1990, 2200), _whole(row, 'month', 1, 12))
        if key in self.budgets:
            return 'duplicates'
        if key not in self.new_budgets:
            raise Problem(f'budget {key[0]}-{key[1]:02d} is not in this file')
        category = self._label(row, 'category', self.categories, ExpenseCategory, 'categories')
        if category is None:
            raise Problem('"category" is empty')
        BudgetCategory.objects.create(
            budget=self.new_budgets[key], category=category, allocated_amount=_money(row, 'allocated_amount', allow_zero=True),
        )
        return 'added'

    def _bills_row(self, row):
        name = _text(row, 'name', max_len=100, required=True)
        if name in self.bill_names:
            return 'duplicates'
        RecurringExpense.objects.create(
            user=self.user, name=name, amount=_money(row, 'amount'),
            category=self._label(row, 'category', self.categories, ExpenseCategory, 'categories'),
            frequency=_choice(row, 'frequency', [c for c, _ in RecurringExpense.FREQUENCY_CHOICES], 'monthly'),
            start_date=_date(row, 'start_date'), due_day=_whole(row, 'due_day', 1, 31, default=1),
            preferred_account=self._account(row, 'preferred_account', required=False),
            description=_text(row, 'description', max_len=TEXT_MAX),
            status=_choice(row, 'status', [c for c, _ in RecurringExpense.STATUS_CHOICES], 'active'),
        )
        self.bill_names.add(name)
        return 'added'

    def _upcoming_row(self, row):
        name = _text(row, 'name', max_len=150, required=True)
        amount, due = _money(row, 'amount'), _date(row, 'due_date')
        if self.upcoming_seen[(name, amount, due)] > 0:
            self.upcoming_seen[(name, amount, due)] -= 1
            return 'duplicates'
        FinancialObligation.objects.create(
            user=self.user, name=name, amount=amount, due_date=due,
            category=self._label(row, 'category', self.categories, ExpenseCategory, 'categories'),
            priority=_choice(row, 'priority', [c for c, _ in FinancialObligation.PRIORITY_CHOICES], 'medium'),
            description=_text(row, 'description', max_len=TEXT_MAX),
            status=_choice(row, 'status', [c for c, _ in FinancialObligation.STATUS_CHOICES], 'pending'),
        )
        return 'added'

    # ── Run ──────────────────────────────────────────────────────────────────
    def _balances(self):
        return {a.name: f'{a.current_balance:.2f}' for a in with_balances(
            FinancialAccount.objects.filter(user=self.user).exclude(status='removed'))}

    def run(self):
        before = self._balances()
        for table, handler in (
            ('accounts', self._accounts_row),
            ('categories', self._label_row(ExpenseCategory, self.categories)),
            ('income_sources', self._label_row(IncomeSource, self.sources)),
            ('projects', self._projects_row),
            ('project_items', self._project_items_row),
            ('people', self._people_row),
            ('transactions', self._transactions_row),
            ('transfers', self._transfers_row),
            ('loans', self._loans_row),
            ('loan_settlements', self._settlements_row),
            ('budgets', self._budgets_row),
            ('budget_allocations', self._allocations_row),
            ('recurring_bills', self._bills_row),
            ('upcoming_payments', self._upcoming_row),
        ):
            if table in self.tables:
                self._each(table, handler)
        after = self._balances()
        return {
            'tables': self.stats,
            'problems': self.problems,
            'problem_count': self.problem_count,
            'created_from_references': dict(self.created_from_references),
            'balance_changes': [
                {'account': name, 'before': before.get(name), 'after': balance}
                for name, balance in after.items() if before.get(name) != balance
            ],
        }


def import_tables(user, tables, *, dry_run) -> dict:
    with transaction.atomic():
        report = Importer(user, tables).run()
        if dry_run:
            transaction.set_rollback(True)
    report['dry_run'] = dry_run
    return report
