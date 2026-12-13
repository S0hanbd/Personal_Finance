from rest_framework import serializers
from .models import FinancialAccount
from .services import account_balance


class FinancialAccountSerializer(serializers.ModelSerializer):
    # Computed from the ledger (see services.with_balances); never stored.
    current_balance = serializers.SerializerMethodField()

    class Meta:
        model = FinancialAccount
        fields = '__all__'
        read_only_fields = ('id', 'user', 'created_at', 'updated_at')

    def get_current_balance(self, obj) -> str:
        balance = getattr(obj, 'current_balance', None)
        if balance is None:
            balance = account_balance(obj)
        return f"{balance:.2f}"

    def update(self, instance, validated_data):
        instance = super().update(instance, validated_data)
        instance.current_balance = None  # opening_balance may have changed: recompute on output
        return instance
