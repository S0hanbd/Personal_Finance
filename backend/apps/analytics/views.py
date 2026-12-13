from datetime import date

from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .services import (
    get_monthly_income_expense,
    get_spending_by_category,
    get_spending_trends,
    get_account_balance_history,
    get_top_categories,
    get_budget_vs_actual,
)


class AnalyticsViewSet(viewsets.ViewSet):
    """Analytics endpoints — each action returns pre-aggregated chart data."""

    permission_classes = [permissions.IsAuthenticated]

    def _get_dates(self, request):
        """Extract start_date and end_date from query params (400 on bad input)."""
        dates = []
        for name in ('start_date', 'end_date'):
            raw = request.query_params.get(name)
            try:
                dates.append(date.fromisoformat(raw) if raw else None)
            except ValueError:
                raise ValidationError({name: 'Invalid date. Use YYYY-MM-DD.'})
        return tuple(dates)

    def _get_int(self, request, name, default=None, min_value=None, max_value=None):
        raw = request.query_params.get(name)
        if raw in (None, ''):
            return default
        try:
            value = int(raw)
        except ValueError:
            raise ValidationError({name: 'Must be a whole number.'})
        if (min_value is not None and value < min_value) or (max_value is not None and value > max_value):
            raise ValidationError({name: f'Must be between {min_value} and {max_value}.'})
        return value

    @action(detail=False, methods=['get'])
    def monthly_trend(self, request):
        """Monthly income vs expense totals."""
        start_date, end_date = self._get_dates(request)
        data = get_monthly_income_expense(
            request.user,
            start_date=start_date,
            end_date=end_date,
        )
        return Response(data)

    @action(detail=False, methods=['get'])
    def category_breakdown(self, request):
        """Expense totals grouped by category."""
        start_date, end_date = self._get_dates(request)
        data = get_spending_by_category(
            request.user,
            start_date=start_date,
            end_date=end_date,
        )
        return Response(data)

    @action(detail=False, methods=['get'])
    def spending_trends(self, request):
        """Daily or weekly spending trends."""
        start_date, end_date = self._get_dates(request)
        granularity = request.query_params.get('granularity')
        data = get_spending_trends(
            request.user,
            start_date=start_date,
            end_date=end_date,
            granularity=granularity,
        )
        return Response(data)

    @action(detail=False, methods=['get'])
    def balance_history(self, request):
        """Daily balance snapshots per account."""
        start_date, end_date = self._get_dates(request)
        data = get_account_balance_history(
            request.user,
            start_date=start_date,
            end_date=end_date,
        )
        return Response(data)

    @action(detail=False, methods=['get'])
    def top_categories(self, request):
        """Top N categories by total spend."""
        start_date, end_date = self._get_dates(request)
        limit = self._get_int(request, 'limit', default=10, min_value=1, max_value=100)
        data = get_top_categories(
            request.user,
            start_date=start_date,
            end_date=end_date,
            limit=limit,
        )
        return Response(data)

    @action(detail=False, methods=['get'])
    def budget_vs_actual(self, request):
        """Budget allocations vs actual spending per category."""
        year = self._get_int(request, 'year', min_value=1900, max_value=9999)
        month = self._get_int(request, 'month', min_value=1, max_value=12)
        data = get_budget_vs_actual(
            request.user,
            year=year,
            month=month,
        )
        return Response(data)

