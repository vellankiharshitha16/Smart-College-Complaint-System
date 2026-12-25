"""Legacy prototype placeholder.

Hardcoded SMTP credentials were removed for security.
OTP email sending is disabled in favor of JWT authentication in backend/.
"""

import secrets


def generate_otp() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def send_otp(*args, **kwargs) -> bool:
    return False
