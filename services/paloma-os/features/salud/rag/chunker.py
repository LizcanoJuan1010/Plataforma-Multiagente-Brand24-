"""
RAG - Chunker de texto con solapamiento.
Divide texto en fragmentos de tamano configurable con overlap para mejorar
la recuperacion en busquedas.
"""
from typing import Dict, List


def chunk_text(
    text: str,
    chunk_size: int = 1000,
    overlap: int = 200,
    document_id: str = "",
    document_title: str = "",
) -> List[Dict]:
    """
    Divide *text* en fragmentos solapados.

    Cada fragmento contiene:
    - text: contenido del fragmento
    - index: indice secuencial (0-based)
    - start_char: posicion de inicio en el texto original
    - document_id: referencia al documento padre
    - document_title: titulo para despliegue
    """
    if not text or not text.strip():
        return []

    text = text.strip()

    # Split by paragraphs first, then combine into chunks
    paragraphs = [p.strip() for p in text.split("\n") if p.strip()]

    chunks: List[Dict] = []
    current_chunk = ""
    current_start = 0
    char_pos = 0

    for para in paragraphs:
        if len(current_chunk) + len(para) + 1 > chunk_size and current_chunk:
            # Save current chunk
            chunks.append({
                "text": current_chunk.strip(),
                "index": len(chunks),
                "start_char": current_start,
                "document_id": document_id,
                "document_title": document_title,
            })
            # Overlap: keep last `overlap` chars
            if overlap > 0 and len(current_chunk) > overlap:
                current_chunk = current_chunk[-overlap:]
                current_start = char_pos - overlap
            else:
                current_chunk = ""
                current_start = char_pos

        current_chunk += ("\n" if current_chunk else "") + para
        char_pos += len(para) + 1

    # Don't forget last chunk
    if current_chunk.strip():
        chunks.append({
            "text": current_chunk.strip(),
            "index": len(chunks),
            "start_char": current_start,
            "document_id": document_id,
            "document_title": document_title,
        })

    return chunks
