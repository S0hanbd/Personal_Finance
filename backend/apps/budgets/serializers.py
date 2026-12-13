from decimal import Decimal
from django.db import transaction
from rest_framework import serializers
from apps.core.fields import UserOwnedPrimaryKeyRelatedField
from apps.transactions.models import ExpenseCategory
from .models import MonthlyBudget, BudgetCategory, PlannedPurchase


class BudgetCategorySerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)

    class Meta:
        model = BudgetCategory
        fields = ['id', 'category', 'category_name', 'allocated_amount']


class BudgetCategoryInputSerializer(serializers.Serializer):
    category_id = serializers.IntegerField()
    allocated_amount = serializers.DecimalField(max_digits=15, decimal_places=2, min_value=Decimal('0.00'))


class MonthlyBudgetSerializer(serializers.ModelSerializer):
    category_allocations = BudgetCategorySerializer(many=True, read_only=True)
    allocations = BudgetCategoryInputSerializer(many=True, write_only=True, required=False)

    class Meta:
        model = MonthlyBudget
        fields = [
            'id',
            'year',
            'month',
            'total_amount',
            'notes',
            'category_allocations',
            'allocations',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_month(self, value):
        if not (1 <= value <= 12):
            raise serializers.ValidationError("Month must be between 1 and 12.")
        return value

    def validate_allocations(self, value):
        user = self.context['request'].user
        cat_ids = [item['category_id'] for item in value]
        if len(cat_ids) != len(set(cat_ids)):
            raise serializers.ValidationError("Each category can only be allocated once.")
        owned = set(ExpenseCategory.objects.filter(user=user, id__in=cat_ids).values_list('id', flat=True))
        missing = [cid for cid in cat_ids if cid not in owned]
        if missing:
            raise serializers.ValidationError(f"Unknown category id(s): {missing}.")
        return value

    @staticmethod
    def _replace_allocations(budget, allocations_data):
        """Make the budget's allocations exactly match `allocations_data`."""
        wanted = {item['category_id']: item['allocated_amount'] for item in allocations_data}
        budget.category_allocations.exclude(category_id__in=wanted).delete()
        for cat_id, amt in wanted.items():
            BudgetCategory.objects.update_or_create(
                budget=budget, category_id=cat_id, defaults={'allocated_amount': amt},
            )

    @transaction.atomic
    def create(self, validated_data):
        allocations_data = validated_data.pop('allocations', None)
        user = self.context['request'].user
        budget, _ = MonthlyBudget.objects.update_or_create(
            user=user,
            year=validated_data['year'],
            month=validated_data['month'],
            defaults={
                'total_amount': validated_data['total_amount'],
                'notes': validated_data.get('notes', ''),
            }
        )
        if allocations_data is not None:
            self._replace_allocations(budget, allocations_data)
        return budget

    @transaction.atomic
    def update(self, instance, validated_data):
        allocations_data = validated_data.pop('allocations', None)
        instance.total_amount = validated_data.get('total_amount', instance.total_amount)
        instance.notes = validated_data.get('notes', instance.notes)
        instance.save(update_fields=['total_amount', 'notes', 'updated_at'])
        if allocations_data is not None:
            self._replace_allocations(instance, allocations_data)
        return instance


PLANNED_EDITABLE_STATUSES = ('planned', 'saving', 'ready', 'cancelled')


class PlannedPurchaseSerializer(serializers.ModelSerializer):
    category = UserOwnedPrimaryKeyRelatedField(
        queryset=ExpenseCategory.objects.all(), required=False, allow_null=True
    )
    category_name = serializers.CharField(source='category.name', read_only=True)
    purchased_transaction_id = serializers.IntegerField(source='purchased_transaction.id', read_only=True)

    class Meta:
        model = PlannedPurchase
        fields = [
            'id',
            'name',
            'estimated_amount',
            'target_date',
            'category',
            'category_name',
            'priority',
            'status',
            'notes',
            'purchased_transaction_id',
            'purchased_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'purchased_transaction_id', 'purchased_at', 'created_at', 'updated_at']

    def validate_status(self, value):
        # 'purchased' is set only by the purchase action, which records the expense.
        if value not in PLANNED_EDITABLE_STATUSES:
            raise serializers.ValidationError("Use the purchase action to mark an item as purchased.")
        if self.instance is not None and self.instance.status == 'purchased':
            raise serializers.ValidationError(
                "A purchased item cannot change status. Delete its expense transaction first."
            )
        return value


class SettlePlannedPurchaseSerializer(serializers.Serializer):
    account_id = serializers.IntegerField(required=True)
    actual_amount = serializers.DecimalField(
        max_digits=15,
        decimal_places=2,
        min_value=Decimal('0.01'),
        required=False
    )
    payment_date = serializers.DateField(required=False)
    description = serializers.CharField(required=False, allow_blank=True)
