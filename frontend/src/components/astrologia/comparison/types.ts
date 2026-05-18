/**
 * Tipos compartidos entre los componentes de comparación.
 * Reflejan el shape del backend `compare_n_subjects` en
 * services/paloma-os/core/astrology/synastry.py.
 */

export interface BirthProfileMinimal {
  subject_id?: string;
  name: string;
  birth_date: string;
  birth_time?: string;
  birth_place?: string;
  lat?: number;
  lng?: number;
  tz_str?: string;
  relationship?: string;
  gender?: string;
  interests?: string[];
}

export interface PlanetData {
  name: string;
  sign: string;
  position: number;
  abs_pos?: number;
  house?: string;
  retrograde?: boolean;
  speed?: number | null;
}

export interface SubjectChartData {
  name: string;
  birth_date?: string;
  birth_time?: string;
  city?: string;
  planets?: Record<string, PlanetData>;
  houses?: Record<string, { sign: string; position: number }>;
  zodiac_type?: string;
  house_system?: string;
  lunar_phase?: {
    name: string;
    moon_emoji?: string;
    moon_phase?: number;
    sun_phase?: number;
  };
  /** Distribución elemental ponderada Kerykeion (mismos % que el SVG).
   *  null si el cálculo falló — frontend cae al conteo simple. */
  element_distribution?: {
    fire?: number;
    earth?: number;
    air?: number;
    water?: number;
    fire_percentage?: number;
    earth_percentage?: number;
    air_percentage?: number;
    water_percentage?: number;
  } | null;
  /** Distribución de modalidades ponderada Kerykeion. */
  quality_distribution?: {
    cardinal?: number;
    fixed?: number;
    mutable?: number;
    cardinal_percentage?: number;
    fixed_percentage?: number;
    mutable_percentage?: number;
  } | null;
}

export interface RelationshipScore {
  score_value?: number;
  score_description?: string;
  is_destiny_sign?: boolean;
  aspects?: unknown[];
  score_breakdown?: unknown;
  subjects?: unknown;
  error?: string;
}

export interface SynastryAspect {
  p1_name?: string;
  p2_name?: string;
  p1?: string;
  p2?: string;
  aspect?: string;
  orbit?: number;
  aspect_degrees?: number;
}

export interface PairwiseComparison {
  a_index: number;
  b_index: number;
  a_name: string;
  b_name: string;
  score: RelationshipScore;
  house_overlay?: {
    first_subject_name?: string;
    second_subject_name?: string;
    first_points_in_second_houses?: unknown[];
    second_points_in_first_houses?: unknown[];
    error?: string;
  };
  composite?: { name?: string; [key: string]: unknown };
  aspects: SynastryAspect[];
  element_balance?: {
    a: { elements: Record<string, number>; modalities: Record<string, number> };
    b: { elements: Record<string, number>; modalities: Record<string, number> };
  };
}

export interface GroupDynamics {
  n_subjects: number;
  n_pairs: number;
  total_cross_aspects: number;
  harmony_index: number;
  tension_index: number;
  neutral_index: number;
  elements_distribution: Record<string, number>;
  modalities_distribution: Record<string, number>;
  dominant_planet: string | null;
  dominant_aspect_count: number;
}

export interface CompareResponse {
  n_subjects: number;
  subjects: SubjectChartData[];
  pairwise: PairwiseComparison[];
  group_dynamics: GroupDynamics | Record<string, never>;
  partial?: boolean;
  missing_subjects?: string[];
  error?: string;
}
