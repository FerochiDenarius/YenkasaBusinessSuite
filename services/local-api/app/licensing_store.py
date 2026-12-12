"""Encrypt the authority's licensing cache with the desktop's protected key."""
import base64
import binascii
from pathlib import Path
import sqlite3

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from secrets import token_bytes


class LicensingStore:
    def __init__(self, directory: Path, encoded_key: str):
        self._database = directory / 'beverage-licensing.sqlite'
        self._cipher = AESGCM(base64.b64decode(encoded_key, validate=True))

    def get(self, scope: str) -> str | None:
        if not self._database.exists():
            return None
        with sqlite3.connect(self._database) as connection:
            row = connection.execute('SELECT value FROM licensing WHERE scope=?', (scope,)).fetchone()
        if row is None:
            return None
        try:
            return self._cipher.decrypt(row[0][:12], row[0][12:], scope.encode()).decode()
        except (InvalidTag, ValueError, UnicodeError):
            return None

    def set(self, scope: str, value: str) -> None:
        nonce = token_bytes(12)
        encrypted = nonce + self._cipher.encrypt(nonce, value.encode(), scope.encode())
        with sqlite3.connect(self._database) as connection:
            connection.execute('CREATE TABLE IF NOT EXISTS licensing (scope TEXT PRIMARY KEY, value BLOB NOT NULL)')
            connection.execute('INSERT INTO licensing VALUES (?, ?) ON CONFLICT(scope) DO UPDATE SET value=excluded.value',
                               (scope, encrypted))


def open_licensing_store(directory: Path, encoded_key: str) -> LicensingStore | None:
    if not encoded_key:
        return None
    try:
        return LicensingStore(directory, encoded_key)
    except (binascii.Error, ValueError):
        return None
