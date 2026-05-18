/**
 * Tipos compartidos para los widgets del dashboard astrológico.
 * Reflejan los shapes de los endpoints bundle:
 *   POST /api/astrology/insights
 *   POST /api/astrology/cosmic-weather
 *   POST /api/astrology/timeline
 */

// ─── Insights natales ───

export interface PatternEntry {
  type: string; // "stellium_sign" | "stellium_house" | "grand_trine" | "t_square" | "yod" | "grand_cross" | "kite" | "mystic_rectangle"
  planets: string[];
  sign?: string;
  house?: string;
  element?: string;
  modality?: string;
  count?: number;
  apex?: string;
  base?: string[];
  opposition?: string[];
  trine_apex?: string;
  wings?: string[];
  tail?: string;
}

export interface PatternsBundle {
  stelliums: PatternEntry[];
  grand_trines: PatternEntry[];
  t_squares: PatternEntry[];
  yods: PatternEntry[];
  grand_crosses: PatternEntry[];
  kites: PatternEntry[];
  mystic_rectangles: PatternEntry[];
  error?: string;
}

export interface DignityEntry {
  planet: string;
  sign: string;
  position: number;
  domicile: boolean;
  exaltation: boolean;
  exaltation_degree: boolean;
  detriment: boolean;
  fall: boolean;
  triplicity: boolean;
  triplicity_role: string;
  term: boolean;
  face: boolean;
  peregrine: boolean;
  score: number;
}

export interface TraditionalBundle {
  sect: "diurnal" | "nocturnal";
  dignities: DignityEntry[];
  dispositor_chains: Record<string, string[]>;
  final_dispositors: string[];
  mutual_receptions: Array<{
    type: string;
    planet_a: string;
    sign_a: string;
    planet_b: string;
    sign_b: string;
  }>;
  almuten_figuris: {
    almuten: string;
    total_scores: Record<string, number>;
    hyleg_breakdown: Record<string, unknown>;
  };
  chart_ruler: {
    planet?: string;
    in_sign?: string;
    in_position?: number;
    dignities?: DignityEntry;
  };
  error?: string;
}

export interface ArabicPart {
  name: string;
  spanish: string;
  sign: string;
  position: number;
  abs_pos: number;
  house: string;
  domain: string;
  source: "kerykeion" | "computed";
}

export interface ArabicPartsBundle {
  is_diurnal: boolean;
  parts: ArabicPart[];
  error?: string;
}

export interface FixedStarConjunction {
  star: string;
  category: "royal" | "beneficial" | "challenging" | "mixed" | "neutral" | "spiritual";
  magnitude: number;
  star_longitude: number;
  natal_point: string;
  natal_longitude: number;
  orb: number;
  domain: string;
}

export interface FixedStarsBundle {
  subject_name?: string;
  subject_date?: string;
  orb_used?: number;
  conjunctions: FixedStarConjunction[];
  error?: string;
}

export interface NatalChartSnapshot {
  name?: string;
  birth_date?: string;
  birth_time?: string;
  city?: string;
  planets?: Record<
    string,
    {
      name?: string;
      sign?: string;
      position: number;
      abs_pos?: number;
      house?: string;
      retrograde?: boolean;
    }
  >;
  houses?: Record<string, { sign: string; position: number }>;
  zodiac_type?: string;
  house_system?: string;
  lunar_phase?: {
    name: string;
    moon_emoji?: string;
  };
  error?: string;
}

/**
 * Distribución ponderada Kerykeion (elementos + modalidades).
 * Mismos números que el SVG de la carta natal.
 * Si el backend falla en calcularla, viene como objeto vacío y el frontend
 * cae al conteo simple de planetas.
 */
export interface ElementDistribution {
  fire?: number;
  earth?: number;
  air?: number;
  water?: number;
  fire_percentage?: number;
  earth_percentage?: number;
  air_percentage?: number;
  water_percentage?: number;
}

export interface QualityDistribution {
  cardinal?: number;
  fixed?: number;
  mutable?: number;
  cardinal_percentage?: number;
  fixed_percentage?: number;
  mutable_percentage?: number;
}

export interface NatalInsightsResponse {
  user_id: string;
  subject_id?: string;
  subject_name?: string;
  chart?: NatalChartSnapshot;
  /** Distribución oficial Kerykeion ponderada — mismos % que el SVG. */
  distribution?: {
    element_distribution?: ElementDistribution;
    quality_distribution?: QualityDistribution;
  };
  patterns: PatternsBundle;
  traditional: TraditionalBundle;
  arabic_parts: ArabicPartsBundle;
  fixed_stars: FixedStarsBundle;
  error?: string;
}

// ─── Clima cósmico ───

export interface VOCBundle {
  currently_voc: boolean;
  moon_sign: string;
  next_sign: string;
  sign_change_at_utc: string;
  last_exact_aspect?: {
    planet: string;
    aspect: string;
    datetime_utc: string;
  } | null;
  voc_window_utc?: [string, string] | null;
  weak_voc: boolean;
  weak_voc_reason?: string | null;
  error?: string;
}

export interface MoonPhaseBundle {
  timestamp_utc: string;
  moon_longitude: number;
  moon_sign: string;
  moon_degree_in_sign: number;
  sun_longitude: number;
  phase_name: string;
  phase_emoji: string;
  illumination_pct: number;
  diff_sun_moon: number;
  error?: string;
}

export interface PlanetaryHourBundle {
  current_hour?: {
    hour_number: number;
    kind: "day" | "night";
    planet: string;
    start_utc: string;
    end_utc: string;
    activities: string;
  };
  next_hour?: {
    hour_number: number;
    planet: string;
  } | null;
  day_ruler?: string;
  error?: string;
}

export interface MundaneClimateBundle {
  timestamp_utc: string;
  outer_planet_positions: Record<
    string,
    {
      sign: string;
      degree_in_sign: number;
      retrograde: boolean;
      longitude: number;
    }
  >;
  active_generational_cycles: Array<{
    cycle: string;
    range: string;
    domain: string;
  }>;
  next_jupiter_saturn_conjunction?: {
    date_utc: string;
    sign: string;
    element: string;
    is_great_mutation: boolean;
    longitude: number;
    previous_element?: string | null;
  } | null;
  error?: string;
}

export interface EclipseEntry {
  kind: "solar" | "lunar";
  type: string;
  datetime_utc: string;
  sun_sign?: string;
  sun_degree_in_sign?: number;
  moon_sign?: string;
  moon_degree_in_sign?: number;
  axis: string;
}

export interface EclipsesBundle {
  eclipses: EclipseEntry[];
  error?: string;
}

export interface CosmicWeatherResponse {
  timestamp_utc: string;
  location: { lat: number; lng: number; tz_str: string };
  mundane_climate: MundaneClimateBundle;
  eclipses: EclipsesBundle;
  void_of_course: VOCBundle;
  planetary_hour_now: PlanetaryHourBundle;
  moon_phase: MoonPhaseBundle;
}

// ─── Timeline personal ───

export interface TransitAspectEntry {
  transit_planet: string;
  natal_planet: string;
  aspect: string;
  orb: number;
  applying: boolean;
  transit_speed_category: "fast" | "medium" | "slow" | "other";
}

export interface TransitNowBundle {
  timestamp_utc: string;
  transit_positions: Record<
    string,
    {
      longitude: number;
      sign: string;
      degree_in_sign: number;
      speed_deg_per_day: number;
      retrograde: boolean;
      category: string;
    }
  >;
  transit_aspects: TransitAspectEntry[];
  retrogrades: Array<{
    planet: string;
    sign: string;
    degree_in_sign: number;
    speed: number;
  }>;
  error?: string;
}

export interface PlanetaryReturnBundle {
  type: string;
  return_date_utc?: string;
  return_data?: unknown;
  natal_saturn_longitude?: number;
  natal_jupiter_longitude?: number;
  years_from_now?: number;
  error?: string;
}

export interface PersonalTimelineResponse {
  subject_id: string;
  subject_name: string;
  transits_now: TransitNowBundle;
  upcoming_eclipses: EclipsesBundle;
  solar_return: PlanetaryReturnBundle;
  lunar_return: PlanetaryReturnBundle;
  saturn_return: PlanetaryReturnBundle;
  jupiter_return: PlanetaryReturnBundle;
}
