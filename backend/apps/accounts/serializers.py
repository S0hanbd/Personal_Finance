from rest_framework import serializers
from .models import AccountChangeLog, FinancialAccount
from .services import account_balance


class FinancialAccountSerializer(serializers.ModelSerializer):
    # Computed from the ledger (see services.with_balances); never stored.
    current_balance = serializers.SerializerMethodField()

    class Meta:
        model = FinancialAccount
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')

    def validate_name(self, value):
        others = FinancialAccount.objects.filter(
            user=self.context['request'].user, name=value).exclude(status='removed')
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError('You already have an account with this name.')
        return value

    def validate_status(self, value):
        if value == 'removed':
            raise serializers.ValidationError('Use delete to remove an account.')
        return value

    def get_current_balance(self, obj) -> str:
        balance = getattr(obj, 'current_balance', None)
        if balance is None:
            balance = account_balance(obj)
        return f"{balance:.2f}"

    def update(self, instance, validated_data):
        instance = super().update(instance, validated_data)
        instance.current_balance = None  # opening_balance may have changed: recompute on output
        return instance


class AccountChangeLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountChangeLog
        fields = ('id', 'account_name', 'action', 'changes', 'created_at')
