from rest_framework import serializers
from .models import FinancialObligation
from django.utils import timezone
from apps.accounts.models import FinancialAccount
from apps.core.fields import UserOwnedPrimaryKeyRelatedField
from apps.transactions.models import ExpenseCategory


class FinancialObligationSerializer(serializers.ModelSerializer):
    category = UserOwnedPrimaryKeyRelatedField(
        queryset=ExpenseCategory.objects.all(), required=False, allow_null=True
    )
    category_name = serializers.CharField(source='category.name', read_only=True)
    is_overdue = serializers.SerializerMethodField()

    class Meta:
        model = FinancialObligation
        fields = [
            'id',
            'name',
            'amount',
            'category',
            'category_name',
            'due_date',
            'priority',
            'description',
            'status',
            'is_overdue',
            'paid_transaction',
            'paid_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'paid_transaction', 'paid_at', 'created_at', 'updated_at']

    def get_is_overdue(self, obj) -> bool:
        return obj.status == 'pending' and obj.due_date < timezone.localdate()

    def validate_status(self, value):
        # 'paid' is set only by the pay action; 'overdue' is derived from due_date.
        if value not in ('pending', 'cancelled'):
            raise serializers.ValidationError("Status can only be set to pending or cancelled.")
        if self.instance is not None and self.instance.status == 'paid':
            raise serializers.ValidationError(
                "A paid item cannot change status. Delete its payment transaction first."
            )
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Overdue is computed at read time instead of being written on GET.
        if data['status'] == 'pending' and data['is_overdue']:
            data['status'] = 'overdue'
        return data

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value


class PayObligationSerializer(serializers.Serializer):
    account_id = serializers.IntegerField()
    payment_date = serializers.DateField(required=False)
    description = serializers.CharField(required=False, allow_blank=True, max_length=255)
    amount = serializers.DecimalField(max_digits=15, decimal_places=2, required=False)

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value

    def validate_account_id(self, value):
        user = self.context['request'].user
        if not FinancialAccount.objects.filter(id=value, user=user).exclude(status='removed').exists():
            raise serializers.ValidationError("Invalid account selected.")
        return value
