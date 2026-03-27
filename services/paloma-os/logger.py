"""
PalomaOS - Logging estructurado.
Reemplaza print() con logging apropiado para produccion.
"""
import logging
import sys


def get_logger(name: str) -> logging.Logger:
    """Retorna un logger configurado para produccion."""
    logger = logging.getLogger(f"paloma.{name}")
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter(
            "%(asctime)s [%(name)s] %(levelname)s: %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        ))
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
    return logger
