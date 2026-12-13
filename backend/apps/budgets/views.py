from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import MonthlyBudget
from .serializers import MonthlyBudgetSerializer
from .services import calculate_budget_performance


class MonthlyBudgetViewSet(viewsets.ModelViewSet):
    serializer_class = MonthlyBudgetSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return MonthlyBudget.objects.filter(
            user=self.request.user
        ).prefetch_related('category_allocations__category')

    @action(detail=False, methods=['get'], url_path='performance')
    def performance(self, request):
        today = timezone.localdate()
        try:
            year = int(request.query_params.get('year', today.year))
            month = int(request.query_params.get('month', today.month))
            if not 1 <= month <= 12:
                raise ValueError
        except (ValueError, TypeError):
            return Response(
                {'error': 'Invalid year or month parameter.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        data = calculate_budget_performance(request.user, year, month)
        return Response(data)
