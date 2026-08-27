"""Authentication: bcrypt passwords + signed JWTs, role-based dependencies.

User accounts now live in data/users.db (SQLite) instead of config/users.yaml.
The DB is auto-created on first run with a default admin account.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt

from api.settings import settings

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8")[:72], bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8")[:72], hashed.encode("utf-8"))
    except Exception:
        return False


def authenticate(username: str, password: str) -> dict | None:
    """Verify credentials. Returns user dict or None.
    Raises ValueError with a user-facing message for pending/declined accounts."""
    from api.database import get_user_by_username
    user = get_user_by_username(username)
    if not user:
        return None
    if not verify_password(password, user["password_hash"]):
        return None
    if user["status"] == "pending":
        raise ValueError("Your account is waiting for admin approval. Check back soon.")
    if user["status"] == "declined":
        raise ValueError("Your account request was not approved. Contact your administrator.")
    if user["status"] != "active":
        raise ValueError("Your account is not active. Contact your administrator.")
    return {"username": user["username"], "role": user["role"], "full_name": user["full_name"]}


# JWT
def create_access_token(user: dict) -> str:
    s = settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user["username"],
        "role": user["role"],
        "full_name": user.get("full_name", user["username"]),
        "iat": now,
        "exp": now + timedelta(minutes=s["jwt_expire_minutes"]),
    }
    return jwt.encode(payload, s["jwt_secret"], algorithm=s["jwt_algorithm"])


_credentials_error = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Not authenticated",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_current_user(token: str | None = Depends(oauth2_scheme)) -> dict:
    if not token:
        raise _credentials_error
    s = settings()
    try:
        payload = jwt.decode(token, s["jwt_secret"], algorithms=[s["jwt_algorithm"]])
    except JWTError:
        raise _credentials_error
    username = payload.get("sub")
    if not username:
        raise _credentials_error
    return {
        "username": username,
        "role": payload.get("role", "reviewer"),
        "full_name": payload.get("full_name", username),
    }


def require_role(*roles: str):
    def checker(user: dict = Depends(get_current_user)) -> dict:
        if roles and user["role"] not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                detail="Insufficient permissions")
        return user
    return checker
