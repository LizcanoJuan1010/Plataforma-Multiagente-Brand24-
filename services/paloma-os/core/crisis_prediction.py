"""
PipeOs — Quantitative Crisis Prediction Engine.

SOTA methods for early crisis detection:
- CUSUM (Page 1954) for sustained volume shift detection
- EWMA control charts for gradual sentiment drift
- Sentiment velocity/acceleration (1st/2nd derivatives)
- R0 virality estimation from epidemiological models
- Isolation Forest for multi-dimensional anomaly detection
- Weighted composite risk score aggregation

All methods run on CPU, O(1) per observation (except Isolation Forest O(n log n)).
Dependencies: numpy, pandas, scikit-learn.
"""

import math
import traceback
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Data source imports (best-effort, graceful fallback)
# ---------------------------------------------------------------------------

try:
    from storage.social_media_storage import (
        get_sentiment_history as _get_sentiment_history,
        get_sentiment_history_async as _get_sentiment_history_async,
        get_comments as _get_comments,
    )
except ImportError:
    _get_sentiment_history = None
    _get_sentiment_history_async = None
    _get_comments = None

try:
    from storage.crisis_storage import get_crises as _get_crises
except ImportError:
    _get_crises = None

try:
    from features.alerts import get_alerts as _get_alerts
except ImportError:
    _get_alerts = None

try:
    from storage.fiscal_storage import get_fiscal_alerts as _get_fiscal_alerts
except ImportError:
    _get_fiscal_alerts = None

try:
    from storage.legal_storage import get_alerts as _get_legal_alerts
except ImportError:
    _get_legal_alerts = None


# ---------------------------------------------------------------------------
# 1. CUSUM Detector — Sustained volume shift detection
# ---------------------------------------------------------------------------

class CUSUMDetector:
    """
    Cumulative Sum (CUSUM) control chart for detecting sustained shifts
    in mention volume. Based on Page (1954, Biometrika).

    S(n+1) = max(0, S(n) + x(n) - (mu + K))
    K = slack (0.5 * sigma), H = threshold (4 * sigma)
    """

    def analyze(self, daily_counts: list[float]) -> dict:
        """Analyze daily mention counts for sustained shifts.

        Args:
            daily_counts: List of daily mention counts (at least 7 days).

        Returns:
            dict with anomaly, score (0-1), direction, cusum_value, threshold.
        """
        if len(daily_counts) < 3:
            return {"anomaly": False, "score": 0.0, "direction": "stable",
                    "cusum_value": 0.0, "threshold": 0.0}

        arr = np.array(daily_counts, dtype=float)
        # Use first 70% as baseline to compute mu and sigma
        baseline_n = max(3, int(len(arr) * 0.7))
        baseline = arr[:baseline_n]
        mu = float(np.mean(baseline))
        sigma = float(np.std(baseline)) or 1.0

        K = 0.5 * sigma  # slack parameter
        H = 4.0 * sigma  # decision threshold

        # Compute upper and lower CUSUM for remaining observations
        s_upper = 0.0
        s_lower = 0.0
        for x in arr[baseline_n:]:
            s_upper = max(0.0, s_upper + x - (mu + K))
            s_lower = max(0.0, s_lower + (mu - K) - x)

        # Also check last observation vs mean for real-time
        latest = float(arr[-1])
        latest_deviation = (latest - mu) / sigma if sigma > 0 else 0.0

        max_cusum = max(s_upper, s_lower)
        anomaly = max_cusum > H or abs(latest_deviation) > 3.0
        # Score: normalize to 0-1 range
        score = min(1.0, max_cusum / (H * 2)) if H > 0 else 0.0
        # Boost score if latest observation is extremely high
        if latest_deviation > 2.0:
            score = min(1.0, score + 0.2)

        direction = "up" if s_upper >= s_lower else "down"
        if not anomaly:
            direction = "stable"

        return {
            "anomaly": anomaly,
            "score": round(score, 3),
            "direction": direction,
            "cusum_value": round(max_cusum, 2),
            "threshold": round(H, 2),
            "baseline_mean": round(mu, 2),
            "latest_value": round(latest, 2),
            "latest_zscore": round(latest_deviation, 2),
        }


# ---------------------------------------------------------------------------
# 2. EWMA Detector — Gradual sentiment drift
# ---------------------------------------------------------------------------

class EWMADetector:
    """
    Exponentially Weighted Moving Average control chart for detecting
    gradual drift in sentiment ratio. Complements CUSUM for slow shifts.

    EWMA(t) = lambda * x(t) + (1 - lambda) * EWMA(t-1)
    Alert when |EWMA(t) - baseline| > L * sigma_ewma
    """

    def __init__(self, lam: float = 0.2, L: float = 2.5):
        self.lam = lam  # smoothing factor
        self.L = L      # control limit multiplier

    def analyze(self, neg_ratios: list[float]) -> dict:
        """Analyze daily negative sentiment ratios for drift.

        Args:
            neg_ratios: List of daily (negative / total) ratios.

        Returns:
            dict with anomaly, score, ewma_value, upper_limit, lower_limit.
        """
        if len(neg_ratios) < 3:
            return {"anomaly": False, "score": 0.0, "ewma_value": 0.0,
                    "upper_limit": 0.0, "lower_limit": 0.0}

        arr = np.array(neg_ratios, dtype=float)
        mu = float(np.mean(arr))
        sigma = float(np.std(arr)) or 0.01

        # Compute EWMA
        ewma = mu
        for x in arr:
            ewma = self.lam * x + (1.0 - self.lam) * ewma

        # Control limits
        sigma_ewma = sigma * math.sqrt(
            self.lam / (2.0 - self.lam) * (1.0 - (1.0 - self.lam) ** (2 * len(arr)))
        )
        upper = mu + self.L * sigma_ewma
        lower = mu - self.L * sigma_ewma

        anomaly = ewma > upper or ewma < lower
        # Score: how far EWMA is from baseline relative to control limits
        distance = abs(ewma - mu)
        max_distance = self.L * sigma_ewma if sigma_ewma > 0 else 1.0
        score = min(1.0, distance / max_distance)

        return {
            "anomaly": anomaly,
            "score": round(score, 3),
            "ewma_value": round(ewma, 4),
            "baseline_mean": round(mu, 4),
            "upper_limit": round(upper, 4),
            "lower_limit": round(lower, 4),
        }


# ---------------------------------------------------------------------------
# 3. Sentiment Velocity — Rate of change (1st/2nd derivatives)
# ---------------------------------------------------------------------------

class SentimentVelocity:
    """
    Computes velocity (1st derivative) and acceleration (2nd derivative)
    of sentiment. Based on LSEG/Bank of England research showing
    sentiment velocity is a stronger leading indicator than raw levels.
    """

    def analyze(self, sentiment_scores: list[float]) -> dict:
        """Analyze sentiment velocity and acceleration.

        Args:
            sentiment_scores: Daily average sentiment scores (higher = more positive).

        Returns:
            dict with velocity, acceleration, score, alert.
        """
        if len(sentiment_scores) < 4:
            return {"velocity": 0.0, "acceleration": 0.0, "score": 0.0,
                    "alert": False, "trend": "stable"}

        s = pd.Series(sentiment_scores, dtype=float)
        # Smooth with EWMA (span=3) to reduce noise
        smoothed = s.ewm(span=3).mean()
        velocity = smoothed.diff()
        acceleration = velocity.diff()

        latest_vel = float(velocity.iloc[-1]) if not pd.isna(velocity.iloc[-1]) else 0.0
        latest_acc = float(acceleration.iloc[-1]) if not pd.isna(acceleration.iloc[-1]) else 0.0

        # Standard deviations for thresholding
        vel_std = float(velocity.std()) or 0.01
        acc_std = float(acceleration.std()) or 0.01

        # Alert when acceleration is strongly negative (rapid deterioration)
        alert = latest_acc < -2.0 * acc_std

        # Score: combine velocity and acceleration signals
        vel_score = min(1.0, abs(latest_vel) / (2.0 * vel_std)) if latest_vel < 0 else 0.0
        acc_score = min(1.0, abs(latest_acc) / (2.0 * acc_std)) if latest_acc < 0 else 0.0
        score = 0.6 * acc_score + 0.4 * vel_score

        if latest_vel < -vel_std:
            trend = "deteriorating"
        elif latest_vel > vel_std:
            trend = "improving"
        else:
            trend = "stable"

        return {
            "velocity": round(latest_vel, 4),
            "acceleration": round(latest_acc, 4),
            "score": round(score, 3),
            "alert": alert,
            "trend": trend,
            "velocity_zscore": round(latest_vel / vel_std, 2) if vel_std > 0 else 0.0,
            "acceleration_zscore": round(latest_acc / acc_std, 2) if acc_std > 0 else 0.0,
        }


# ---------------------------------------------------------------------------
# 4. Virality Estimator — R0 from epidemiological models
# ---------------------------------------------------------------------------

class ViralityEstimator:
    """
    Estimates R0 (basic reproduction number) for negative content.
    Borrowed from epidemiology (SIR model applied to social cascades).
    R0 > 1 = growing, R0 > 1.5 = viral, R0 > 3.0 = crisis-level.
    """

    def analyze(self, neg_counts: list[float]) -> dict:
        """Estimate R0 from daily negative mention counts.

        Args:
            neg_counts: Daily counts of negative mentions.

        Returns:
            dict with r0, score, doubling_time_hours, viral status.
        """
        if len(neg_counts) < 3:
            return {"r0": 0.0, "score": 0.0, "doubling_time_hours": None,
                    "status": "insufficient_data"}

        arr = np.array(neg_counts, dtype=float)
        # Compute R0 for each period: mentions_t / mentions_t-1
        r0_values = []
        for i in range(1, len(arr)):
            prev = max(arr[i - 1], 1.0)
            r0_values.append(arr[i] / prev)

        if not r0_values:
            return {"r0": 0.0, "score": 0.0, "doubling_time_hours": None,
                    "status": "insufficient_data"}

        # Smooth R0 with EWMA (span=3)
        r0_series = pd.Series(r0_values)
        r0_smooth = float(r0_series.ewm(span=3).mean().iloc[-1])

        # Doubling time (in hours, assuming daily data = 24h periods)
        doubling_time = None
        if r0_smooth > 1.0:
            try:
                doubling_time = round(24.0 * math.log(2) / math.log(r0_smooth), 1)
            except (ValueError, ZeroDivisionError):
                doubling_time = None

        # Score: map R0 to 0-1
        # R0 <= 0.8 -> 0.0 (declining), R0 = 1.0 -> 0.2, R0 = 1.5 -> 0.5,
        # R0 = 3.0 -> 0.9, R0 >= 5.0 -> 1.0
        if r0_smooth <= 0.8:
            score = 0.0
        elif r0_smooth <= 1.0:
            score = (r0_smooth - 0.8) / 0.2 * 0.2
        elif r0_smooth <= 3.0:
            score = 0.2 + (r0_smooth - 1.0) / 2.0 * 0.7
        else:
            score = min(1.0, 0.9 + (r0_smooth - 3.0) / 2.0 * 0.1)

        if r0_smooth > 3.0:
            status = "crisis"
        elif r0_smooth > 1.5:
            status = "viral"
        elif r0_smooth > 1.0:
            status = "growing"
        elif r0_smooth > 0.8:
            status = "stable"
        else:
            status = "declining"

        return {
            "r0": round(r0_smooth, 3),
            "score": round(score, 3),
            "doubling_time_hours": doubling_time,
            "status": status,
            "latest_count": round(float(arr[-1]), 0),
        }


# ---------------------------------------------------------------------------
# 5. Isolation Forest — Multi-dimensional anomaly detection
# ---------------------------------------------------------------------------

class AnomalyDetector:
    """
    Isolation Forest for detecting anomalies in multi-dimensional
    feature space. Features: volume, neg_ratio, velocity, r0, alert_count.
    Fitted on rolling window of "normal" data.
    """

    def analyze(self, feature_matrix: list[list[float]]) -> dict:
        """Detect anomalies using Isolation Forest.

        Args:
            feature_matrix: List of daily feature vectors.
                Each vector: [volume, neg_ratio, velocity, r0, alert_count]

        Returns:
            dict with anomaly, anomaly_score, percentile.
        """
        if len(feature_matrix) < 5:
            return {"anomaly": False, "anomaly_score": 0.0, "percentile": 50}

        try:
            from sklearn.ensemble import IsolationForest
        except ImportError:
            print("[CrisisPrediction] scikit-learn not available, skipping Isolation Forest")
            return {"anomaly": False, "anomaly_score": 0.0, "percentile": 50,
                    "error": "scikit-learn not installed"}

        X = np.array(feature_matrix, dtype=float)
        # Handle NaN/Inf
        X = np.nan_to_num(X, nan=0.0, posinf=0.0, neginf=0.0)

        # Fit on all data (semi-supervised: assumes most data is normal)
        clf = IsolationForest(
            n_estimators=100,
            contamination=0.1,
            random_state=42,
        )
        clf.fit(X)

        # Score the latest observation
        latest = X[-1:, :]
        raw_score = float(clf.decision_function(latest)[0])
        prediction = int(clf.predict(latest)[0])

        # decision_function: negative = anomaly, positive = normal
        # Normalize to 0-1 where 1 = most anomalous
        all_scores = clf.decision_function(X)
        percentile = float(
            (np.sum(all_scores >= raw_score) / len(all_scores)) * 100
        )
        # Invert: high percentile = more anomalous
        anomaly_score = min(1.0, max(0.0, 1.0 - (raw_score + 0.5)))

        return {
            "anomaly": prediction == -1,
            "anomaly_score": round(anomaly_score, 3),
            "percentile": round(percentile, 1),
            "raw_score": round(raw_score, 4),
        }


# ---------------------------------------------------------------------------
# 6. Composite Risk Score — Weighted signal aggregation
# ---------------------------------------------------------------------------

class CompositeRiskScore:
    """
    Aggregates all detector signals into a single risk score 0-100.
    Weighted combination based on signal reliability and predictive power.
    """

    WEIGHTS = {
        "cusum": 0.25,
        "ewma": 0.15,
        "sentiment_velocity": 0.20,
        "virality_r0": 0.20,
        "isolation_forest": 0.10,
        "alert_frequency": 0.10,
    }

    THRESHOLDS = {
        "verde": (0, 25),
        "amarillo": (25, 50),
        "naranja": (50, 75),
        "rojo": (75, 100),
    }

    def calculate(self, scores: dict[str, float]) -> dict:
        """Calculate composite risk score from individual detector scores.

        Args:
            scores: Dict mapping detector name to score (0-1).

        Returns:
            dict with risk_score (0-100), nivel_alerta, breakdown.
        """
        total = 0.0
        breakdown = {}
        for name, weight in self.WEIGHTS.items():
            signal = scores.get(name, 0.0)
            contribution = signal * weight * 100
            total += contribution
            breakdown[name] = {
                "signal": round(signal, 3),
                "weight": weight,
                "contribution": round(contribution, 1),
            }

        risk_score = min(100.0, max(0.0, total))

        # Determine alert level
        nivel = "verde"
        for level, (lo, hi) in self.THRESHOLDS.items():
            if lo <= risk_score < hi:
                nivel = level
                break
        if risk_score >= 75:
            nivel = "rojo"

        return {
            "risk_score": round(risk_score, 1),
            "nivel_alerta": nivel,
            "breakdown": breakdown,
        }


# ---------------------------------------------------------------------------
# 7. Crisis Prediction Engine — Main orchestrator
# ---------------------------------------------------------------------------

def _to_native(obj):
    """Convierte tipos numpy (np.bool_, np.float64, …) a nativos de Python para
    que el resultado sea JSON-serializable. Los detectores (IsolationForest,
    operaciones numpy) devuelven escalares numpy que FastAPI no puede serializar."""
    if isinstance(obj, dict):
        return {k: _to_native(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_to_native(v) for v in obj]
    if isinstance(obj, np.generic):
        return obj.item()
    return obj


class CrisisPredictionEngine:
    """
    Orchestrates all detectors and generates a complete quantitative
    crisis prediction. Pulls data from existing storage modules.
    """

    def __init__(self):
        self.cusum = CUSUMDetector()
        self.ewma = EWMADetector()
        self.velocity = SentimentVelocity()
        self.virality = ViralityEstimator()
        self.anomaly = AnomalyDetector()
        self.composite = CompositeRiskScore()

    async def generate_prediction(self) -> dict:
        """Run full prediction pipeline.

        Returns:
            dict with risk_score, nivel_alerta, indicators, composite_breakdown.
        """
        try:
            data = await self._collect_data()
            indicators = self._run_detectors(data)
            composite = self._compute_composite(indicators, data)

            return _to_native({
                "risk_score": composite["risk_score"],
                "nivel_alerta": composite["nivel_alerta"],
                "indicators": indicators,
                "composite_breakdown": composite["breakdown"],
                "data_summary": {
                    "sentiment_days": len(data.get("sentiment_history", [])),
                    "total_mentions_24h": data.get("mentions_24h", 0),
                    "negative_mentions_24h": data.get("neg_mentions_24h", 0),
                    "active_alerts": data.get("alert_count", 0),
                    "active_crises": data.get("active_crises", 0),
                },
                "generated_at": datetime.now(timezone.utc).isoformat(),
            })
        except Exception as e:
            print(f"[CrisisPrediction] Error: {e}")
            traceback.print_exc()
            return {
                "risk_score": 0.0,
                "nivel_alerta": "verde",
                "indicators": {},
                "composite_breakdown": {},
                "data_summary": {},
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "error": str(e),
            }

    async def _collect_data(self) -> dict:
        """Collect all data needed for prediction from existing storage."""
        data: dict = {
            "sentiment_history": [],
            "daily_volumes": [],
            "daily_neg_ratios": [],
            "daily_neg_counts": [],
            "daily_sentiment_scores": [],
            "mentions_24h": 0,
            "neg_mentions_24h": 0,
            "alert_count": 0,
            "active_crises": 0,
            "fiscal_alerts": 0,
            "legal_alerts": 0,
        }

        # 1. Sentiment history (last 30 days)
        # Usar la versión ASYNC: la sync, dentro del event-loop de FastAPI
        # (loop.is_running()==True), NO consulta Mongo y cae a JSON viejo
        # => input vacío => detectores en 0 => score clavado en ~10/verde.
        if _get_sentiment_history_async:
            try:
                history = await _get_sentiment_history_async(days=30)
                data["sentiment_history"] = history or []

                for day in (history or []):
                    pos = day.get("positive", 0)
                    neg = day.get("negative", 0)
                    neu = day.get("neutral", 0)
                    total = pos + neg + neu
                    data["daily_volumes"].append(total)
                    data["daily_neg_ratios"].append(neg / total if total > 0 else 0.0)
                    data["daily_neg_counts"].append(neg)
                    # Sentiment score: (pos - neg) / total, range -1 to 1
                    data["daily_sentiment_scores"].append(
                        (pos - neg) / total if total > 0 else 0.0
                    )

                # Last day stats
                if history:
                    last = history[-1]
                    p, n, ne = last.get("positive", 0), last.get("negative", 0), last.get("neutral", 0)
                    data["mentions_24h"] = p + n + ne
                    data["neg_mentions_24h"] = n
            except Exception as e:
                print(f"[CrisisPrediction] Error collecting sentiment: {e}")

        # 2. Active alerts (last 24h)
        if _get_alerts:
            try:
                alerts = await _get_alerts()
                cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
                recent = [a for a in (alerts or []) if a.get("timestamp", "") >= cutoff]
                data["alert_count"] = len(recent)
            except Exception as e:
                print(f"[CrisisPrediction] Error collecting alerts: {e}")

        # 3. Active crises
        if _get_crises:
            try:
                crises = _get_crises(status="activa")
                data["active_crises"] = len(crises or [])
            except Exception as e:
                print(f"[CrisisPrediction] Error collecting crises: {e}")

        # 4. Fiscal alerts (last 24h)
        if _get_fiscal_alerts:
            try:
                fiscal = _get_fiscal_alerts(days=1, limit=50)
                data["fiscal_alerts"] = len(fiscal or [])
            except Exception as e:
                print(f"[CrisisPrediction] Error collecting fiscal alerts: {e}")

        # 5. Legal alerts
        if _get_legal_alerts:
            try:
                legal = _get_legal_alerts(limit=10)
                data["legal_alerts"] = len(legal or [])
            except Exception as e:
                print(f"[CrisisPrediction] Error collecting legal alerts: {e}")

        return data

    def _run_detectors(self, data: dict) -> dict:
        """Run all individual detectors on collected data."""
        indicators = {}

        # CUSUM on daily volume
        volumes = data.get("daily_volumes", [])
        indicators["cusum"] = self.cusum.analyze(volumes)

        # EWMA on negative ratio
        neg_ratios = data.get("daily_neg_ratios", [])
        indicators["ewma"] = self.ewma.analyze(neg_ratios)

        # Sentiment velocity
        scores = data.get("daily_sentiment_scores", [])
        indicators["sentiment_velocity"] = self.velocity.analyze(scores)

        # Virality R0
        neg_counts = data.get("daily_neg_counts", [])
        indicators["virality_r0"] = self.virality.analyze(neg_counts)

        # Isolation Forest (multi-dimensional)
        if len(volumes) >= 5:
            feature_matrix = []
            for i in range(len(volumes)):
                vec = [
                    volumes[i] if i < len(volumes) else 0,
                    neg_ratios[i] if i < len(neg_ratios) else 0,
                    scores[i] if i < len(scores) else 0,
                    neg_counts[i] if i < len(neg_counts) else 0,
                ]
                feature_matrix.append(vec)
            indicators["isolation_forest"] = self.anomaly.analyze(feature_matrix)
        else:
            indicators["isolation_forest"] = {
                "anomaly": False, "anomaly_score": 0.0, "percentile": 50,
            }

        return indicators

    def _compute_composite(self, indicators: dict, data: dict) -> dict:
        """Compute composite risk score from all detector outputs."""
        # Extract normalized scores from each detector
        scores = {
            "cusum": indicators.get("cusum", {}).get("score", 0.0),
            "ewma": indicators.get("ewma", {}).get("score", 0.0),
            "sentiment_velocity": indicators.get("sentiment_velocity", {}).get("score", 0.0),
            "virality_r0": indicators.get("virality_r0", {}).get("score", 0.0),
            "isolation_forest": indicators.get("isolation_forest", {}).get("anomaly_score", 0.0),
        }

        # Alert frequency score: normalize alerts count
        alert_count = data.get("alert_count", 0) + data.get("fiscal_alerts", 0) + data.get("legal_alerts", 0)
        # 0 alerts = 0, 5 alerts = 0.5, 10+ alerts = 1.0
        scores["alert_frequency"] = min(1.0, alert_count / 10.0)

        # Boost if there are active crises
        active_crises = data.get("active_crises", 0)
        if active_crises > 0:
            for key in scores:
                scores[key] = min(1.0, scores[key] + 0.1 * active_crises)

        return self.composite.calculate(scores)
