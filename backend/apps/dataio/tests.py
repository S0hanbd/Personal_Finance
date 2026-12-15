import io
import json
import zipfile
from datetime import date
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.accounts.models import FinancialAccount
from apps.accounts.services import with_balances
from apps.bills.models import RecurringExpense
from apps.budgets.models import BudgetCategory, MonthlyBudget
from apps.lending.models import LoanRecord
from apps.lending.services import lend_money, record_settlement
from apps.obligations.models import FinancialObligation
from apps.projects.models import Project, ProjectItem
from apps.transactions.models import AccountTransfer, ExpenseCategory, IncomeSource, Transaction
from .export import export_tables
from .formats import dump_zip

DAY = date(2026, 12, 1)


def balances(user):
    return {a.name: a.current_balance for a in with_balances(FinancialAccount.objects.filter(user=user))}


def comparable(tables):
    """Tables minus the ids that legitimately differ between two databases."""
    skip = {'ref', 'loan_ref'}
    return {t: [{k: v for k, v in row.items() if k not in skip} for row in rows] for t, rows in tables.items()}


@pytest.fixture
def rich(user):
    cash = FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('1000.00'))
    bank = FinancialAccount.objects.create(user=user, name='Bank', account_type='bank', opening_balance=Decimal('500.00'))
    food = ExpenseCategory.objects.create(user=user, name='Food')
    salary = IncomeSource.objects.create(user=user, name='Salary')
    project = Project.objects.create(user=user, name='House')
    cement = ProjectItem.objects.create(project=project, name='Cement', estimated_amount=Decimal('900.00'))
    Transaction.objects.create(user=user, account=cash, transaction_type='income', amount=Decimal('300.00'),
                               transaction_date=DAY, income_source=salary, description='December')
    for _ in range(2):  # two real, identical purchases on one day
        Transaction.objects.create(user=user, account=cash, transaction_type='expense', amount=Decimal('50.00'),
                                   transaction_date=DAY, category=food, description='Lunch')
    Transaction.objects.create(user=user, account=bank, transaction_type='expense', amount=Decimal('120.00'),
                               transaction_date=DAY, project_item=cement, description='Bags')
    AccountTransfer.objects.create(user=user, source_account=cash, destination_account=bank,
                                   amount=Decimal('75.00'), transaction_date=DAY, description='Top up')
    loan = lend_money(user=user, person_name='Rahim', amount=Decimal('200.00'), account=cash,
                      notes='for rent', transaction_date=DAY)
    record_settlement(loan=loan, amount=Decimal('80.00'), account=bank, settlement_date=DAY, notes='part')
    budget = MonthlyBudget.objects.create(user=user, year=2026, month=12, total_amount=Decimal('5000.00'))
    BudgetCategory.objects.create(budget=budget, category=food, allocated_amount=Decimal('2000.00'))
    RecurringExpense.objects.create(user=user, name='Rent', amount=Decimal('800.00'), start_date=DAY, due_day=5,
                                    category=food, preferred_account=bank)
    FinancialObligation.objects.create(user=user, name='Laptop', amount=Decimal('9000.00'), due_date=DAY,
                                       priority='high')
    return cash, bank


def upload(content, name='data.json'):
    return SimpleUploadedFile(name, content)


def do_import(client, content, *, dry_run, name='data.json'):
    response = client.post('/api/data/import/', {'file': upload(content, name), 'dry_run': 'false' if not dry_run else 'true'},
                           format='multipart')
    return response


def added(report):
    return {t: s['added'] for t, s in report['tables'].items() if s['added']}


@pytest.mark.django_db
class TestExport:
    def test_json_has_everything_and_round_trips_into_an_empty_account(self, api_client, user, other_user, rich):
        api_client.force_authenticate(user)
        res = api_client.get('/api/data/export/?fmt=json')
        assert res.status_code == 200
        assert res['Content-Disposition'].startswith('attachment; filename="finance-tracer-all-')

        api_client.force_authenticate(other_user)
        report = do_import(api_client, res.content, dry_run=False).data
        assert report['problem_count'] == 0
        assert balances(other_user) == balances(user)
        assert comparable(export_tables(other_user)) == comparable(export_tables(user))

    def test_csv_zip_round_trips_too(self, api_client, user, other_user, rich):
        api_client.force_authenticate(user)
        res = api_client.get('/api/data/export/?fmt=csv')
        assert res['Content-Type'] == 'application/zip'
        assert 'accounts.csv' in zipfile.ZipFile(io.BytesIO(res.content)).namelist()

        api_client.force_authenticate(other_user)
        assert do_import(api_client, res.content, dry_run=False, name='data.zip').data['problem_count'] == 0
        assert balances(other_user) == balances(user)
        assert comparable(export_tables(other_user)) == comparable(export_tables(user))

    def test_one_account_export_holds_only_that_account(self, api_client, user, rich):
        cash, _ = rich
        api_client.force_authenticate(user)
        doc = json.loads(api_client.get(f'/api/data/export/?fmt=json&account={cash.id}').content)
        tables = doc['tables']
        assert [a['name'] for a in tables['accounts']] == ['Cash']
        assert {t['account'] for t in tables['transactions']} == {'Cash'}
        assert len(tables['transfers']) == 1                   # Cash -> Bank touches Cash
        assert tables['loan_settlements'] == []                # the settlement was paid into Bank
        assert 'budgets' not in tables

        bank = FinancialAccount.objects.get(name='Bank')
        tables = json.loads(api_client.get(f'/api/data/export/?fmt=json&account={bank.id}').content)['tables']
        assert [p['name'] for p in tables['people']] == ['Rahim']
        assert [s['amount'] for s in tables['loan_settlements']] == ['80.00']
        assert [p['name'] for p in tables['projects']] == ['House']

    def test_cannot_export_someone_elses_or_a_removed_account(self, api_client, user, other_user, rich):
        cash, bank = rich
        api_client.force_authenticate(other_user)
        assert api_client.get(f'/api/data/export/?account={cash.id}').status_code == 404
        api_client.force_authenticate(user)
        api_client.delete(f'/api/accounts/{bank.id}/')
        assert api_client.get(f'/api/data/export/?account={bank.id}').status_code == 404
        tables = json.loads(api_client.get('/api/data/export/').content)['tables']
        assert [a['name'] for a in tables['accounts']] == ['Cash']
        assert all(t['account'] == 'Cash' for t in tables['transactions'])
        assert tables['transfers'] == []

    def test_csv_cells_that_look_like_formulas_are_escaped_and_restored(self, user, other_user):
        acct = FinancialAccount.objects.create(user=user, name='Cash')
        Transaction.objects.create(user=user, account=acct, transaction_type='expense', amount=Decimal('5.00'),
                                   transaction_date=DAY, description='=HYPERLINK("http://x")')
        archive = zipfile.ZipFile(io.BytesIO(dump_zip(export_tables(user))))
        assert "'=HYPERLINK" in archive.read('transactions.csv').decode('utf-8-sig')


@pytest.mark.django_db
class TestImport:
    def _export(self, client, user):
        client.force_authenticate(user)
        return client.get('/api/data/export/?fmt=json').content

    def test_importing_the_same_file_twice_adds_nothing(self, api_client, user, other_user, rich):
        content = self._export(api_client, user)
        api_client.force_authenticate(other_user)
        do_import(api_client, content, dry_run=False)
        before = comparable(export_tables(other_user))

        report = do_import(api_client, content, dry_run=False).data

        assert added(report) == {}
        assert report['tables']['transactions']['duplicates'] == 5
        assert comparable(export_tables(other_user)) == before

    def test_preview_changes_nothing(self, api_client, user, other_user, rich):
        content = self._export(api_client, user)
        api_client.force_authenticate(other_user)
        report = do_import(api_client, content, dry_run=True).data
        assert report['dry_run'] is True and report['tables']['transactions']['added'] == 5
        assert Transaction.objects.filter(user=other_user).count() == 0
        assert FinancialAccount.objects.filter(user=other_user).count() == 0
        # No flag at all is also a preview.
        res = api_client.post('/api/data/import/', {'file': upload(content)}, format='multipart')
        assert res.data['dry_run'] is True and Transaction.objects.filter(user=other_user).count() == 0

    def test_overlap_keeps_existing_data_and_reports_balance_change(self, api_client, user, other_user, rich):
        content = self._export(api_client, user)
        mine = FinancialAccount.objects.create(user=other_user, name='Cash', opening_balance=Decimal('10.00'))
        Transaction.objects.create(user=other_user, account=mine, transaction_type='income', amount=Decimal('300.00'),
                                   transaction_date=DAY, description='December')  # same as the file's income row
        api_client.force_authenticate(other_user)

        report = do_import(api_client, content, dry_run=False).data

        mine.refresh_from_db()
        assert mine.opening_balance == Decimal('10.00')       # matched by name, not overwritten
        assert report['tables']['accounts'] == {'added': 1, 'duplicates': 0, 'matched': 1, 'problems': 0}
        assert report['tables']['transactions']['duplicates'] == 1   # the shared income row
        change = next(c for c in report['balance_changes'] if c['account'] == 'Cash')
        assert change['before'] == '310.00' and change['after'] != change['before']
        assert FinancialAccount.objects.filter(user=other_user, name='Cash').count() == 1

    def test_single_transactions_csv_skips_bad_rows_and_keeps_the_rest(self, api_client, user):
        FinancialAccount.objects.create(user=user, name='Cash')
        csv_text = (
            'Account,Date,Type,Amount,Description\n'
            'Cash,2026-11-02,expense,40.00,Rickshaw\n'
            'Cash,2026-11-02,expense,40.00,Rickshaw\n'      # genuine repeat: both kept
            'Nowhere,2026-11-03,expense,10.00,x\n'          # unknown account
            'Cash,2026-11-04,expense,-5,y\n'                # negative amount
            'Cash,not-a-date,expense,5,z\n'
        ).encode()
        api_client.force_authenticate(user)

        report = do_import(api_client, csv_text, dry_run=False, name='old.csv').data

        assert report['tables']['transactions'] == {'added': 2, 'duplicates': 0, 'matched': 0, 'problems': 3}
        assert any('Nowhere' in p for p in report['problems'])
        assert Transaction.objects.filter(user=user).count() == 2
        # Importing it again: the two real rows are now recognised as already there.
        again = do_import(api_client, csv_text, dry_run=False, name='old.csv').data
        assert again['tables']['transactions']['duplicates'] == 2 and again['tables']['transactions']['added'] == 0

    def test_unreadable_files_are_rejected_without_writing(self, api_client, user):
        api_client.force_authenticate(user)
        for content in (b'{"hello": 1}', b'\x89PNG\r\n', b'name,amount\nx,1\n', b'PK\x03\x04broken'):
            res = do_import(api_client, content, dry_run=False)
            assert res.status_code == 400 and res.data['detail']
        assert api_client.post('/api/data/import/', {}, format='multipart').status_code == 400

    def test_import_needs_login(self, api_client):
        assert api_client.post('/api/data/import/', {'file': upload(b'{}')}, format='multipart').status_code == 401
        assert api_client.get('/api/data/export/').status_code == 401


@pytest.mark.django_db
def test_loan_from_before_tracking_stays_editable_after_import(auth_client, user):
    auth_client.post('/api/lending/loans/', {'person_name': 'Rahim', 'loan_type': 'lent', 'amount': '90.00'}, format='json')
    response = auth_client.get('/api/data/export/?fmt=json')
    content = b''.join(response.streaming_content) if response.streaming else response.content
    LoanRecord.objects.all().delete()
    assert do_import(auth_client, content, dry_run=False).status_code == 200
    assert LoanRecord.objects.get().before_tracking is True
