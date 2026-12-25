"""CLI script to securely create or promote an initial Admin user without hardcoding secrets."""

import argparse
from getpass import getpass
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.core.constants import ApprovalStatus, UserRole
from app.core.security import hash_password
from app.database.init_db import initialize_database
from app.database.session import SessionLocal, engine
from app.models.user import User


def main() -> None:
    parser = argparse.ArgumentParser(description="Create or promote an Admin user.")
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument("--name", default="System Administrator", help="Admin full name")
    parser.add_argument("--password", default=None, help="Admin password (prompted securely if omitted)")
    args = parser.parse_args()

    password = args.password or getpass("Enter Admin password (min 8 chars): ")
    if len(password) < 8:
        raise SystemExit("Error: Password must be at least 8 characters.")

    email = args.email.strip().lower()
    settings = get_settings()

    with SessionLocal() as db:
        initialize_database(db, target_engine=engine, settings=settings)
        user = db.query(User).filter(User.email == email).first()
        if user:
            user.role = UserRole.ADMIN
            user.approval_status = ApprovalStatus.APPROVED
            user.is_active = True
            user.hashed_password = hash_password(password)
            db.commit()
            print(f"Promoted existing user '{email}' to Admin.")
        else:
            user = User(
                full_name=args.name.strip(),
                email=email,
                hashed_password=hash_password(password),
                role=UserRole.ADMIN,
                approval_status=ApprovalStatus.APPROVED,
                is_active=True,
            )
            db.add(user)
            db.commit()
            print(f"Created Admin user '{email}'.")


if __name__ == "__main__":
    main()
