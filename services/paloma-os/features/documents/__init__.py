"""Generación de documentos descargables (.docx) por los agentes.

Camino universal (`build_docx`) para cualquier agente y camino especializado
(`build_tutela`) para acciones de tutela. Sin dependencias nuevas: usa
python-docx, ya presente en requirements.txt.
"""
from features.documents.docx_builder import build_docx, build_tutela, THEME_VERSION

__all__ = ["build_docx", "build_tutela", "THEME_VERSION"]
