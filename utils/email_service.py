"""Legacy prototype placeholder.

Hardcoded SMTP credentials were removed for security.
Email notifications are disabled until a secure, configurable email service is enabled.
"""

import os


def send_email(*args, **kwargs):
    if os.getenv("ENABLE_EMAIL_NOTIFICATIONS", "false").lower() != "true":
        return False
    raise NotImplementedError("Secure email notifications are not enabled in this backend version.")
