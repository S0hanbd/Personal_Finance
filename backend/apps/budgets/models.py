from django.conf import settings
from django.db import models
from apps.core.models import TimeStampedModel
from apps.transactions.models import ExpenseCategory


class MonthlyBudget(TimeStampedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='monthly_budgets'
    )
    year = models.PositiveSmallIntegerField()
    month = models.PositiveSmallIntegerField()  # 1 to 12
    total_amount = models.DecimalField(max_digits=15, decimal_places=2)
    notes = models.TextField(blank=True)

    class Meta:
        db_table = 'monthly_budgets'
        ordering = ['-year', '-month']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'year', 'month'],
                name='unique_user_monthly_budget'
            )
        ]

    def __str__(self):
        return f"{self.user} - {self.year}/{self.month:02d}: {self.total_amount}"


class BudgetCategory(TimeStampedModel):
    budget = models.ForeignKey(
        MonthlyBudget,
        on_delete=models.CASCADE,
        related_name='category_allocations'
    )
    category = models.ForeignKey(
        ExpenseCategory,
        on_delete=models.CASCADE,
        related_name='budget_allocations'
    )
    allocated_amount = models.DecimalField(max_digits=15, decimal_places=2)

    class Meta:
        db_table = 'budget_categories'
        ordering = ['category__name']
        constraints = [
            models.UniqueConstraint(
                fields=['budget', 'category'],
                name='unique_budget_category_allocation'
            )
        ]

    def __str__(self):
        return f"{self.budget} - {self.category.name}: {self.allocated_amount}"
