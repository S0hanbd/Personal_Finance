from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import MonthlyBudgetViewSet

router = DefaultRouter()
router.register(r'monthly', MonthlyBudgetViewSet, basename='monthly-budget')

urlpatterns = [
    path('', include(router.urls)),
]
