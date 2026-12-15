"""The one description of an export: which tables exist and which columns each has.

Every format (JSON, CSV zip, single CSV) maps to `{table: [row, ...]}` where a row is a dict of
these columns and every value is a string or None. Rows refer to each other by name, never by
database id, so a file can be imported into any database.
"""

FORMAT_NAME = 'finance-tracer-export'
VERSION = 1

COLUMNS = {
    'accounts': ['name', 'account_type', 'opening_balance', 'description', 'status'],
    'categories': ['name', 'description', 'status'],
    'income_sources': ['name', 'description', 'status'],
    'projects': ['name', 'description', 'status', 'start_date', 'end_date'],
    'project_items': ['project', 'name', 'estimated_amount', 'notes', 'order'],
    'transactions': [
        'account', 'transaction_type', 'amount', 'transaction_date', 'description',
        'category', 'income_source', 'project', 'project_item',
    ],
    'transfers': ['source_account', 'destination_account', 'amount', 'transaction_date', 'description'],
    'people': ['name', 'phone', 'email', 'notes'],
    # `ref` only links loan_settlements to loans inside one file.
    'loans': ['ref', 'person', 'loan_type', 'initial_amount', 'remaining_amount', 'due_date', 'status', 'notes',
              'before_tracking'],
    'loan_settlements': ['loan_ref', 'account', 'amount', 'settlement_date', 'notes'],
    'budgets': ['year', 'month', 'total_amount', 'notes'],
    'budget_allocations': ['year', 'month', 'category', 'allocated_amount'],
    'recurring_bills': [
        'name', 'category', 'amount', 'frequency', 'start_date', 'due_day',
        'preferred_account', 'description', 'status',
    ],
    'upcoming_payments': ['name', 'amount', 'category', 'due_date', 'priority', 'description', 'status'],
}
TABLES = list(COLUMNS)

# Hand-made single CSVs often use short headers.
HEADER_ALIASES = {'date': 'transaction_date', 'type': 'transaction_type', 'account_name': 'account'}
