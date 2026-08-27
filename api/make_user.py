"""Create or update a user in config/users.yaml with a bcrypt-hashed password.

    python -m api.make_user <username> <role> <password>
    python -m api.make_user admin admin "S0me-strong-pass"
"""
import sys
from pathlib import Path

import yaml

from api.security import hash_password
from api.settings import settings


def main():
    if len(sys.argv) != 4:
        print(__doc__)
        sys.exit(1)
    username, role, password = sys.argv[1], sys.argv[2], sys.argv[3]
    if role not in {"admin", "reviewer"}:
        print("role must be 'admin' or 'reviewer'")
        sys.exit(1)

    path = Path(settings()["users_file"])
    data = {}
    if path.exists():
        data = yaml.safe_load(path.read_text()) or {}
    users = data.get("users", [])
    users = [u for u in users if u["username"] != username]  # replace if exists
    users.append({"username": username, "role": role,
                  "password_hash": hash_password(password)})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump({"users": users}, sort_keys=False))
    print(f"Saved {username} ({role}) to {path}")


if __name__ == "__main__":
    main()
