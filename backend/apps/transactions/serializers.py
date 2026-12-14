from rest_framework import serializers
from apps.accounts.models import FinancialAccount
from apps.core.fields import UserOwnedPrimaryKeyRelatedField
from apps.projects.models import ProjectItem
from .models import Transaction, IncomeSource, ExpenseCategory, AccountTransfer
from .services import USER_EDITABLE_TYPES


class IncomeSourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = IncomeSource
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')


class ExpenseCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpenseCategory
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')


class TransactionSerializer(serializers.ModelSerializer):
    account = UserOwnedPrimaryKeyRelatedField(queryset=FinancialAccount.objects.exclude(status='removed'))
    category = UserOwnedPrimaryKeyRelatedField(
        queryset=ExpenseCategory.objects.all(), required=False, allow_null=True
    )
    income_source = UserOwnedPrimaryKeyRelatedField(
        queryset=IncomeSource.objects.all(), required=False, allow_null=True
    )
    project_item = UserOwnedPrimaryKeyRelatedField(
        user_field='project__user', queryset=ProjectItem.objects.all(),
        required=False, allow_null=True,
    )
    account_name = serializers.CharField(source='account.name', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    income_source_name = serializers.CharField(source='income_source.name', read_only=True)
    project_item_name = serializers.CharField(
        source='project_item.name', read_only=True, default=None
    )

    class Meta:
        model = Transaction
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be strictly positive.")
        return value

    def validate_transaction_type(self, value):
        # Loans and transfers have dedicated endpoints that keep their records in sync.
        if value not in USER_EDITABLE_TYPES:
            raise serializers.ValidationError(
                "Only income and expense can be recorded here. "
                "Use Transfers or People for other movements."
            )
        return value


class AccountTransferSerializer(serializers.ModelSerializer):
    source_account = UserOwnedPrimaryKeyRelatedField(queryset=FinancialAccount.objects.exclude(status='removed'))
    destination_account = UserOwnedPrimaryKeyRelatedField(queryset=FinancialAccount.objects.exclude(status='removed'))
    source_account_name = serializers.CharField(source='source_account.name', read_only=True)
    destination_account_name = serializers.CharField(source='destination_account.name', read_only=True)

    class Meta:
        model = AccountTransfer
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Transfer amount must be strictly positive.")
        return value

    def validate(self, attrs):
        source = attrs.get('source_account') or (self.instance and self.instance.source_account)
        dest = attrs.get('destination_account') or (self.instance and self.instance.destination_account)
        if source and dest and source == dest:
            raise serializers.ValidationError(
                {"destination_account": "Source and destination accounts must be different."}
            )
        return attrs
