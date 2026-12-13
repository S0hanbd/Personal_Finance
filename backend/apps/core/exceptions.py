"""DRF exception handler that turns common domain errors into readable 4xx responses."""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler, set_rollback


def _validation_payload(exc: DjangoValidationError):
    if hasattr(exc, 'message_dict'):
        return exc.message_dict
    return {'detail': ' '.join(exc.messages)}


def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is not None:
        return response

    if isinstance(exc, (DjangoValidationError, ProtectedError, ValueError)):
        set_rollback()

    if isinstance(exc, DjangoValidationError):
        return Response(_validation_payload(exc), status=status.HTTP_400_BAD_REQUEST)
    if isinstance(exc, ProtectedError):
        return Response(
            {'detail': 'This item is still referenced by other records and cannot be deleted.'},
            status=status.HTTP_409_CONFLICT,
        )
    if isinstance(exc, ValueError):
        # Services raise ValueError for business-rule violations.
        return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    return None
