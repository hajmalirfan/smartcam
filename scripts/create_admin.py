"""Create or update an administrator account.

Usage (from the project root):

    python scripts/create_admin.py --email admin@example.com --password "..." --name "Admin"

The same values can be supplied through the ADMIN_EMAIL, ADMIN_PASSWORD and
ADMIN_NAME environment variables. Running it again for an existing email
resets that account's password, role and active status.
"""

import argparse
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.database.connection import SessionLocal  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.utils.validators import (  # noqa: E402
    normalize_email,
    normalize_full_name,
    validate_full_name,
    validate_password_strength,
)


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or update a SmartEye administrator.")
    parser.add_argument("--email", default=os.getenv("ADMIN_EMAIL"))
    parser.add_argument("--password", default=os.getenv("ADMIN_PASSWORD"))
    parser.add_argument("--name", default=os.getenv("ADMIN_NAME", "Administrator"))
    args = parser.parse_args()

    if not args.email or not args.password:
        parser.error("Provide --email and --password (or ADMIN_EMAIL and ADMIN_PASSWORD).")

    email = normalize_email(args.email)
    full_name = normalize_full_name(args.name)
    try:
        validate_full_name(full_name)
        validate_password_strength(args.password)
    except HTTPException as exc:
        parser.error(str(exc.detail.get("message") if isinstance(exc.detail, dict) else exc.detail))

    db = SessionLocal()
    try:
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, full_name=full_name)
            db.add(user)
            action = "Created"
        else:
            action = "Updated"

        user.password_hash = hash_password(args.password)
        user.full_name = full_name
        user.role = UserRole.ADMIN.value
        user.is_active = True
        db.commit()
        db.refresh(user)
        print(f"{action} administrator {user.email} (id {user.id}).")
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
