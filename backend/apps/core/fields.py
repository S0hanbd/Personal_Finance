"""Serializer helpers that scope related-object choices to the requesting user."""
from rest_framework import serializers


class UserOwnedPrimaryKeyRelatedField(serializers.PrimaryKeyRelatedField):
    """PrimaryKeyRelatedField whose queryset is filtered to `user=request.user`.

    `user_field` is the lookup path from the related model to its owner.
    """

    def __init__(self, user_field='user', **kwargs):
        self.user_field = user_field
        super().__init__(**kwargs)

    def get_queryset(self):
        qs = super().get_queryset()
        request = self.context.get('request')
        if request is None or not request.user.is_authenticated:
            return qs.none()
        return qs.filter(**{self.user_field: request.user})
