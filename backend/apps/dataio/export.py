from django.db.models import Q
from apps.accounts.models import FinancialAccount
from apps.bills.models import RecurringExpense
from apps.budgets.models import BudgetCategory, MonthlyBudget
from apps.lending.models import LoanRecord, LoanSettlement, Person
from apps.obligations.models import FinancialObligation
from apps.projects.models import Project, ProjectItem
from apps.transactions.models import AccountTransfer, ExpenseCategory, IncomeSource, Transaction


def _money(value):
    return f'{value:.2f}'


def _date(value):
    return value.isoformat() if value else None


def _name(obj):
    return obj.name if obj else None


def export_tables(user, account=None) -> dict:
    """Everything the user can see, or one account's slice of it.

    Removed accounts, and what only exists on them, are left out: they are gone from the app.
    A per-account export holds the account, its transactions, the transfers touching it and the
    loans that have a settlement on it. Loans are not tied to an account until they are settled,
    so an unsettled loan only appears in a full export.
    """
    live = FinancialAccount.objects.filter(user=user).exclude(status='removed')
    live_ids = list(live.values_list('id', flat=True))
    scoped = live.filter(pk=account.pk) if account else live
    scoped_ids = list(scoped.values_list('id', flat=True))

    txs = list(
        Transaction.objects.filter(user=user, account_id__in=scoped_ids, loan_settlement__isnull=True)
        .select_related('account', 'category', 'income_source', 'project_item__project')
        .order_by('transaction_date', 'id')
    )
    transfers = AccountTransfer.objects.filter(
        user=user, source_account_id__in=live_ids, destination_account_id__in=live_ids,
    ).select_related('source_account', 'destination_account').order_by('transaction_date', 'id')
    if account:
        transfers = transfers.filter(Q(source_account=account) | Q(destination_account=account))
    settlements = list(
        LoanSettlement.objects.filter(loan__user=user, transaction__account_id__in=scoped_ids)
        .select_related('loan__person', 'transaction__account').order_by('settlement_date', 'id')
    )

    if account:
        loans = list({s.loan_id: s.loan for s in settlements}.values())
        people = list({loan.person_id: loan.person for loan in loans}.values())
        categories = list({t.category_id: t.category for t in txs if t.category_id}.values())
        sources = list({t.income_source_id: t.income_source for t in txs if t.income_source_id}.values())
        items = list({t.project_item_id: t.project_item for t in txs if t.project_item_id}.values())
        projects = list({i.project_id: i.project for i in items}.values())
    else:
        loans = list(LoanRecord.objects.filter(user=user).select_related('person').order_by('id'))
        people = list(Person.objects.filter(user=user).order_by('name'))
        categories = list(ExpenseCategory.objects.filter(user=user).order_by('name'))
        sources = list(IncomeSource.objects.filter(user=user).order_by('name'))
        projects = list(Project.objects.filter(user=user).order_by('name'))
        items = list(ProjectItem.objects.filter(project__user=user).select_related('project').order_by('project_id', 'order', 'id'))

    tables = {
        'accounts': [
            {'name': a.name, 'account_type': a.account_type, 'opening_balance': _money(a.opening_balance),
             'description': a.description, 'status': a.status}
            for a in scoped.order_by('name')
        ],
        'categories': [{'name': c.name, 'description': c.description, 'status': c.status} for c in categories],
        'income_sources': [{'name': s.name, 'description': s.description, 'status': s.status} for s in sources],
        'projects': [
            {'name': p.name, 'description': p.description, 'status': p.status,
             'start_date': _date(p.start_date), 'end_date': _date(p.end_date)}
            for p in projects
        ],
        'project_items': [
            {'project': i.project.name, 'name': i.name, 'estimated_amount': _money(i.estimated_amount),
             'notes': i.notes, 'order': str(i.order)}
            for i in items
        ],
        'transactions': [
            {'account': t.account.name, 'transaction_type': t.transaction_type, 'amount': _money(t.amount),
             'transaction_date': _date(t.transaction_date), 'description': t.description,
             'category': _name(t.category), 'income_source': _name(t.income_source),
             'project': _name(t.project_item.project) if t.project_item else None,
             'project_item': _name(t.project_item)}
            for t in txs
        ],
        'transfers': [
            {'source_account': t.source_account.name, 'destination_account': t.destination_account.name,
             'amount': _money(t.amount), 'transaction_date': _date(t.transaction_date), 'description': t.description}
            for t in transfers
        ],
        'people': [{'name': p.name, 'phone': p.phone, 'email': p.email, 'notes': p.notes} for p in people],
        'loans': [
            {'ref': str(loan.id), 'person': loan.person.name, 'loan_type': loan.loan_type,
             'initial_amount': _money(loan.initial_amount), 'remaining_amount': _money(loan.remaining_amount),
             'due_date': _date(loan.due_date), 'status': loan.status, 'notes': loan.notes,
             'before_tracking': 'yes' if loan.before_tracking else 'no'}
            for loan in loans
        ],
        'loan_settlements': [
            {'loan_ref': str(s.loan_id), 'account': s.transaction.account.name, 'amount': _money(s.amount),
             'settlement_date': _date(s.settlement_date), 'notes': s.notes}
            for s in settlements
        ],
    }
    if not account:
        tables.update(_planning_tables(user))
    return tables


def _planning_tables(user) -> dict:
    budgets = MonthlyBudget.objects.filter(user=user).order_by('year', 'month')
    allocations = BudgetCategory.objects.filter(budget__user=user).select_related('budget', 'category').order_by(
        'budget__year', 'budget__month', 'category__name')
    bills = RecurringExpense.objects.filter(user=user).select_related('category', 'preferred_account').order_by('name')
    upcoming = FinancialObligation.objects.filter(user=user).select_related('category').order_by('due_date', 'id')
    return {
        'budgets': [
            {'year': str(b.year), 'month': str(b.month), 'total_amount': _money(b.total_amount), 'notes': b.notes}
            for b in budgets
        ],
        'budget_allocations': [
            {'year': str(a.budget.year), 'month': str(a.budget.month), 'category': a.category.name,
             'allocated_amount': _money(a.allocated_amount)}
            for a in allocations
        ],
        'recurring_bills': [
            {'name': b.name, 'category': _name(b.category), 'amount': _money(b.amount), 'frequency': b.frequency,
             'start_date': _date(b.start_date), 'due_day': str(b.due_day),
             'preferred_account': _name(b.preferred_account), 'description': b.description, 'status': b.status}
            for b in bills
        ],
        'upcoming_payments': [
            {'name': o.name, 'amount': _money(o.amount), 'category': _name(o.category),
             'due_date': _date(o.due_date), 'priority': o.priority, 'description': o.description, 'status': o.status}
            for o in upcoming
        ],
    }
