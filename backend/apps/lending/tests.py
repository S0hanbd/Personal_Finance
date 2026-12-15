from datetime import date
from decimal import Decimal
from apps.accounts.services import account_balance
import pytest
from apps.accounts.models import FinancialAccount
from apps.lending.models import Person, LoanSettlement
from apps.transactions.models import Transaction
from apps.lending.services import lend_money, borrow_money, record_settlement, with_loan_totals


@pytest.fixture
def lending_setup(db, user, auth_client):
    account = FinancialAccount.objects.create(
        user=user,
        name='Main Bank',
        account_type='bank',
        opening_balance=Decimal('50000.00'),
    )
    return {'user': user, 'client': auth_client, 'account': account}


@pytest.mark.django_db
class TestLendingServices:
    def test_lend_money_creates_loan_and_deducts_balance(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = lend_money(
            user=user,
            person_name='Rahim',
            amount=Decimal('5000.00'),
            account=account,
            notes='Emergency loan',
        )

        assert loan.loan_type == 'lent'
        assert loan.remaining_amount == Decimal('5000.00')
        assert loan.status == 'active'

        person = with_loan_totals(Person.objects.filter(name='Rahim')).get()
        assert person.total_lent == Decimal('5000.00')

        account.refresh_from_db()
        assert account_balance(account) == Decimal('45000.00')

        # The disbursement is not a repayment, so it is not recorded as a settlement.
        assert LoanSettlement.objects.filter(loan=loan).count() == 0

    def test_borrow_money_creates_loan_and_adds_balance(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = borrow_money(
            user=user,
            person_name='Karim',
            amount=Decimal('3000.00'),
            account=account,
            notes='Personal loan',
        )

        assert loan.loan_type == 'borrowed'
        assert loan.remaining_amount == Decimal('3000.00')

        person = with_loan_totals(Person.objects.filter(name='Karim')).get()
        assert person.total_borrowed == Decimal('3000.00')

        account.refresh_from_db()
        assert account_balance(account) == Decimal('53000.00')

    def test_partial_settlement_reduces_remaining(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = lend_money(
            user=user,
            person_name='Rahim',
            amount=Decimal('5000.00'),
            account=account,
        )

        settlement = record_settlement(
            loan=loan,
            amount=Decimal('2000.00'),
            account=account,
            settlement_date=date(2026, 11, 15),
        )

        assert settlement.amount == Decimal('2000.00')
        loan.refresh_from_db()
        assert loan.remaining_amount == Decimal('3000.00')
        assert loan.status == 'active'

    def test_full_settlement_auto_sets_status(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = lend_money(
            user=user,
            person_name='Rahim',
            amount=Decimal('5000.00'),
            account=account,
        )

        record_settlement(
            loan=loan,
            amount=Decimal('5000.00'),
            account=account,
            settlement_date=date(2026, 11, 15),
        )

        loan.refresh_from_db()
        assert loan.remaining_amount == Decimal('0.00')
        assert loan.status == 'settled'

    def test_cannot_over_settle(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = lend_money(
            user=user,
            person_name='Rahim',
            amount=Decimal('5000.00'),
            account=account,
        )

        with pytest.raises(ValueError, match='exceeds remaining'):
            record_settlement(
                loan=loan,
                amount=Decimal('6000.00'),
                account=account,
                settlement_date=date(2026, 11, 15),
            )

    def test_cannot_settle_already_settled_loan(self, lending_setup):
        user = lending_setup['user']
        account = lending_setup['account']

        loan = lend_money(
            user=user,
            person_name='Rahim',
            amount=Decimal('5000.00'),
            account=account,
        )

        record_settlement(
            loan=loan,
            amount=Decimal('5000.00'),
            account=account,
            settlement_date=date(2026, 11, 15),
        )

        with pytest.raises(ValueError, match='already settled'):
            record_settlement(
                loan=loan,
                amount=Decimal('1000.00'),
                account=account,
                settlement_date=date(2026, 11, 16),
            )


@pytest.mark.django_db
class TestLendingAPI:
    def test_lend_money_api(self, lending_setup):
        client = lending_setup['client']
        account = lending_setup['account']

        res = client.post('/api/lending/loans/lend/', {
            'person_name': 'Rahim',
            'amount': '5000.00',
            'account_id': account.id,
            'notes': 'Via API',
        })
        assert res.status_code == 201
        assert res.data['loan_type'] == 'lent'
        assert res.data['remaining_amount'] == '5000.00'

        account.refresh_from_db()
        assert account_balance(account) == Decimal('45000.00')

    def test_borrow_money_api(self, lending_setup):
        client = lending_setup['client']
        account = lending_setup['account']

        res = client.post('/api/lending/loans/borrow/', {
            'person_name': 'Karim',
            'amount': '3000.00',
            'account_id': account.id,
        })
        assert res.status_code == 201
        assert res.data['loan_type'] == 'borrowed'

        account.refresh_from_db()
        assert account_balance(account) == Decimal('53000.00')

    def test_settle_loan_api(self, lending_setup):
        client = lending_setup['client']
        account = lending_setup['account']

        lend_res = client.post('/api/lending/loans/lend/', {
            'person_name': 'Rahim',
            'amount': '5000.00',
            'account_id': account.id,
        })
        loan_id = lend_res.data['id']

        settle_res = client.post(f'/api/lending/loans/{loan_id}/settle/', {
            'amount': '2000.00',
            'account_id': account.id,
        })
        assert settle_res.status_code == 201
        assert settle_res.data['amount'] == '2000.00'

    def test_summary_api(self, lending_setup):
        client = lending_setup['client']
        account = lending_setup['account']

        client.post('/api/lending/loans/lend/', {
            'person_name': 'Rahim',
            'amount': '5000.00',
            'account_id': account.id,
        })
        client.post('/api/lending/loans/borrow/', {
            'person_name': 'Karim',
            'amount': '3000.00',
            'account_id': account.id,
        })

        res = client.get('/api/lending/people/summary/')
        assert res.status_code == 200
        assert res.data['total_lent'] == '5000.00'
        assert res.data['total_borrowed'] == '3000.00'
        assert res.data['net_position'] == '2000.00'

        # Totals are what is still outstanding: settlements reduce them.
        loan_id = next(r['id'] for r in client.get('/api/lending/loans/').data['results'] if r['loan_type'] == 'lent')
        client.post(f'/api/lending/loans/{loan_id}/settle/', {'amount': '1500.00', 'account_id': account.id})
        assert client.get('/api/lending/people/summary/').data['total_lent'] == '3500.00'
        people = {p['name']: p for p in client.get('/api/lending/people/').data['results']}
        assert people['Rahim']['total_lent'] == '3500.00'
        assert people['Karim']['total_borrowed'] == '3000.00'

    def test_people_list_api(self, lending_setup):
        client = lending_setup['client']
        account = lending_setup['account']

        client.post('/api/lending/loans/lend/', {
            'person_name': 'Rahim',
            'amount': '5000.00',
            'account_id': account.id,
        })

        res = client.get('/api/lending/people/')
        assert res.status_code == 200
        assert res.data['count'] == 1
        assert res.data['results'][0]['name'] == 'Rahim'

    def test_list_returns_only_own_people(self, lending_setup, other_user):
        """User A should not see User B's people."""
        from .models import Person
        client = lending_setup['client']
        account = lending_setup['account']
        client.post('/api/lending/loans/lend/', {
            'person_name': 'Rahim',
            'amount': '5000.00',
            'account_id': account.id,
        })
        Person.objects.create(user=other_user, name='Other Person')
        res = client.get('/api/lending/people/')
        assert res.status_code == 200
        assert res.data['count'] == 1
        assert res.data['results'][0]['name'] == 'Rahim'



@pytest.mark.django_db
class TestLendingRegressions:
    def test_person_is_matched_by_name_not_just_user(self, lending_setup):
        user, account = lending_setup['user'], lending_setup['account']
        a = lend_money(user=user, person_name='Rahim', amount=Decimal('10'), account=account)
        b = lend_money(user=user, person_name='Karim', amount=Decimal('20'), account=account)
        c = borrow_money(user=user, person_name='  rahim ', amount=Decimal('5'), account=account)
        assert a.person_id != b.person_id
        assert a.person_id == c.person_id
        assert Person.objects.filter(user=user).count() == 2

    def test_transaction_dated_when_money_moved_not_due_date(self, lending_setup):
        from django.utils import timezone
        from apps.transactions.models import Transaction
        user, account = lending_setup['user'], lending_setup['account']
        lend_money(user=user, person_name='A', amount=Decimal('10'), account=account, due_date=date(2030, 1, 1))
        assert Transaction.objects.get(transaction_type='lending').transaction_date == timezone.localdate()
        borrow_money(user=user, person_name='B', amount=Decimal('10'), account=account,
                     due_date=date(2030, 1, 1), transaction_date=date(2026, 11, 2))
        assert Transaction.objects.get(transaction_type='borrowing').transaction_date == date(2026, 11, 2)

    def test_loans_cannot_be_edited_directly(self, lending_setup):
        user, account, client = lending_setup['user'], lending_setup['account'], lending_setup['client']
        loan = lend_money(user=user, person_name='A', amount=Decimal('10'), account=account)
        assert client.patch(f'/api/lending/loans/{loan.id}/', {'status': 'settled'}).status_code == 405
        assert client.delete(f'/api/lending/loans/{loan.id}/').status_code == 405

    @pytest.mark.parametrize('verb, total', [('lend', 'total_lent'), ('borrow', 'total_borrowed')])
    def test_loan_from_before_tracking_moves_no_money(self, lending_setup, verb, total):
        client, account = lending_setup['client'], lending_setup['account']
        res = client.post(f'/api/lending/loans/{verb}/', {
            'person_name': 'Rahim', 'amount': '500.00', 'already_happened': True}, format='json')
        assert res.status_code == 201
        assert Transaction.objects.count() == 0
        assert account_balance(account) == Decimal('50000.00')
        assert client.get('/api/lending/people/summary/').data[total] == '500.00'

        # Settling it later is real money, so that does move the balance.
        settled = client.post(f"/api/lending/loans/{res.data['id']}/settle/", {
            'amount': '500.00', 'account_id': account.id}, format='json')
        assert settled.status_code == 201
        assert account_balance(account) == Decimal('50500.00' if verb == 'lend' else '49500.00')

    def test_account_is_still_required_for_a_new_loan(self, lending_setup):
        res = lending_setup['client'].post('/api/lending/loans/lend/', {
            'person_name': 'Rahim', 'amount': '500.00'}, format='json')
        assert res.status_code == 400
        assert 'account_id' in res.data
