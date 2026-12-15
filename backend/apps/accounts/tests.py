import pytest
from apps.accounts.services import account_balance
from django.urls import reverse
from decimal import Decimal
from .models import FinancialAccount


@pytest.mark.django_db
class TestAccounts:
    def test_create_account_sets_current_balance(self, auth_client):
        url = reverse('account-list')
        response = auth_client.post(url, {'name': 'Cash', 'account_type': 'cash', 'opening_balance': '2500.00'})
        assert response.status_code == 201
        assert response.data['current_balance'] == '2500.00'

    def test_list_returns_only_own_accounts(self, auth_client, user, other_user):
        FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('1000.00'))
        FinancialAccount.objects.create(user=other_user, name='Other Cash', opening_balance=Decimal('5000.00'))
        response = auth_client.get(reverse('account-list'))
        assert response.status_code == 200
        assert len(response.data['results']) == 1
        assert response.data['results'][0]['name'] == 'Cash'


@pytest.mark.django_db
class TestAccountRegressions:
    def test_editing_opening_balance_shifts_current_balance(self, auth_client, user):
        acc = FinancialAccount.objects.create(
            user=user, name='Cash', opening_balance=Decimal('1000.00'))
        auth_client.post('/api/transactions/', {'account': acc.id, 'transaction_type': 'income',
                                                'amount': '250.50', 'transaction_date': '2026-12-01'})
        res = auth_client.patch(f'/api/accounts/{acc.id}/', {'opening_balance': '900.00'})
        assert res.status_code == 200
        assert res.data['current_balance'] == '1150.50'
        auth_client.patch(f'/api/accounts/{acc.id}/', {'name': 'Wallet'})
        assert account_balance(acc) == Decimal('1150.50')

    def test_balance_is_opening_plus_ledger_plus_transfers(self, auth_client, user):
        cash = FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('100.00'))
        bank = FinancialAccount.objects.create(user=user, name='Bank', opening_balance=Decimal('0.00'))
        for tx_type, amount in (('income', '50.25'), ('expense', '20.10')):
            auth_client.post('/api/transactions/', {'account': cash.id, 'transaction_type': tx_type,
                                                    'amount': amount, 'transaction_date': '2026-12-01'})
        auth_client.post('/api/transactions/transfers/', {
            'source_account': cash.id, 'destination_account': bank.id,
            'amount': '30.00', 'transaction_date': '2026-12-01'})
        rows = {r['name']: r['current_balance'] for r in auth_client.get('/api/accounts/').data['results']}
        assert rows == {'Cash': '100.15', 'Bank': '30.00'}

    def test_removing_account_keeps_ledger_and_logs_it(self, auth_client, user):
        cash = FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('100'))
        bank = FinancialAccount.objects.create(user=user, name='Bank')
        auth_client.post('/api/transactions/transfers/', {
            'source_account': cash.id, 'destination_account': bank.id,
            'amount': '30.00', 'transaction_date': '2026-12-01'})

        assert auth_client.delete(f'/api/accounts/{cash.id}/').status_code == 204

        rows = {r['name']: r['current_balance'] for r in auth_client.get('/api/accounts/').data['results']}
        assert rows == {'Bank': '30.00'}
        log = auth_client.get('/api/accounts/history/').data[0]
        assert (log['action'], log['account_name'], log['changes']) == (
            'removed', 'Cash', {'balance': ['70.00', None]})
        res = auth_client.post('/api/transactions/', {
            'account': cash.id, 'transaction_type': 'expense',
            'amount': '1.00', 'transaction_date': '2026-12-01'})
        assert res.status_code == 400
        assert auth_client.post('/api/accounts/', {'name': 'Cash'}).status_code == 201

    def test_edits_are_logged_once_and_private(self, auth_client, user, other_user):
        acc = FinancialAccount.objects.create(user=user, name='Cash')
        FinancialAccount.objects.create(user=user, name='Bank')
        auth_client.patch(f'/api/accounts/{acc.id}/', {'name': 'Wallet', 'opening_balance': '5'})
        auth_client.patch(f'/api/accounts/{acc.id}/', {'name': 'Wallet'})  # no change
        assert auth_client.patch(f'/api/accounts/{acc.id}/', {'name': 'Bank'}).status_code == 400
        assert auth_client.patch(f'/api/accounts/{acc.id}/', {'status': 'removed'}).status_code == 400

        logs = auth_client.get('/api/accounts/history/').data
        assert [(row['account_name'], row['changes']) for row in logs] == [
            ('Cash', {'name': ['Cash', 'Wallet'], 'opening_balance': ['0.00', '5.00']})]
        auth_client.force_authenticate(other_user)
        assert auth_client.get('/api/accounts/history/').data == []
        assert auth_client.delete(f'/api/accounts/{acc.id}/').status_code == 404


@pytest.mark.django_db
class TestReconcile:
    def _setup(self, user):
        from apps.transactions.models import ExpenseCategory
        acc = FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('1000.00'))
        return acc, ExpenseCategory.objects.create(user=user, name='Rickshaw')

    def test_items_plus_unaccounted_close_the_gap(self, auth_client, user):
        acc, cat = self._setup(user)
        res = auth_client.post(f'/api/accounts/{acc.id}/reconcile/', {
            'counted': '700.00', 'items': [{'category': cat.id, 'amount': '120.00', 'note': 'To office'}]}, format='json')
        assert res.status_code == 200
        assert cat.transaction_set.get().description == 'To office'
        assert res.data['unaccounted'] == '180.00'
        assert account_balance(acc) == Decimal('700.00')

    def test_more_money_than_recorded_is_rejected(self, auth_client, user):
        acc, _ = self._setup(user)
        res = auth_client.post(f'/api/accounts/{acc.id}/reconcile/', {'counted': '1200.00', 'items': []}, format='json')
        assert res.status_code == 400
        assert account_balance(acc) == Decimal('1000.00')

    def test_items_over_gap_rejected_and_nothing_saved(self, auth_client, user):
        acc, cat = self._setup(user)
        res = auth_client.post(f'/api/accounts/{acc.id}/reconcile/', {
            'counted': '900.00', 'items': [{'category': cat.id, 'amount': '150.00'}]}, format='json')
        assert res.status_code == 400
        assert account_balance(acc) == Decimal('1000.00')

    def test_other_users_category_rejected(self, auth_client, user, other_user):
        from apps.transactions.models import ExpenseCategory
        acc, _ = self._setup(user)
        foreign = ExpenseCategory.objects.create(user=other_user, name='X')
        res = auth_client.post(f'/api/accounts/{acc.id}/reconcile/', {
            'counted': '900.00', 'items': [{'category': foreign.id, 'amount': '10.00'}]}, format='json')
        assert res.status_code == 400
        assert account_balance(acc) == Decimal('1000.00')
