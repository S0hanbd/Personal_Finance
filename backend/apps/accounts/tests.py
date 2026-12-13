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

    def test_deleting_account_with_transactions_is_409(self, auth_client, user):
        acc = FinancialAccount.objects.create(user=user, name='Cash', opening_balance=Decimal('100'))
        auth_client.post('/api/transactions/', {'account': acc.id, 'transaction_type': 'expense',
                                                'amount': '10.00', 'transaction_date': '2026-12-01'})
        res = auth_client.delete(f'/api/accounts/{acc.id}/')
        assert res.status_code == 409
        assert 'Archive' in res.data['detail']
        empty = FinancialAccount.objects.create(user=user, name='Empty')
        assert auth_client.delete(f'/api/accounts/{empty.id}/').status_code == 204
