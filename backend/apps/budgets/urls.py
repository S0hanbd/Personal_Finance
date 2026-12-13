from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    MonthlyBudgetViewSet,
    PlannedPurchaseViewSet,
)

router = DefaultRouter()
router.register(r'monthly', MonthlyBudgetViewSet, basename='monthly-budget')
router.register(r'planned-purchases', PlannedPurchaseViewSet, basename='planned-purchase')

urlpatterns = [
    path('', include(router.urls)),
]
