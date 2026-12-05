"""Require the verified barodaebi preview before any remote app tests."""
from pages_deploy import verify


def verify_remote(base, expected):
    return verify(base, expected, 'preview')
