"""User database using Python's built-in sqlite3 — zero installation required.

The database file lives at data/users.db (auto-created on first run).
Tables:
  users — all accounts (pending, active, declined)

Status values:
  pending  — signed up, waiting for admin approval
  active   — approved, can log in
  declined — admin declined the request
"""
from __future__ import annotations

import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

from api.settings import settings

_lock = threading.Lock()


def _db_path() -> Path:
    repo_root = Path(settings()["paths"]["reference"]).parent.parent
    db_dir = repo_root / "data"
    db_dir.mkdir(parents=True, exist_ok=True)
    return db_dir / "users.db"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(_db_path()), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create tables and seed the default admin account if the DB is new."""
    from api.security import hash_password
    with _lock, _connect() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                username      TEXT    UNIQUE NOT NULL,
                full_name     TEXT    NOT NULL DEFAULT '',
                password_hash TEXT    NOT NULL,
                role          TEXT    NOT NULL DEFAULT 'reviewer',
                status        TEXT    NOT NULL DEFAULT 'pending',
                created_at    TEXT    NOT NULL,
                approved_by   TEXT,
                approved_at   TEXT,
                declined_at   TEXT
            )
        """)
        conn.commit()

        # seed admin if no users exist
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count == 0:
            now = _now()
            conn.execute("""
                INSERT INTO users (username, full_name, password_hash, role, status, created_at, approved_by, approved_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, ("admin", "Admin", hash_password("admin123"), "admin", "active", now, "system", now))
            conn.commit()
            print("\n" + "=" * 60)
            print("  Created default admin account:")
            print("    username: admin   password: admin123")
            print("  Change the password after first login.")
            print("=" * 60 + "\n")


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def _row_to_dict(row: sqlite3.Row) -> dict:
    return dict(row) if row else None


# --------------------------------------------------------------------------- #
# public API
# --------------------------------------------------------------------------- #

def get_user_by_username(username: str) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        return _row_to_dict(row)


def get_user_by_id(user_id: int) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_dict(row)


def create_user(username: str, full_name: str, password_hash: str, role: str = "reviewer") -> dict:
    """Create a new user with status=pending (requires admin approval)."""
    with _lock, _connect() as conn:
        try:
            conn.execute("""
                INSERT INTO users (username, full_name, password_hash, role, status, created_at)
                VALUES (?, ?, ?, ?, 'pending', ?)
            """, (username, full_name, password_hash, role, _now()))
            conn.commit()
            return get_user_by_username(username)
        except sqlite3.IntegrityError:
            raise ValueError(f"Username '{username}' is already taken.")


def create_user_active(username: str, full_name: str, password_hash: str,
                       role: str, created_by: str) -> dict:
    """Admin creates an account directly — status=active immediately."""
    with _lock, _connect() as conn:
        now = _now()
        try:
            conn.execute("""
                INSERT INTO users (username, full_name, password_hash, role, status,
                                   created_at, approved_by, approved_at)
                VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
            """, (username, full_name, password_hash, role, now, created_by, now))
            conn.commit()
            return get_user_by_username(username)
        except sqlite3.IntegrityError:
            raise ValueError(f"Username '{username}' is already taken.")


def list_users(status: str | None = None) -> list[dict]:
    with _connect() as conn:
        if status:
            rows = conn.execute("SELECT * FROM users WHERE status = ? ORDER BY created_at DESC", (status,)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
        return [_row_to_dict(r) for r in rows]


def approve_user(user_id: int, approved_by: str) -> dict | None:
    with _lock, _connect() as conn:
        conn.execute("""
            UPDATE users SET status = 'active', approved_by = ?, approved_at = ?
            WHERE id = ? AND status = 'pending'
        """, (approved_by, _now(), user_id))
        conn.commit()
        return get_user_by_id(user_id)


def decline_user(user_id: int) -> dict | None:
    with _lock, _connect() as conn:
        conn.execute("""
            UPDATE users SET status = 'declined', declined_at = ?
            WHERE id = ? AND status = 'pending'
        """, (_now(), user_id))
        conn.commit()
        return get_user_by_id(user_id)


def pending_count() -> int:
    with _connect() as conn:
        return conn.execute("SELECT COUNT(*) FROM users WHERE status = 'pending'").fetchone()[0]
