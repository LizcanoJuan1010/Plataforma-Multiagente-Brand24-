"""
Camera Vision - Cifrado de credenciales de camaras.

Las credenciales (usuario/clave de la camara) NUNCA se guardan en claro ni se
devuelven al frontend. Se cifran con Fernet, derivando la clave de
ENCRYPTION_KEY (que en .env es hex de 64 chars, no una key Fernet valida) via
SHA-256 -> base64 urlsafe (32 bytes).

Degradacion graciosa: si no hay ENCRYPTION_KEY o falla cryptography, encrypt()
devuelve "" (no se persiste credencial) en vez de tumbar el endpoint.
"""
import base64
import hashlib
import logging

from config import CAMERA_CRED_KEY

logger = logging.getLogger("paloma.camera.crypto")

_fernet_cache = None
_fernet_tried = False


def _get_fernet():
    global _fernet_cache, _fernet_tried
    if _fernet_tried:
        return _fernet_cache
    _fernet_tried = True
    if not CAMERA_CRED_KEY:
        logger.warning("[camera] ENCRYPTION_KEY no configurada — credenciales no se cifraran")
        return None
    try:
        from cryptography.fernet import Fernet
        key = base64.urlsafe_b64encode(hashlib.sha256(CAMERA_CRED_KEY.encode()).digest())
        _fernet_cache = Fernet(key)
    except Exception as e:  # pragma: no cover - defensivo
        logger.error(f"[camera] No se pudo inicializar Fernet: {e}")
        _fernet_cache = None
    return _fernet_cache


def encrypt(plaintext: str) -> str:
    """Cifra un string. Devuelve token (str) o "" si no hay clave / vacio."""
    if not plaintext:
        return ""
    f = _get_fernet()
    if f is None:
        return ""
    try:
        return f.encrypt(plaintext.encode()).decode()
    except Exception as e:  # pragma: no cover - defensivo
        logger.error(f"[camera] encrypt fallo: {e}")
        return ""


def decrypt(token: str) -> str:
    """Descifra un token. Devuelve plaintext o "" si falla."""
    if not token:
        return ""
    f = _get_fernet()
    if f is None:
        return ""
    try:
        return f.decrypt(token.encode()).decode()
    except Exception:
        return ""
