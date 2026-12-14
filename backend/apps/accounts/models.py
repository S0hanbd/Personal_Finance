from django.conf import settings
from django.db import models
from apps.core.models import TimeStampedModel

ACCOUNT_TYPES = [
    ('cash', 'Cash'),
    ('bank', 'Bank'),
    ('mobile_banking', 'Mobile Banking'),
    ('other', 'Other'),
]

class FinancialAccount(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='accounts')
    name = models.CharField(max_length=100)
    account_type = models.CharField(max_length=20, choices=ACCOUNT_TYPES, default='cash')
    opening_balance = models.DecimalField(max_digits=15, decimal_places=2, default=0)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=[('active','Active'),('archived','Archived'),('removed','Removed')], default='active')

    class Meta:
        db_table = 'financial_accounts'
        constraints = [
            # A removed account keeps its row (history), but frees its name.
            models.UniqueConstraint(fields=['user', 'name'], condition=~models.Q(status='removed'),
                                    name='unique_live_account_name'),
        ]
        ordering = ['name']
        indexes = [models.Index(fields=['user', 'status'])]

    def __str__(self):
        return f"{self.name} ({self.user})"


class AccountChangeLog(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='account_changes')
    account = models.ForeignKey(FinancialAccount, on_delete=models.CASCADE, related_name='changes_log')
    account_name = models.CharField(max_length=100)  # name at the time of the change
    action = models.CharField(max_length=10, choices=[('edited', 'Edited'), ('removed', 'Removed')])
    changes = models.JSONField(default=dict)  # {field: [old, new]}

    class Meta:
        db_table = 'account_change_logs'
        ordering = ['-created_at', '-id']
