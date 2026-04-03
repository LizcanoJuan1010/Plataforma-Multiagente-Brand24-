"""
PalomaOS - Schemas Pydantic para analisis politico estructurado.
Usados con instructor para extraccion estructurada via LLMs.
"""
from __future__ import annotations

from enum import Enum
from pydantic import BaseModel, Field


# ---- Enums ----

class StanceLabel(str, Enum):
    A_FAVOR = "a_favor"
    EN_CONTRA = "en_contra"
    NEUTRAL = "neutral"
    AMBIGUO = "ambiguo"


class SentimentLabel(str, Enum):
    POSITIVO = "positivo"
    NEGATIVO = "negativo"
    NEUTRO = "neutro"


class UrgencyLevel(str, Enum):
    CRITICO = "critico"
    ALTO = "alto"
    MEDIO = "medio"
    BAJO = "bajo"
    INFORMATIVO = "informativo"


class NarrativeFrame(str, Enum):
    ATAQUE = "ataque"
    DEFENSA = "defensa"
    PROPUESTA = "propuesta"
    DENUNCIA = "denuncia"
    LOGRO = "logro"
    CRISIS = "crisis"
    OPINION = "opinion"
    NOTICIA = "noticia"
    HUMOR = "humor"
    DESINFORMACION = "desinformacion"


class CredibilityLevel(str, Enum):
    VERIFICADO = "verificado"
    PROBABLE = "probable"
    DUDOSO = "dudoso"
    FALSO = "falso"
    SIN_VERIFICAR = "sin_verificar"


# ---- Schemas de analisis ----

class StanceOnTopic(BaseModel):
    """Postura sobre un tema especifico."""
    topic: str = Field(description="Tema politico (seguridad, economia, paz, corrupcion, salud, educacion, etc.)")
    stance: StanceLabel = Field(description="Postura del autor sobre este tema")
    confidence: float = Field(ge=0, le=1, description="Confianza en la clasificacion")
    evidence: str = Field(description="Fragmento del texto que soporta esta postura")


class PoliticalActor(BaseModel):
    """Un actor politico mencionado."""
    name: str = Field(description="Nombre del actor politico")
    role: str = Field(default="", description="Rol (candidato, senador, presidente, etc.)")
    sentiment_toward: SentimentLabel = Field(description="Sentimiento del autor hacia este actor")


class PoliticalClaim(BaseModel):
    """Una afirmacion factual hecha en el texto."""
    claim: str = Field(description="La afirmacion")
    credibility: CredibilityLevel = Field(description="Nivel de credibilidad estimado")
    requires_verification: bool = Field(description="Si necesita fact-checking")


class PoliticalAnalysis(BaseModel):
    """Analisis politico completo de un texto.
    Schema principal para extraccion estructurada via LLM.
    """
    # Clasificacion basica
    sentiment: SentimentLabel = Field(description="Sentimiento general del texto")
    urgency: UrgencyLevel = Field(description="Nivel de urgencia para la campana")
    narrative_frame: NarrativeFrame = Field(description="Marco narrativo del texto")

    # Postura por tema
    stances: list[StanceOnTopic] = Field(
        default_factory=list,
        description="Posturas sobre temas politicos identificados en el texto"
    )

    # Actores y entidades
    actors: list[PoliticalActor] = Field(
        default_factory=list,
        description="Actores politicos mencionados en el texto"
    )

    # Afirmaciones verificables
    claims: list[PoliticalClaim] = Field(
        default_factory=list,
        description="Afirmaciones factuales que pueden verificarse"
    )

    # Emociones dominantes
    dominant_emotion: str = Field(default="neutral", description="Emocion dominante (joy, anger, fear, sadness, surprise, disgust)")
    emotional_intensity: float = Field(ge=0, le=1, default=0.5, description="Intensidad emocional del texto")

    # Contexto
    summary: str = Field(description="Resumen de 1-2 oraciones del texto")
    key_topics: list[str] = Field(default_factory=list, description="Temas clave del texto")
    target_candidate: str = Field(default="", description="Candidato principal al que se refiere")

    # Riesgos
    is_misinformation: bool = Field(default=False, description="Si parece contener desinformacion")
    is_hate_speech: bool = Field(default=False, description="Si contiene discurso de odio")
    is_coordinated: bool = Field(default=False, description="Si parece parte de una campana coordinada")

    # Recomendacion de accion
    recommended_action: str = Field(
        default="monitorear",
        description="Accion recomendada: ignorar, monitorear, responder, escalar, investigar"
    )


# ---- Schemas para reportes ----

class CandidateComparison(BaseModel):
    """Comparacion de metricas entre candidatos."""
    candidate_id: str
    candidate_name: str
    mention_count: int = 0
    share_of_voice_pct: float = 0.0
    avg_sentiment: float = 0.0
    positive_pct: float = 0.0
    negative_pct: float = 0.0
    dominant_emotion: str = "neutral"
    top_topics: list[str] = Field(default_factory=list)
    engagement_score: float = 0.0


class NarrativeCluster(BaseModel):
    """Un cluster de narrativa identificado."""
    cluster_id: int
    label: str = Field(description="Etiqueta descriptiva de la narrativa")
    description: str = Field(description="Descripcion breve de la narrativa")
    keywords: list[str] = Field(default_factory=list)
    document_count: int = 0
    avg_sentiment: float = 0.0
    dominant_emotion: str = "neutral"
    trend: str = Field(default="estable", description="emergente, creciente, estable, decreciente")
    example_texts: list[str] = Field(default_factory=list)


class ShareOfVoice(BaseModel):
    """Participacion de voz por candidato."""
    period: str = Field(description="Periodo de analisis (ej: '2026-04-02')")
    total_mentions: int = 0
    candidates: list[CandidateComparison] = Field(default_factory=list)


class DailyBriefing(BaseModel):
    """Briefing diario de inteligencia politica."""
    date: str
    executive_summary: str
    sentiment_overview: dict = Field(default_factory=dict)
    top_narratives: list[NarrativeCluster] = Field(default_factory=list)
    share_of_voice: ShareOfVoice | None = None
    crisis_alerts: list[str] = Field(default_factory=list)
    opportunities: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)


class InfluencerProfile(BaseModel):
    """Perfil de un influenciador politico."""
    username: str
    platform: str
    followers: int = 0
    engagement_rate: float = 0.0
    influence_score: float = 0.0
    political_leaning: str = ""
    main_topics: list[str] = Field(default_factory=list)
    sentiment_toward_candidate: dict[str, str] = Field(default_factory=dict)


class ManipulationAlert(BaseModel):
    """Alerta de manipulacion/comportamiento coordinado."""
    alert_type: str = Field(description="bot_network, coordinated_posting, astroturfing, fake_news")
    severity: UrgencyLevel
    description: str
    evidence: list[str] = Field(default_factory=list)
    accounts_involved: list[str] = Field(default_factory=list)
    estimated_reach: int = 0
    recommended_response: str = ""
