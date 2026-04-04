"""
Datos semilla para el catalogo maestro de alergenos.
Contiene datos completos y exhaustivos listos para produccion.
"""

ALLERGY_TYPES = [
    {"codigo": "medicamento", "nombre": "Medicamento", "nombre_en": "Medication", "icono": "pill", "color": "#EF4444", "orden": 1},
    {"codigo": "alimento", "nombre": "Alimento", "nombre_en": "Food", "icono": "apple", "color": "#F59E0B", "orden": 2},
    {"codigo": "ambiental", "nombre": "Ambiental", "nombre_en": "Environmental", "icono": "wind", "color": "#3B82F6", "orden": 3},
    {"codigo": "contacto", "nombre": "Contacto", "nombre_en": "Contact", "icono": "hand", "color": "#8B5CF6", "orden": 4},
    {"codigo": "insecto", "nombre": "Insecto", "nombre_en": "Insect", "icono": "bug", "color": "#EC4899", "orden": 5},
    {"codigo": "latex", "nombre": "Latex", "nombre_en": "Latex", "icono": "shield", "color": "#6366F1", "orden": 6},
    {"codigo": "otro", "nombre": "Otro", "nombre_en": "Other", "icono": "help-circle", "color": "#6B7280", "orden": 7},
]

ALLERGEN_SUBSTANCES = [
    # =========================================================================
    # MEDICAMENTOS (55+)
    # =========================================================================

    # --- Betalactamicos ---
    {
        "codigo": "SUST-0001", "nombre_principal": "Penicilina", "nombre_cientifico": "Penicillinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "betalactamicos",
        "codigo_atc": "J01CE01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0002", "nombre": "Amoxicilina", "probabilidad": 0.85},
            {"sustancia_codigo": "SUST-0003", "nombre": "Ampicilina", "probabilidad": 0.80},
            {"sustancia_codigo": "SUST-0004", "nombre": "Cefalexina", "probabilidad": 0.15},
            {"sustancia_codigo": "SUST-0008", "nombre": "Piperacilina", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0002", "nombre_principal": "Amoxicilina", "nombre_cientifico": "Amoxicillinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "betalactamicos",
        "codigo_atc": "J01CA04", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.85},
            {"sustancia_codigo": "SUST-0003", "nombre": "Ampicilina", "probabilidad": 0.75},
        ],
    },
    {
        "codigo": "SUST-0003", "nombre_principal": "Ampicilina", "nombre_cientifico": "Ampicillinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "betalactamicos",
        "codigo_atc": "J01CA01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.80},
            {"sustancia_codigo": "SUST-0002", "nombre": "Amoxicilina", "probabilidad": 0.75},
        ],
    },
    # --- Cefalosporinas ---
    {
        "codigo": "SUST-0004", "nombre_principal": "Cefalexina", "nombre_cientifico": "Cefalexinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_1a",
        "codigo_atc": "J01DB01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.15},
            {"sustancia_codigo": "SUST-0005", "nombre": "Cefazolina", "probabilidad": 0.60},
        ],
    },
    {
        "codigo": "SUST-0005", "nombre_principal": "Cefazolina", "nombre_cientifico": "Cefazolinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_1a",
        "codigo_atc": "J01DB04", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0004", "nombre": "Cefalexina", "probabilidad": 0.60},
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.15},
        ],
    },
    {
        "codigo": "SUST-0006", "nombre_principal": "Ceftriaxona", "nombre_cientifico": "Ceftriaxonum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_3a",
        "codigo_atc": "J01DD04", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.05},
            {"sustancia_codigo": "SUST-0007", "nombre": "Cefotaxima", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0007", "nombre_principal": "Cefotaxima", "nombre_cientifico": "Cefotaximum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_3a",
        "codigo_atc": "J01DD01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0006", "nombre": "Ceftriaxona", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0008", "nombre_principal": "Piperacilina", "nombre_cientifico": "Piperacillinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "betalactamicos",
        "codigo_atc": "J01CA12", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0009", "nombre_principal": "Cefuroxima", "nombre_cientifico": "Cefuroximum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_2a",
        "codigo_atc": "J01DC02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.10},
        ],
    },
    {
        "codigo": "SUST-0010", "nombre_principal": "Cefepima", "nombre_cientifico": "Cefepimum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "cefalosporinas_4a",
        "codigo_atc": "J01DE01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.03},
        ],
    },
    # --- Carbapenems ---
    {
        "codigo": "SUST-0011", "nombre_principal": "Meropenem", "nombre_cientifico": "Meropenemum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "carbapenems",
        "codigo_atc": "J01DH02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.10},
            {"sustancia_codigo": "SUST-0012", "nombre": "Imipenem", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0012", "nombre_principal": "Imipenem", "nombre_cientifico": "Imipenemum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "carbapenems",
        "codigo_atc": "J01DH51", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0011", "nombre": "Meropenem", "probabilidad": 0.50},
            {"sustancia_codigo": "SUST-0001", "nombre": "Penicilina", "probabilidad": 0.10},
        ],
    },
    # --- Sulfonamidas ---
    {
        "codigo": "SUST-0013", "nombre_principal": "Trimetoprim-Sulfametoxazol", "nombre_cientifico": "Co-trimoxazolum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "sulfonamidas",
        "codigo_atc": "J01EE01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0014", "nombre": "Sulfasalazina", "probabilidad": 0.40},
        ],
    },
    {
        "codigo": "SUST-0014", "nombre_principal": "Sulfasalazina", "nombre_cientifico": "Sulfasalazinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "sulfonamidas",
        "codigo_atc": "A07EC01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0013", "nombre": "Trimetoprim-Sulfametoxazol", "probabilidad": 0.40},
        ],
    },
    # --- Quinolonas ---
    {
        "codigo": "SUST-0015", "nombre_principal": "Ciprofloxacino", "nombre_cientifico": "Ciprofloxacinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "quinolonas",
        "codigo_atc": "J01MA02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0016", "nombre": "Levofloxacino", "probabilidad": 0.50},
            {"sustancia_codigo": "SUST-0017", "nombre": "Moxifloxacino", "probabilidad": 0.45},
        ],
    },
    {
        "codigo": "SUST-0016", "nombre_principal": "Levofloxacino", "nombre_cientifico": "Levofloxacinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "quinolonas",
        "codigo_atc": "J01MA12", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0015", "nombre": "Ciprofloxacino", "probabilidad": 0.50},
            {"sustancia_codigo": "SUST-0017", "nombre": "Moxifloxacino", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0017", "nombre_principal": "Moxifloxacino", "nombre_cientifico": "Moxifloxacinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "quinolonas",
        "codigo_atc": "J01MA14", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0015", "nombre": "Ciprofloxacino", "probabilidad": 0.45},
            {"sustancia_codigo": "SUST-0016", "nombre": "Levofloxacino", "probabilidad": 0.50},
        ],
    },
    # --- Macrolidos ---
    {
        "codigo": "SUST-0018", "nombre_principal": "Eritromicina", "nombre_cientifico": "Erythromycinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "macrolidos",
        "codigo_atc": "J01FA01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0019", "nombre": "Azitromicina", "probabilidad": 0.40},
            {"sustancia_codigo": "SUST-0020", "nombre": "Claritromicina", "probabilidad": 0.45},
        ],
    },
    {
        "codigo": "SUST-0019", "nombre_principal": "Azitromicina", "nombre_cientifico": "Azithromycinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "macrolidos",
        "codigo_atc": "J01FA10", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0018", "nombre": "Eritromicina", "probabilidad": 0.40},
            {"sustancia_codigo": "SUST-0020", "nombre": "Claritromicina", "probabilidad": 0.40},
        ],
    },
    {
        "codigo": "SUST-0020", "nombre_principal": "Claritromicina", "nombre_cientifico": "Clarithromycinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "macrolidos",
        "codigo_atc": "J01FA09", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0018", "nombre": "Eritromicina", "probabilidad": 0.45},
            {"sustancia_codigo": "SUST-0019", "nombre": "Azitromicina", "probabilidad": 0.40},
        ],
    },
    # --- AINEs ---
    {
        "codigo": "SUST-0021", "nombre_principal": "Aspirina", "nombre_cientifico": "Acidum acetylsalicylicum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "salicilatos",
        "codigo_atc": "N02BA01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0022", "nombre": "Ibuprofeno", "probabilidad": 0.25},
            {"sustancia_codigo": "SUST-0023", "nombre": "Naproxeno", "probabilidad": 0.25},
            {"sustancia_codigo": "SUST-0024", "nombre": "Diclofenaco", "probabilidad": 0.20},
        ],
    },
    {
        "codigo": "SUST-0022", "nombre_principal": "Ibuprofeno", "nombre_cientifico": "Ibuprofenum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "acidos_propionicos",
        "codigo_atc": "M01AE01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0021", "nombre": "Aspirina", "probabilidad": 0.25},
            {"sustancia_codigo": "SUST-0023", "nombre": "Naproxeno", "probabilidad": 0.60},
        ],
    },
    {
        "codigo": "SUST-0023", "nombre_principal": "Naproxeno", "nombre_cientifico": "Naproxenum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "acidos_propionicos",
        "codigo_atc": "M01AE02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0022", "nombre": "Ibuprofeno", "probabilidad": 0.60},
            {"sustancia_codigo": "SUST-0021", "nombre": "Aspirina", "probabilidad": 0.25},
        ],
    },
    {
        "codigo": "SUST-0024", "nombre_principal": "Diclofenaco", "nombre_cientifico": "Diclofenacum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "acidos_aceticos",
        "codigo_atc": "M01AB05", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0021", "nombre": "Aspirina", "probabilidad": 0.20},
            {"sustancia_codigo": "SUST-0025", "nombre": "Ketorolaco", "probabilidad": 0.45},
        ],
    },
    {
        "codigo": "SUST-0025", "nombre_principal": "Ketorolaco", "nombre_cientifico": "Ketorolacum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "acidos_aceticos",
        "codigo_atc": "M01AB15", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0024", "nombre": "Diclofenaco", "probabilidad": 0.45},
        ],
    },
    {
        "codigo": "SUST-0026", "nombre_principal": "Piroxicam", "nombre_cientifico": "Piroxicamum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "oxicams",
        "codigo_atc": "M01AC01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0027", "nombre": "Meloxicam", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0027", "nombre_principal": "Meloxicam", "nombre_cientifico": "Meloxicamum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "oxicams",
        "codigo_atc": "M01AC06", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0026", "nombre": "Piroxicam", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0028", "nombre_principal": "Celecoxib", "nombre_cientifico": "Celecoxibum",
        "tipo_alergia": "medicamento", "grupo": "aines", "subgrupo": "coxibs",
        "codigo_atc": "M01AH01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    # --- Opioides ---
    {
        "codigo": "SUST-0029", "nombre_principal": "Morfina", "nombre_cientifico": "Morphinum",
        "tipo_alergia": "medicamento", "grupo": "opioides", "subgrupo": "opioides_naturales",
        "codigo_atc": "N02AA01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0030", "nombre": "Codeina", "probabilidad": 0.70},
            {"sustancia_codigo": "SUST-0032", "nombre": "Meperidina", "probabilidad": 0.10},
        ],
    },
    {
        "codigo": "SUST-0030", "nombre_principal": "Codeina", "nombre_cientifico": "Codeinum",
        "tipo_alergia": "medicamento", "grupo": "opioides", "subgrupo": "opioides_naturales",
        "codigo_atc": "R05DA04", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0029", "nombre": "Morfina", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0031", "nombre_principal": "Tramadol", "nombre_cientifico": "Tramadolum",
        "tipo_alergia": "medicamento", "grupo": "opioides", "subgrupo": "opioides_sinteticos",
        "codigo_atc": "N02AX02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0032", "nombre_principal": "Meperidina", "nombre_cientifico": "Pethidinum",
        "tipo_alergia": "medicamento", "grupo": "opioides", "subgrupo": "opioides_sinteticos",
        "codigo_atc": "N02AB02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0029", "nombre": "Morfina", "probabilidad": 0.10},
        ],
    },
    # --- Anestesicos Locales ---
    {
        "codigo": "SUST-0033", "nombre_principal": "Lidocaina", "nombre_cientifico": "Lidocainum",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_locales", "subgrupo": "amidas",
        "codigo_atc": "N01BB02", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0034", "nombre": "Bupivacaina", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0034", "nombre_principal": "Bupivacaina", "nombre_cientifico": "Bupivacainum",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_locales", "subgrupo": "amidas",
        "codigo_atc": "N01BB01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0033", "nombre": "Lidocaina", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0035", "nombre_principal": "Procaina", "nombre_cientifico": "Procainum",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_locales", "subgrupo": "esteres",
        "codigo_atc": "N01BA02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    # --- Anestesicos Generales ---
    {
        "codigo": "SUST-0036", "nombre_principal": "Propofol", "nombre_cientifico": "Propofolum",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_generales", "subgrupo": "intravenosos",
        "codigo_atc": "N01AX10", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0037", "nombre_principal": "Tiopental", "nombre_cientifico": "Thiopentalum",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_generales", "subgrupo": "barbituricos",
        "codigo_atc": "N01AF03", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0038", "nombre_principal": "Suxametonio", "nombre_cientifico": "Suxamethonium",
        "tipo_alergia": "medicamento", "grupo": "anestesicos_generales", "subgrupo": "relajantes_musculares",
        "codigo_atc": "M03AB01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    # --- Medios de Contraste ---
    {
        "codigo": "SUST-0039", "nombre_principal": "Medio de contraste yodado", "nombre_cientifico": None,
        "tipo_alergia": "medicamento", "grupo": "medios_contraste", "subgrupo": "yodados",
        "codigo_atc": "V08A", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0040", "nombre_principal": "Gadolinio", "nombre_cientifico": "Gadolinium",
        "tipo_alergia": "medicamento", "grupo": "medios_contraste", "subgrupo": "gadolinio",
        "codigo_atc": "V08CA", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    # --- Anticonvulsivantes ---
    {
        "codigo": "SUST-0041", "nombre_principal": "Fenitoina", "nombre_cientifico": "Phenytoinum",
        "tipo_alergia": "medicamento", "grupo": "anticonvulsivantes", "subgrupo": "hidantoinas",
        "codigo_atc": "N03AB02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0042", "nombre": "Carbamazepina", "probabilidad": 0.40},
        ],
    },
    {
        "codigo": "SUST-0042", "nombre_principal": "Carbamazepina", "nombre_cientifico": "Carbamazepinum",
        "tipo_alergia": "medicamento", "grupo": "anticonvulsivantes", "subgrupo": "iminodibencilos",
        "codigo_atc": "N03AF01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0041", "nombre": "Fenitoina", "probabilidad": 0.40},
            {"sustancia_codigo": "SUST-0043", "nombre": "Lamotrigina", "probabilidad": 0.10},
        ],
    },
    {
        "codigo": "SUST-0043", "nombre_principal": "Lamotrigina", "nombre_cientifico": "Lamotriginum",
        "tipo_alergia": "medicamento", "grupo": "anticonvulsivantes", "subgrupo": "triazinas",
        "codigo_atc": "N03AX09", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    # --- Quimioterapicos ---
    {
        "codigo": "SUST-0044", "nombre_principal": "Cisplatino", "nombre_cientifico": "Cisplatinum",
        "tipo_alergia": "medicamento", "grupo": "quimioterapicos", "subgrupo": "compuestos_platino",
        "codigo_atc": "L01XA01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0045", "nombre": "Carboplatino", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0045", "nombre_principal": "Carboplatino", "nombre_cientifico": "Carboplatinum",
        "tipo_alergia": "medicamento", "grupo": "quimioterapicos", "subgrupo": "compuestos_platino",
        "codigo_atc": "L01XA02", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0044", "nombre": "Cisplatino", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0046", "nombre_principal": "Paclitaxel", "nombre_cientifico": "Paclitaxelum",
        "tipo_alergia": "medicamento", "grupo": "quimioterapicos", "subgrupo": "taxanos",
        "codigo_atc": "L01CD01", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0047", "nombre": "Docetaxel", "probabilidad": 0.20},
        ],
    },
    {
        "codigo": "SUST-0047", "nombre_principal": "Docetaxel", "nombre_cientifico": "Docetaxelum",
        "tipo_alergia": "medicamento", "grupo": "quimioterapicos", "subgrupo": "taxanos",
        "codigo_atc": "L01CD02", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0046", "nombre": "Paclitaxel", "probabilidad": 0.20},
        ],
    },
    # --- Biologicos ---
    {
        "codigo": "SUST-0048", "nombre_principal": "Rituximab", "nombre_cientifico": "Rituximabum",
        "tipo_alergia": "medicamento", "grupo": "biologicos", "subgrupo": "anticuerpos_monoclonales",
        "codigo_atc": "L01XC02", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0049", "nombre_principal": "Infliximab", "nombre_cientifico": "Infliximabum",
        "tipo_alergia": "medicamento", "grupo": "biologicos", "subgrupo": "anticuerpos_monoclonales",
        "codigo_atc": "L04AB02", "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    # --- Otros medicamentos ---
    {
        "codigo": "SUST-0055", "nombre_principal": "Insulina humana", "nombre_cientifico": "Insulinum humanum",
        "tipo_alergia": "medicamento", "grupo": "hormonas", "subgrupo": "insulinas",
        "codigo_atc": "A10AB01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0056", "nombre_principal": "Heparina", "nombre_cientifico": "Heparinum",
        "tipo_alergia": "medicamento", "grupo": "anticoagulantes", "subgrupo": "heparinas",
        "codigo_atc": "B01AB01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0057", "nombre": "Enoxaparina", "probabilidad": 0.05},
        ],
    },
    {
        "codigo": "SUST-0057", "nombre_principal": "Enoxaparina", "nombre_cientifico": "Enoxaparinum",
        "tipo_alergia": "medicamento", "grupo": "anticoagulantes", "subgrupo": "heparinas_bajo_peso",
        "codigo_atc": "B01AB05", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0056", "nombre": "Heparina", "probabilidad": 0.05},
        ],
    },
    {
        "codigo": "SUST-0058", "nombre_principal": "Acetaminofen", "nombre_cientifico": "Paracetamolum",
        "tipo_alergia": "medicamento", "grupo": "analgesicos", "subgrupo": "para_aminofenoles",
        "codigo_atc": "N02BE01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0059", "nombre_principal": "Dipirona", "nombre_cientifico": "Metamizolum",
        "tipo_alergia": "medicamento", "grupo": "analgesicos", "subgrupo": "pirazolonas",
        "codigo_atc": "N02BB02", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0060", "nombre_principal": "Vancomicina", "nombre_cientifico": "Vancomycinum",
        "tipo_alergia": "medicamento", "grupo": "antibioticos", "subgrupo": "glucopeptidos",
        "codigo_atc": "J01XA01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0061", "nombre_principal": "Metformina", "nombre_cientifico": "Metforminum",
        "tipo_alergia": "medicamento", "grupo": "antidiabeticos", "subgrupo": "biguanidas",
        "codigo_atc": "A10BA02", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0062", "nombre_principal": "Alopurinol", "nombre_cientifico": "Allopurinolum",
        "tipo_alergia": "medicamento", "grupo": "antigotosos", "subgrupo": "inhibidores_xantina_oxidasa",
        "codigo_atc": "M04AA01", "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0063", "nombre_principal": "Metoclopramida", "nombre_cientifico": "Metoclopramidum",
        "tipo_alergia": "medicamento", "grupo": "antiemeticos", "subgrupo": "benzamidas",
        "codigo_atc": "A03FA01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0064", "nombre_principal": "Omeprazol", "nombre_cientifico": "Omeprazolum",
        "tipo_alergia": "medicamento", "grupo": "antiulcerosos", "subgrupo": "inhibidores_bomba_protones",
        "codigo_atc": "A02BC01", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0065", "nombre_principal": "Ranitidina", "nombre_cientifico": "Ranitidinum",
        "tipo_alergia": "medicamento", "grupo": "antiulcerosos", "subgrupo": "antagonistas_h2",
        "codigo_atc": "A02BA02", "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },

    # =========================================================================
    # ALIMENTOS (35+)
    # =========================================================================
    {
        "codigo": "SUST-0050", "nombre_principal": "Mani", "nombre_cientifico": "Arachis hypogaea",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "leguminosas",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0070", "nombre": "Soya", "probabilidad": 0.05},
        ],
    },
    {
        "codigo": "SUST-0051", "nombre_principal": "Leche de vaca", "nombre_cientifico": None,
        "tipo_alergia": "alimento", "grupo": "lacteos", "subgrupo": "leche",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0052", "nombre_principal": "Huevo", "nombre_cientifico": None,
        "tipo_alergia": "alimento", "grupo": "huevos", "subgrupo": "huevo_gallina",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0053", "nombre_principal": "Trigo", "nombre_cientifico": "Triticum aestivum",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "gluten",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0054", "nombre_principal": "Nuez", "nombre_cientifico": "Juglans regia",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0066", "nombre": "Almendra", "probabilidad": 0.30},
            {"sustancia_codigo": "SUST-0067", "nombre": "Avellana", "probabilidad": 0.35},
        ],
    },
    {
        "codigo": "SUST-0066", "nombre_principal": "Almendra", "nombre_cientifico": "Prunus dulcis",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0054", "nombre": "Nuez", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0067", "nombre_principal": "Avellana", "nombre_cientifico": "Corylus avellana",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0054", "nombre": "Nuez", "probabilidad": 0.35},
        ],
    },
    {
        "codigo": "SUST-0068", "nombre_principal": "Castana", "nombre_cientifico": "Castanea sativa",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0069", "nombre_principal": "Pistacho", "nombre_cientifico": "Pistacia vera",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0085", "nombre": "Anacardo", "probabilidad": 0.60},
        ],
    },
    {
        "codigo": "SUST-0070", "nombre_principal": "Soya", "nombre_cientifico": "Glycine max",
        "tipo_alergia": "alimento", "grupo": "leguminosas", "subgrupo": "soya",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0050", "nombre": "Mani", "probabilidad": 0.05},
        ],
    },
    {
        "codigo": "SUST-0071", "nombre_principal": "Camaron", "nombre_cientifico": "Penaeus spp.",
        "tipo_alergia": "alimento", "grupo": "mariscos", "subgrupo": "crustaceos",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0072", "nombre": "Cangrejo", "probabilidad": 0.75},
            {"sustancia_codigo": "SUST-0073", "nombre": "Langosta", "probabilidad": 0.75},
        ],
    },
    {
        "codigo": "SUST-0072", "nombre_principal": "Cangrejo", "nombre_cientifico": "Cancer spp.",
        "tipo_alergia": "alimento", "grupo": "mariscos", "subgrupo": "crustaceos",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0071", "nombre": "Camaron", "probabilidad": 0.75},
            {"sustancia_codigo": "SUST-0073", "nombre": "Langosta", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0073", "nombre_principal": "Langosta", "nombre_cientifico": "Homarus spp.",
        "tipo_alergia": "alimento", "grupo": "mariscos", "subgrupo": "crustaceos",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0071", "nombre": "Camaron", "probabilidad": 0.75},
            {"sustancia_codigo": "SUST-0072", "nombre": "Cangrejo", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0074", "nombre_principal": "Pescado", "nombre_cientifico": None,
        "tipo_alergia": "alimento", "grupo": "pescados", "subgrupo": "pescados",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0075", "nombre_principal": "Ajonjoli", "nombre_cientifico": "Sesamum indicum",
        "tipo_alergia": "alimento", "grupo": "semillas", "subgrupo": "sesamo",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0076", "nombre_principal": "Mostaza", "nombre_cientifico": "Sinapis alba",
        "tipo_alergia": "alimento", "grupo": "especias", "subgrupo": "cruciferas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0077", "nombre_principal": "Apio", "nombre_cientifico": "Apium graveolens",
        "tipo_alergia": "alimento", "grupo": "verduras", "subgrupo": "umbeliferas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0078", "nombre_principal": "Altramuz", "nombre_cientifico": "Lupinus albus",
        "tipo_alergia": "alimento", "grupo": "leguminosas", "subgrupo": "lupino",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0050", "nombre": "Mani", "probabilidad": 0.15},
        ],
    },
    {
        "codigo": "SUST-0079", "nombre_principal": "Kiwi", "nombre_cientifico": "Actinidia deliciosa",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "frutas_tropicales",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0100", "nombre": "Latex natural", "probabilidad": 0.35},
            {"sustancia_codigo": "SUST-0083", "nombre": "Banana", "probabilidad": 0.30},
        ],
    },
    {
        "codigo": "SUST-0080", "nombre_principal": "Durazno", "nombre_cientifico": "Prunus persica",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "rosaceas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0081", "nombre": "Manzana", "probabilidad": 0.40},
        ],
    },
    {
        "codigo": "SUST-0081", "nombre_principal": "Manzana", "nombre_cientifico": "Malus domestica",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "rosaceas",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0080", "nombre": "Durazno", "probabilidad": 0.40},
        ],
    },
    {
        "codigo": "SUST-0082", "nombre_principal": "Fresa", "nombre_cientifico": "Fragaria ananassa",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "rosaceas",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0083", "nombre_principal": "Banana", "nombre_cientifico": "Musa paradisiaca",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "frutas_tropicales",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0100", "nombre": "Latex natural", "probabilidad": 0.45},
            {"sustancia_codigo": "SUST-0084", "nombre": "Aguacate", "probabilidad": 0.35},
        ],
    },
    {
        "codigo": "SUST-0084", "nombre_principal": "Aguacate", "nombre_cientifico": "Persea americana",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "frutas_tropicales",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0100", "nombre": "Latex natural", "probabilidad": 0.35},
            {"sustancia_codigo": "SUST-0083", "nombre": "Banana", "probabilidad": 0.35},
        ],
    },
    {
        "codigo": "SUST-0085", "nombre_principal": "Anacardo", "nombre_cientifico": "Anacardium occidentale",
        "tipo_alergia": "alimento", "grupo": "frutos_secos", "subgrupo": "nueces_arbol",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0069", "nombre": "Pistacho", "probabilidad": 0.60},
        ],
    },
    {
        "codigo": "SUST-0086", "nombre_principal": "Mango", "nombre_cientifico": "Mangifera indica",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "frutas_tropicales",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0087", "nombre_principal": "Chocolate", "nombre_cientifico": "Theobroma cacao",
        "tipo_alergia": "alimento", "grupo": "otros_alimentos", "subgrupo": "cacao",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0088", "nombre_principal": "Miel", "nombre_cientifico": None,
        "tipo_alergia": "alimento", "grupo": "otros_alimentos", "subgrupo": "endulzantes_naturales",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0089", "nombre_principal": "Gluten", "nombre_cientifico": None,
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "proteinas_cereales",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0053", "nombre": "Trigo", "probabilidad": 0.90},
        ],
    },
    {
        "codigo": "SUST-0101", "nombre_principal": "Cebada", "nombre_cientifico": "Hordeum vulgare",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "cereales_gluten",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0053", "nombre": "Trigo", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0102", "nombre_principal": "Centeno", "nombre_cientifico": "Secale cereale",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "cereales_gluten",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0053", "nombre": "Trigo", "probabilidad": 0.55},
        ],
    },
    {
        "codigo": "SUST-0103", "nombre_principal": "Avena", "nombre_cientifico": "Avena sativa",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "cereales_gluten",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0104", "nombre_principal": "Tomate", "nombre_cientifico": "Solanum lycopersicum",
        "tipo_alergia": "alimento", "grupo": "verduras", "subgrupo": "solanaceas",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0105", "nombre_principal": "Maiz", "nombre_cientifico": "Zea mays",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "cereales_sin_gluten",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0135", "nombre_principal": "Arroz", "nombre_cientifico": "Oryza sativa",
        "tipo_alergia": "alimento", "grupo": "cereales", "subgrupo": "cereales_sin_gluten",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0136", "nombre_principal": "Cereza", "nombre_cientifico": "Prunus avium",
        "tipo_alergia": "alimento", "grupo": "frutas", "subgrupo": "rosaceas",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0080", "nombre": "Durazno", "probabilidad": 0.40},
        ],
    },

    # =========================================================================
    # AMBIENTALES (22)
    # =========================================================================
    {
        "codigo": "SUST-0090", "nombre_principal": "Polen de gramineas", "nombre_cientifico": "Poaceae",
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "gramineas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0091", "nombre_principal": "Polen de arboles", "nombre_cientifico": None,
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "arboles",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0092", "nombre_principal": "Polen de malezas", "nombre_cientifico": None,
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "malezas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0093", "nombre_principal": "Acaro del polvo (D. pteronyssinus)", "nombre_cientifico": "Dermatophagoides pteronyssinus",
        "tipo_alergia": "ambiental", "grupo": "acaros", "subgrupo": "acaros_polvo",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0094", "nombre": "Acaro del polvo (D. farinae)", "probabilidad": 0.80},
        ],
    },
    {
        "codigo": "SUST-0094", "nombre_principal": "Acaro del polvo (D. farinae)", "nombre_cientifico": "Dermatophagoides farinae",
        "tipo_alergia": "ambiental", "grupo": "acaros", "subgrupo": "acaros_polvo",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0093", "nombre": "Acaro del polvo (D. pteronyssinus)", "probabilidad": 0.80},
        ],
    },
    {
        "codigo": "SUST-0095", "nombre_principal": "Pelo/caspa de gato", "nombre_cientifico": "Felis domesticus (Fel d 1)",
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "mascotas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0096", "nombre_principal": "Pelo/caspa de perro", "nombre_cientifico": "Canis familiaris (Can f 1)",
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "mascotas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0097", "nombre_principal": "Pelo de caballo", "nombre_cientifico": "Equus caballus (Equ c)",
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "equinos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0106", "nombre_principal": "Aspergillus", "nombre_cientifico": "Aspergillus fumigatus",
        "tipo_alergia": "ambiental", "grupo": "hongos", "subgrupo": "mohos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0107", "nombre_principal": "Alternaria", "nombre_cientifico": "Alternaria alternata",
        "tipo_alergia": "ambiental", "grupo": "hongos", "subgrupo": "mohos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0108", "nombre_principal": "Cladosporium", "nombre_cientifico": "Cladosporium herbarum",
        "tipo_alergia": "ambiental", "grupo": "hongos", "subgrupo": "mohos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0109", "nombre_principal": "Penicillium", "nombre_cientifico": "Penicillium notatum",
        "tipo_alergia": "ambiental", "grupo": "hongos", "subgrupo": "mohos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0110", "nombre_principal": "Cucaracha", "nombre_cientifico": "Blattella germanica",
        "tipo_alergia": "ambiental", "grupo": "insectos_ambientales", "subgrupo": "cucarachas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0111", "nombre_principal": "Polen de ambrosia", "nombre_cientifico": "Ambrosia artemisiifolia",
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "malezas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0112", "nombre_principal": "Polen de abedul", "nombre_cientifico": "Betula verrucosa",
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "arboles",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0081", "nombre": "Manzana", "probabilidad": 0.50},
        ],
    },
    {
        "codigo": "SUST-0113", "nombre_principal": "Polen de olivo", "nombre_cientifico": "Olea europaea",
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "arboles",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0114", "nombre_principal": "Polen de cipres", "nombre_cientifico": "Cupressus sempervirens",
        "tipo_alergia": "ambiental", "grupo": "polen", "subgrupo": "arboles",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0115", "nombre_principal": "Polvo de casa", "nombre_cientifico": None,
        "tipo_alergia": "ambiental", "grupo": "acaros", "subgrupo": "polvo",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0093", "nombre": "Acaro del polvo (D. pteronyssinus)", "probabilidad": 0.70},
        ],
    },
    {
        "codigo": "SUST-0116", "nombre_principal": "Plumas de ave", "nombre_cientifico": None,
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "aves",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0117", "nombre_principal": "Pelo de hamster", "nombre_cientifico": "Mesocricetus auratus",
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "roedores",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0118", "nombre_principal": "Pelo de conejo", "nombre_cientifico": "Oryctolagus cuniculus",
        "tipo_alergia": "ambiental", "grupo": "animales", "subgrupo": "lagomorfos",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0119", "nombre_principal": "Humo de tabaco", "nombre_cientifico": None,
        "tipo_alergia": "ambiental", "grupo": "irritantes", "subgrupo": "humo",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },

    # =========================================================================
    # CONTACTO (11)
    # =========================================================================
    {
        "codigo": "SUST-0120", "nombre_principal": "Niquel", "nombre_cientifico": "Niccolum",
        "tipo_alergia": "contacto", "grupo": "metales", "subgrupo": "metales_pesados",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0122", "nombre": "Cobalto", "probabilidad": 0.25},
        ],
    },
    {
        "codigo": "SUST-0121", "nombre_principal": "Cromo", "nombre_cientifico": "Chromium",
        "tipo_alergia": "contacto", "grupo": "metales", "subgrupo": "metales_pesados",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0122", "nombre_principal": "Cobalto", "nombre_cientifico": "Cobaltum",
        "tipo_alergia": "contacto", "grupo": "metales", "subgrupo": "metales_pesados",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0120", "nombre": "Niquel", "probabilidad": 0.25},
        ],
    },
    {
        "codigo": "SUST-0123", "nombre_principal": "Formaldehido", "nombre_cientifico": "Formaldehydum",
        "tipo_alergia": "contacto", "grupo": "quimicos", "subgrupo": "aldehidos",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0124", "nombre_principal": "Parafenilendiamina (PPD)", "nombre_cientifico": "p-Phenylenediamine",
        "tipo_alergia": "contacto", "grupo": "quimicos", "subgrupo": "aminas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0125", "nombre_principal": "Perfumes / Fragancias", "nombre_cientifico": None,
        "tipo_alergia": "contacto", "grupo": "cosmeticos", "subgrupo": "fragancias",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0126", "nombre_principal": "Parabenos", "nombre_cientifico": None,
        "tipo_alergia": "contacto", "grupo": "cosmeticos", "subgrupo": "conservantes",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0127", "nombre_principal": "Lanolina", "nombre_cientifico": "Adeps lanae",
        "tipo_alergia": "contacto", "grupo": "cosmeticos", "subgrupo": "emolientes",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0128", "nombre_principal": "Balsamo del Peru", "nombre_cientifico": "Myroxylon pereirae",
        "tipo_alergia": "contacto", "grupo": "resinas", "subgrupo": "balsamos",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0129", "nombre_principal": "Resina epoxi", "nombre_cientifico": None,
        "tipo_alergia": "contacto", "grupo": "quimicos", "subgrupo": "resinas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0130", "nombre_principal": "Mercurio (Timerosal)", "nombre_cientifico": "Thiomersalum",
        "tipo_alergia": "contacto", "grupo": "metales", "subgrupo": "conservantes",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },

    # =========================================================================
    # INSECTOS (6)
    # =========================================================================
    {
        "codigo": "SUST-0098", "nombre_principal": "Veneno de abeja", "nombre_cientifico": "Apis mellifera",
        "tipo_alergia": "insecto", "grupo": "himenopteros", "subgrupo": "abejas",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0099", "nombre": "Veneno de avispa", "probabilidad": 0.10},
        ],
    },
    {
        "codigo": "SUST-0099", "nombre_principal": "Veneno de avispa", "nombre_cientifico": "Vespula spp.",
        "tipo_alergia": "insecto", "grupo": "himenopteros", "subgrupo": "avispas",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0098", "nombre": "Veneno de abeja", "probabilidad": 0.10},
        ],
    },
    {
        "codigo": "SUST-0131", "nombre_principal": "Hormiga roja de fuego", "nombre_cientifico": "Solenopsis invicta",
        "tipo_alergia": "insecto", "grupo": "himenopteros", "subgrupo": "hormigas",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0132", "nombre_principal": "Mosquito", "nombre_cientifico": "Culicidae",
        "tipo_alergia": "insecto", "grupo": "dipteros", "subgrupo": "mosquitos",
        "codigo_atc": None, "nivel_riesgo_base": "bajo", "puede_causar_anafilaxia": False,
        "reactividad_cruzada": [],
    },
    {
        "codigo": "SUST-0133", "nombre_principal": "Avispon", "nombre_cientifico": "Vespa crabro",
        "tipo_alergia": "insecto", "grupo": "himenopteros", "subgrupo": "avispas",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0099", "nombre": "Veneno de avispa", "probabilidad": 0.60},
        ],
    },
    {
        "codigo": "SUST-0134", "nombre_principal": "Garrapata", "nombre_cientifico": "Ixodidae",
        "tipo_alergia": "insecto", "grupo": "acaros", "subgrupo": "garrapatas",
        "codigo_atc": None, "nivel_riesgo_base": "medio", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [],
    },

    # =========================================================================
    # LATEX (1)
    # =========================================================================
    {
        "codigo": "SUST-0100", "nombre_principal": "Latex natural", "nombre_cientifico": "Hevea brasiliensis",
        "tipo_alergia": "latex", "grupo": "latex", "subgrupo": "caucho_natural",
        "codigo_atc": None, "nivel_riesgo_base": "alto", "puede_causar_anafilaxia": True,
        "reactividad_cruzada": [
            {"sustancia_codigo": "SUST-0083", "nombre": "Banana", "probabilidad": 0.45},
            {"sustancia_codigo": "SUST-0084", "nombre": "Aguacate", "probabilidad": 0.35},
            {"sustancia_codigo": "SUST-0079", "nombre": "Kiwi", "probabilidad": 0.35},
            {"sustancia_codigo": "SUST-0068", "nombre": "Castana", "probabilidad": 0.20},
        ],
    },
]


# =========================================================================
# ALIASES (150+)
# =========================================================================

ALLERGEN_ALIASES = [
    # --- Penicilina (SUST-0001) ---
    {"sustancia_codigo": "SUST-0001", "alias": "Penicillin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0001", "alias": "PNC", "idioma": "es", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0001", "alias": "Pen V", "idioma": "es", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0001", "alias": "Penicilina V", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0001", "alias": "Fenoximetilpenicilina", "idioma": "es", "tipo_alias": "cientifico"},
    {"sustancia_codigo": "SUST-0001", "alias": "Bencilpenicilina", "idioma": "es", "tipo_alias": "cientifico"},
    {"sustancia_codigo": "SUST-0001", "alias": "Penicilina G", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Amoxicilina (SUST-0002) ---
    {"sustancia_codigo": "SUST-0002", "alias": "Amoxicillin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0002", "alias": "Amoxil", "idioma": "es", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0002", "alias": "Trimox", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0002", "alias": "Augmentin", "idioma": "es", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0002", "alias": "Amoxicilina + Acido clavulanico", "idioma": "es", "tipo_alias": "combinacion"},
    # --- Ampicilina (SUST-0003) ---
    {"sustancia_codigo": "SUST-0003", "alias": "Ampicillin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0003", "alias": "Ampicilina + Sulbactam", "idioma": "es", "tipo_alias": "combinacion"},
    {"sustancia_codigo": "SUST-0003", "alias": "Unasyn", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Cefalexina (SUST-0004) ---
    {"sustancia_codigo": "SUST-0004", "alias": "Cephalexin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0004", "alias": "Keflex", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Ceftriaxona (SUST-0006) ---
    {"sustancia_codigo": "SUST-0006", "alias": "Ceftriaxone", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0006", "alias": "Rocephin", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- TMP-SMX (SUST-0013) ---
    {"sustancia_codigo": "SUST-0013", "alias": "Bactrim", "idioma": "es", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0013", "alias": "TMP-SMX", "idioma": "en", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0013", "alias": "Cotrimoxazol", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0013", "alias": "Sulfa", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0013", "alias": "Trimetoprim Sulfa", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Ciprofloxacino (SUST-0015) ---
    {"sustancia_codigo": "SUST-0015", "alias": "Ciprofloxacin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0015", "alias": "Cipro", "idioma": "es", "tipo_alias": "abreviatura"},
    # --- Levofloxacino (SUST-0016) ---
    {"sustancia_codigo": "SUST-0016", "alias": "Levofloxacin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0016", "alias": "Levaquin", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Azitromicina (SUST-0019) ---
    {"sustancia_codigo": "SUST-0019", "alias": "Azithromycin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0019", "alias": "Zithromax", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0019", "alias": "Z-Pack", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Claritromicina (SUST-0020) ---
    {"sustancia_codigo": "SUST-0020", "alias": "Clarithromycin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0020", "alias": "Biaxin", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Aspirina (SUST-0021) ---
    {"sustancia_codigo": "SUST-0021", "alias": "Aspirin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0021", "alias": "ASA", "idioma": "es", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0021", "alias": "Acido acetilsalicilico", "idioma": "es", "tipo_alias": "cientifico"},
    {"sustancia_codigo": "SUST-0021", "alias": "AAS", "idioma": "es", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0021", "alias": "Ecotrin", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Ibuprofeno (SUST-0022) ---
    {"sustancia_codigo": "SUST-0022", "alias": "Ibuprofen", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0022", "alias": "Advil", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0022", "alias": "Motrin", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0022", "alias": "Brufen", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Naproxeno (SUST-0023) ---
    {"sustancia_codigo": "SUST-0023", "alias": "Naproxen", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0023", "alias": "Aleve", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0023", "alias": "Naprosyn", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Diclofenaco (SUST-0024) ---
    {"sustancia_codigo": "SUST-0024", "alias": "Diclofenac", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0024", "alias": "Voltaren", "idioma": "es", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0024", "alias": "Cataflam", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Ketorolaco (SUST-0025) ---
    {"sustancia_codigo": "SUST-0025", "alias": "Ketorolac", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0025", "alias": "Toradol", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Morfina (SUST-0029) ---
    {"sustancia_codigo": "SUST-0029", "alias": "Morphine", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0029", "alias": "MS Contin", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Codeina (SUST-0030) ---
    {"sustancia_codigo": "SUST-0030", "alias": "Codeine", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Tramadol (SUST-0031) ---
    {"sustancia_codigo": "SUST-0031", "alias": "Ultram", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0031", "alias": "Tramal", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Lidocaina (SUST-0033) ---
    {"sustancia_codigo": "SUST-0033", "alias": "Lidocaine", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0033", "alias": "Xylocaine", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0033", "alias": "Xilocaina", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Propofol (SUST-0036) ---
    {"sustancia_codigo": "SUST-0036", "alias": "Diprivan", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Medio de contraste (SUST-0039) ---
    {"sustancia_codigo": "SUST-0039", "alias": "Contraste yodado", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0039", "alias": "Iodinated contrast", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0039", "alias": "Contraste IV", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0039", "alias": "Iohexol", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0039", "alias": "Iopamidol", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0039", "alias": "Omnipaque", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Fenitoina (SUST-0041) ---
    {"sustancia_codigo": "SUST-0041", "alias": "Phenytoin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0041", "alias": "Dilantin", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0041", "alias": "Epamin", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Carbamazepina (SUST-0042) ---
    {"sustancia_codigo": "SUST-0042", "alias": "Carbamazepine", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0042", "alias": "Tegretol", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Lamotrigina (SUST-0043) ---
    {"sustancia_codigo": "SUST-0043", "alias": "Lamotrigine", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0043", "alias": "Lamictal", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Cisplatino (SUST-0044) ---
    {"sustancia_codigo": "SUST-0044", "alias": "Cisplatin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0044", "alias": "Platinol", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Paclitaxel (SUST-0046) ---
    {"sustancia_codigo": "SUST-0046", "alias": "Taxol", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Rituximab (SUST-0048) ---
    {"sustancia_codigo": "SUST-0048", "alias": "Rituxan", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0048", "alias": "MabThera", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Infliximab (SUST-0049) ---
    {"sustancia_codigo": "SUST-0049", "alias": "Remicade", "idioma": "en", "tipo_alias": "nombre_comercial"},

    # --- Mani (SUST-0050) ---
    {"sustancia_codigo": "SUST-0050", "alias": "Cacahuate", "idioma": "es", "tipo_alias": "nombre_comun", "region": "MX"},
    {"sustancia_codigo": "SUST-0050", "alias": "Cacahuete", "idioma": "es", "tipo_alias": "nombre_comun", "region": "ES"},
    {"sustancia_codigo": "SUST-0050", "alias": "Peanut", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0050", "alias": "Groundnut", "idioma": "en", "tipo_alias": "nombre_comun", "region": "UK"},
    {"sustancia_codigo": "SUST-0050", "alias": "Arachis hypogaea", "idioma": "la", "tipo_alias": "cientifico"},
    {"sustancia_codigo": "SUST-0050", "alias": "Mantequilla de mani", "idioma": "es", "tipo_alias": "derivado"},
    {"sustancia_codigo": "SUST-0050", "alias": "Peanut butter", "idioma": "en", "tipo_alias": "derivado"},
    # --- Leche (SUST-0051) ---
    {"sustancia_codigo": "SUST-0051", "alias": "Milk", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0051", "alias": "Cow's milk", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0051", "alias": "Lacteo", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0051", "alias": "Leche", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0051", "alias": "Dairy", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0051", "alias": "Proteina de leche de vaca", "idioma": "es", "tipo_alias": "cientifico"},
    # --- Huevo (SUST-0052) ---
    {"sustancia_codigo": "SUST-0052", "alias": "Egg", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0052", "alias": "Huevo de gallina", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0052", "alias": "Clara de huevo", "idioma": "es", "tipo_alias": "componente"},
    {"sustancia_codigo": "SUST-0052", "alias": "Yema de huevo", "idioma": "es", "tipo_alias": "componente"},
    {"sustancia_codigo": "SUST-0052", "alias": "Egg white", "idioma": "en", "tipo_alias": "componente"},
    # --- Trigo (SUST-0053) ---
    {"sustancia_codigo": "SUST-0053", "alias": "Wheat", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0053", "alias": "Harina de trigo", "idioma": "es", "tipo_alias": "derivado"},
    {"sustancia_codigo": "SUST-0053", "alias": "Wheat flour", "idioma": "en", "tipo_alias": "derivado"},
    # --- Soya (SUST-0070) ---
    {"sustancia_codigo": "SUST-0070", "alias": "Soy", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0070", "alias": "Soja", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0070", "alias": "Soybean", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0070", "alias": "Lecitina de soya", "idioma": "es", "tipo_alias": "derivado"},
    {"sustancia_codigo": "SUST-0070", "alias": "Soy lecithin", "idioma": "en", "tipo_alias": "derivado"},
    # --- Camaron (SUST-0071) ---
    {"sustancia_codigo": "SUST-0071", "alias": "Shrimp", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0071", "alias": "Prawn", "idioma": "en", "tipo_alias": "nombre_comun", "region": "UK"},
    {"sustancia_codigo": "SUST-0071", "alias": "Gamba", "idioma": "es", "tipo_alias": "nombre_comun", "region": "ES"},
    {"sustancia_codigo": "SUST-0071", "alias": "Langostino", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Cangrejo (SUST-0072) ---
    {"sustancia_codigo": "SUST-0072", "alias": "Crab", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0072", "alias": "Jaiba", "idioma": "es", "tipo_alias": "nombre_comun", "region": "MX"},
    # --- Langosta (SUST-0073) ---
    {"sustancia_codigo": "SUST-0073", "alias": "Lobster", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Pescado (SUST-0074) ---
    {"sustancia_codigo": "SUST-0074", "alias": "Fish", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0074", "alias": "Salmon", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0074", "alias": "Atun", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Ajonjoli (SUST-0075) ---
    {"sustancia_codigo": "SUST-0075", "alias": "Sesame", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0075", "alias": "Sesamo", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0075", "alias": "Tahini", "idioma": "es", "tipo_alias": "derivado"},
    # --- Kiwi (SUST-0079) ---
    {"sustancia_codigo": "SUST-0079", "alias": "Kiwifruit", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Nuez (SUST-0054) ---
    {"sustancia_codigo": "SUST-0054", "alias": "Walnut", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0054", "alias": "Nuez de Castilla", "idioma": "es", "tipo_alias": "nombre_comun", "region": "MX"},
    # --- Almendra (SUST-0066) ---
    {"sustancia_codigo": "SUST-0066", "alias": "Almond", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0066", "alias": "Leche de almendra", "idioma": "es", "tipo_alias": "derivado"},
    # --- Avellana (SUST-0067) ---
    {"sustancia_codigo": "SUST-0067", "alias": "Hazelnut", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Pistacho (SUST-0069) ---
    {"sustancia_codigo": "SUST-0069", "alias": "Pistachio", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Anacardo (SUST-0085) ---
    {"sustancia_codigo": "SUST-0085", "alias": "Cashew", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0085", "alias": "Maranon", "idioma": "es", "tipo_alias": "nombre_comun", "region": "CO"},
    {"sustancia_codigo": "SUST-0085", "alias": "Nuez de la India", "idioma": "es", "tipo_alias": "nombre_comun", "region": "MX"},
    # --- Gluten (SUST-0089) ---
    {"sustancia_codigo": "SUST-0089", "alias": "Wheat gluten", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0089", "alias": "Gliadina", "idioma": "es", "tipo_alias": "cientifico"},
    # --- Banana (SUST-0083) ---
    {"sustancia_codigo": "SUST-0083", "alias": "Platano", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0083", "alias": "Banana", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0083", "alias": "Guineo", "idioma": "es", "tipo_alias": "nombre_comun", "region": "CO"},
    # --- Aguacate (SUST-0084) ---
    {"sustancia_codigo": "SUST-0084", "alias": "Avocado", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0084", "alias": "Palta", "idioma": "es", "tipo_alias": "nombre_comun", "region": "AR"},
    # --- Polen de gramineas (SUST-0090) ---
    {"sustancia_codigo": "SUST-0090", "alias": "Grass pollen", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0090", "alias": "Pasto", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Acaros (SUST-0093) ---
    {"sustancia_codigo": "SUST-0093", "alias": "Dust mite", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0093", "alias": "Acaro del polvo", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0093", "alias": "Acaro domestico", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Gato (SUST-0095) ---
    {"sustancia_codigo": "SUST-0095", "alias": "Cat dander", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0095", "alias": "Caspa de gato", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0095", "alias": "Gato", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Perro (SUST-0096) ---
    {"sustancia_codigo": "SUST-0096", "alias": "Dog dander", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0096", "alias": "Caspa de perro", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0096", "alias": "Perro", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Niquel (SUST-0120) ---
    {"sustancia_codigo": "SUST-0120", "alias": "Nickel", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0120", "alias": "Bisuteria", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Cromo (SUST-0121) ---
    {"sustancia_codigo": "SUST-0121", "alias": "Chromium", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0121", "alias": "Dicromato de potasio", "idioma": "es", "tipo_alias": "cientifico"},
    # --- PPD (SUST-0124) ---
    {"sustancia_codigo": "SUST-0124", "alias": "PPD", "idioma": "es", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0124", "alias": "Tinte de cabello", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0124", "alias": "Hair dye", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Abeja (SUST-0098) ---
    {"sustancia_codigo": "SUST-0098", "alias": "Bee venom", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0098", "alias": "Picadura de abeja", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0098", "alias": "Abeja", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Avispa (SUST-0099) ---
    {"sustancia_codigo": "SUST-0099", "alias": "Wasp venom", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0099", "alias": "Picadura de avispa", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0099", "alias": "Avispa", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Latex (SUST-0100) ---
    {"sustancia_codigo": "SUST-0100", "alias": "Latex", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0100", "alias": "Caucho natural", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0100", "alias": "Guantes de latex", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0100", "alias": "Natural rubber latex", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Vancomicina (SUST-0060) ---
    {"sustancia_codigo": "SUST-0060", "alias": "Vancomycin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0060", "alias": "Vanco", "idioma": "es", "tipo_alias": "abreviatura"},
    {"sustancia_codigo": "SUST-0060", "alias": "Sindrome del hombre rojo", "idioma": "es", "tipo_alias": "reaccion_asociada"},
    # --- Acetaminofen (SUST-0058) ---
    {"sustancia_codigo": "SUST-0058", "alias": "Paracetamol", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0058", "alias": "Acetaminophen", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0058", "alias": "Tylenol", "idioma": "en", "tipo_alias": "nombre_comercial"},
    {"sustancia_codigo": "SUST-0058", "alias": "Dolex", "idioma": "es", "tipo_alias": "nombre_comercial", "region": "CO"},
    # --- Dipirona (SUST-0059) ---
    {"sustancia_codigo": "SUST-0059", "alias": "Metamizol", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0059", "alias": "Metamizole", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0059", "alias": "Novalgina", "idioma": "es", "tipo_alias": "nombre_comercial"},
    # --- Omeprazol (SUST-0064) ---
    {"sustancia_codigo": "SUST-0064", "alias": "Omeprazole", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0064", "alias": "Prilosec", "idioma": "en", "tipo_alias": "nombre_comercial"},
    # --- Insulina (SUST-0055) ---
    {"sustancia_codigo": "SUST-0055", "alias": "Insulin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0055", "alias": "Insulina NPH", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0055", "alias": "Insulina regular", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Heparina (SUST-0056) ---
    {"sustancia_codigo": "SUST-0056", "alias": "Heparin", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0056", "alias": "HNF", "idioma": "es", "tipo_alias": "abreviatura"},
    # --- Hormiga roja (SUST-0131) ---
    {"sustancia_codigo": "SUST-0131", "alias": "Fire ant", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0131", "alias": "Hormiga de fuego", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Formaldehido (SUST-0123) ---
    {"sustancia_codigo": "SUST-0123", "alias": "Formaldehyde", "idioma": "en", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0123", "alias": "Formalina", "idioma": "es", "tipo_alias": "nombre_comun"},
    # --- Mostaza (SUST-0076) ---
    {"sustancia_codigo": "SUST-0076", "alias": "Mustard", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Apio (SUST-0077) ---
    {"sustancia_codigo": "SUST-0077", "alias": "Celery", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Miel (SUST-0088) ---
    {"sustancia_codigo": "SUST-0088", "alias": "Honey", "idioma": "en", "tipo_alias": "nombre_comun"},
    # --- Chocolate (SUST-0087) ---
    {"sustancia_codigo": "SUST-0087", "alias": "Cacao", "idioma": "es", "tipo_alias": "nombre_comun"},
    {"sustancia_codigo": "SUST-0087", "alias": "Cocoa", "idioma": "en", "tipo_alias": "nombre_comun"},
]


# =========================================================================
# COMPONENTS / DERIVATIVES (40+)
# =========================================================================

ALLERGEN_COMPONENTS = [
    # --- Mani (SUST-0050) ---
    {
        "sustancia_codigo": "SUST-0050", "nombre": "Aceite de mani", "nombre_en": "Peanut oil",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["aceite de mani", "peanut oil", "arachis oil", "aceite de cacahuate"],
    },
    {
        "sustancia_codigo": "SUST-0050", "nombre": "Harina de mani", "nombre_en": "Peanut flour",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["harina de mani", "peanut flour", "harina de cacahuate"],
    },
    {
        "sustancia_codigo": "SUST-0050", "nombre": "Trazas de mani", "nombre_en": "May contain peanuts",
        "tipo_componente": "traza", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["puede contener mani", "trazas de mani", "may contain peanuts", "traces of peanuts", "elaborado en planta que procesa mani", "processed in a facility that also processes peanuts"],
    },
    {
        "sustancia_codigo": "SUST-0050", "nombre": "Proteina de mani (Ara h)", "nombre_en": "Peanut protein",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["proteina de mani", "peanut protein", "ara h"],
    },

    # --- Leche (SUST-0051) ---
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Caseina", "nombre_en": "Casein",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["caseina", "casein", "caseinato", "caseinate", "caseinato de sodio", "sodium caseinate"],
    },
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Lactosa", "nombre_en": "Lactose",
        "tipo_componente": "componente", "causa_reaccion": False, "nivel_riesgo": "bajo",
        "palabras_clave_etiqueta": ["lactosa", "lactose"],
    },
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Suero de leche", "nombre_en": "Whey",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["suero de leche", "whey", "lactosuero", "proteina de suero", "whey protein"],
    },
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Beta-lactoglobulina", "nombre_en": "Beta-lactoglobulin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["beta-lactoglobulina", "beta-lactoglobulin"],
    },
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Mantequilla", "nombre_en": "Butter",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["mantequilla", "butter", "grasa lactea", "butterfat"],
    },
    {
        "sustancia_codigo": "SUST-0051", "nombre": "Queso", "nombre_en": "Cheese",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["queso", "cheese", "fromage"],
    },

    # --- Huevo (SUST-0052) ---
    {
        "sustancia_codigo": "SUST-0052", "nombre": "Albumina de huevo", "nombre_en": "Egg albumin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["albumina", "albumin", "albumina de huevo", "egg albumin"],
    },
    {
        "sustancia_codigo": "SUST-0052", "nombre": "Ovomucoide (Gal d 1)", "nombre_en": "Ovomucoid",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["ovomucoide", "ovomucoid", "gal d 1"],
    },
    {
        "sustancia_codigo": "SUST-0052", "nombre": "Ovalbumina (Gal d 2)", "nombre_en": "Ovalbumin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["ovalbumina", "ovalbumin", "gal d 2"],
    },
    {
        "sustancia_codigo": "SUST-0052", "nombre": "Lisozima", "nombre_en": "Lysozyme",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["lisozima", "lysozyme", "E1105"],
    },
    {
        "sustancia_codigo": "SUST-0052", "nombre": "Lecitina de huevo", "nombre_en": "Egg lecithin",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["lecitina de huevo", "egg lecithin"],
    },

    # --- Trigo (SUST-0053) ---
    {
        "sustancia_codigo": "SUST-0053", "nombre": "Gluten de trigo", "nombre_en": "Wheat gluten",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["gluten", "gluten de trigo", "wheat gluten", "vital wheat gluten"],
    },
    {
        "sustancia_codigo": "SUST-0053", "nombre": "Germen de trigo", "nombre_en": "Wheat germ",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["germen de trigo", "wheat germ"],
    },
    {
        "sustancia_codigo": "SUST-0053", "nombre": "Almidon de trigo", "nombre_en": "Wheat starch",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "bajo",
        "palabras_clave_etiqueta": ["almidon de trigo", "wheat starch"],
    },
    {
        "sustancia_codigo": "SUST-0053", "nombre": "Salvado de trigo", "nombre_en": "Wheat bran",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["salvado de trigo", "wheat bran"],
    },

    # --- Soya (SUST-0070) ---
    {
        "sustancia_codigo": "SUST-0070", "nombre": "Lecitina de soya", "nombre_en": "Soy lecithin",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "bajo",
        "palabras_clave_etiqueta": ["lecitina de soya", "soy lecithin", "lecitina de soja", "E322"],
    },
    {
        "sustancia_codigo": "SUST-0070", "nombre": "Proteina de soya", "nombre_en": "Soy protein",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["proteina de soya", "soy protein", "proteina de soja", "soy protein isolate"],
    },
    {
        "sustancia_codigo": "SUST-0070", "nombre": "Aceite de soya", "nombre_en": "Soybean oil",
        "tipo_componente": "derivado", "causa_reaccion": False, "nivel_riesgo": "bajo",
        "palabras_clave_etiqueta": ["aceite de soya", "soybean oil", "aceite de soja"],
    },
    {
        "sustancia_codigo": "SUST-0070", "nombre": "Salsa de soya", "nombre_en": "Soy sauce",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["salsa de soya", "soy sauce", "salsa de soja", "tamari", "shoyu"],
    },
    {
        "sustancia_codigo": "SUST-0070", "nombre": "Tofu", "nombre_en": "Tofu",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["tofu", "queso de soya"],
    },

    # --- Camaron (SUST-0071) ---
    {
        "sustancia_codigo": "SUST-0071", "nombre": "Tropomiosina (crustaceo)", "nombre_en": "Tropomyosin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["tropomiosina", "tropomyosin"],
    },

    # --- Pescado (SUST-0074) ---
    {
        "sustancia_codigo": "SUST-0074", "nombre": "Parvalbumina", "nombre_en": "Parvalbumin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["parvalbumina", "parvalbumin"],
    },
    {
        "sustancia_codigo": "SUST-0074", "nombre": "Gelatina de pescado", "nombre_en": "Fish gelatin",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["gelatina de pescado", "fish gelatin", "isinglass"],
    },

    # --- Latex (SUST-0100) ---
    {
        "sustancia_codigo": "SUST-0100", "nombre": "Guantes de latex", "nombre_en": "Latex gloves",
        "tipo_componente": "producto", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["guantes de latex", "latex gloves"],
    },
    {
        "sustancia_codigo": "SUST-0100", "nombre": "Condones de latex", "nombre_en": "Latex condoms",
        "tipo_componente": "producto", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["condones de latex", "latex condoms", "preservativos de latex"],
    },
    {
        "sustancia_codigo": "SUST-0100", "nombre": "Hevamina (Hev b)", "nombre_en": "Hevein",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["hevamina", "hevein", "hev b"],
    },

    # --- Ajonjoli (SUST-0075) ---
    {
        "sustancia_codigo": "SUST-0075", "nombre": "Aceite de ajonjoli", "nombre_en": "Sesame oil",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["aceite de ajonjoli", "sesame oil", "aceite de sesamo"],
    },
    {
        "sustancia_codigo": "SUST-0075", "nombre": "Tahini (pasta de ajonjoli)", "nombre_en": "Tahini",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["tahini", "tahina", "pasta de sesamo", "pasta de ajonjoli"],
    },

    # --- Nuez (SUST-0054) ---
    {
        "sustancia_codigo": "SUST-0054", "nombre": "Aceite de nuez", "nombre_en": "Walnut oil",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["aceite de nuez", "walnut oil"],
    },

    # --- Almendra (SUST-0066) ---
    {
        "sustancia_codigo": "SUST-0066", "nombre": "Leche de almendra", "nombre_en": "Almond milk",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["leche de almendra", "almond milk", "bebida de almendra"],
    },
    {
        "sustancia_codigo": "SUST-0066", "nombre": "Aceite de almendra", "nombre_en": "Almond oil",
        "tipo_componente": "derivado", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["aceite de almendra", "almond oil", "aceite de almendras dulces"],
    },

    # --- Propofol / huevo (cross-reference) ---
    {
        "sustancia_codigo": "SUST-0036", "nombre": "Lecitina de huevo (en Propofol)", "nombre_en": "Egg lecithin in Propofol",
        "tipo_componente": "excipiente", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["propofol", "diprivan"],
    },
    {
        "sustancia_codigo": "SUST-0036", "nombre": "Aceite de soya (en Propofol)", "nombre_en": "Soybean oil in Propofol",
        "tipo_componente": "excipiente", "causa_reaccion": True, "nivel_riesgo": "medio",
        "palabras_clave_etiqueta": ["propofol", "diprivan"],
    },

    # --- Gluten (SUST-0089) ---
    {
        "sustancia_codigo": "SUST-0089", "nombre": "Gliadina", "nombre_en": "Gliadin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["gliadina", "gliadin"],
    },
    {
        "sustancia_codigo": "SUST-0089", "nombre": "Glutenina", "nombre_en": "Glutenin",
        "tipo_componente": "proteina", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["glutenina", "glutenin"],
    },

    # --- Medio de contraste (SUST-0039) ---
    {
        "sustancia_codigo": "SUST-0039", "nombre": "Iohexol (Omnipaque)", "nombre_en": "Iohexol",
        "tipo_componente": "variante", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["iohexol", "omnipaque"],
    },
    {
        "sustancia_codigo": "SUST-0039", "nombre": "Iopamidol (Isovue)", "nombre_en": "Iopamidol",
        "tipo_componente": "variante", "causa_reaccion": True, "nivel_riesgo": "alto",
        "palabras_clave_etiqueta": ["iopamidol", "isovue"],
    },
]


# =========================================================================
# REACTION TYPES
# =========================================================================

REACTION_TYPES = [
    {"codigo": "urticaria", "nombre": "Urticaria", "descripcion": "Ronchas o habones en la piel", "gravedad_asociada": "leve"},
    {"codigo": "rash", "nombre": "Rash cutaneo", "descripcion": "Erupcion cutanea difusa", "gravedad_asociada": "leve"},
    {"codigo": "prurito", "nombre": "Prurito", "descripcion": "Picazon intensa", "gravedad_asociada": "leve"},
    {"codigo": "edema", "nombre": "Edema", "descripcion": "Hinchazon de tejidos", "gravedad_asociada": "moderada"},
    {"codigo": "angioedema", "nombre": "Angioedema", "descripcion": "Edema de tejidos profundos (labios, lengua, glotis)", "gravedad_asociada": "severa"},
    {"codigo": "rinitis", "nombre": "Rinitis", "descripcion": "Congestion nasal, estornudos", "gravedad_asociada": "leve"},
    {"codigo": "conjuntivitis", "nombre": "Conjuntivitis", "descripcion": "Enrojecimiento y lagrimeo ocular", "gravedad_asociada": "leve"},
    {"codigo": "asma", "nombre": "Asma / Broncoespasmo", "descripcion": "Dificultad respiratoria, sibilancias", "gravedad_asociada": "severa"},
    {"codigo": "nauseas", "nombre": "Nauseas / Vomito", "descripcion": "Nauseas con o sin vomito", "gravedad_asociada": "moderada"},
    {"codigo": "diarrea", "nombre": "Diarrea", "descripcion": "Deposiciones liquidas frecuentes", "gravedad_asociada": "moderada"},
    {"codigo": "dolor_abdominal", "nombre": "Dolor abdominal", "descripcion": "Dolor o calambres abdominales", "gravedad_asociada": "moderada"},
    {"codigo": "dermatitis", "nombre": "Dermatitis de contacto", "descripcion": "Inflamacion cutanea por contacto", "gravedad_asociada": "leve"},
    {"codigo": "anafilaxia", "nombre": "Anafilaxia", "descripcion": "Reaccion sistemica severa, puede ser mortal", "gravedad_asociada": "anafilaxia"},
    {"codigo": "shock", "nombre": "Shock anafilactico", "descripcion": "Colapso cardiovascular por anafilaxia", "gravedad_asociada": "anafilaxia"},
    {"codigo": "broncoespasmo", "nombre": "Broncoespasmo", "descripcion": "Contraccion de vias aereas", "gravedad_asociada": "severa"},
    {"codigo": "hipotension", "nombre": "Hipotension", "descripcion": "Caida de presion arterial", "gravedad_asociada": "severa"},
    {"codigo": "fiebre", "nombre": "Fiebre medicamentosa", "descripcion": "Fiebre inducida por farmaco", "gravedad_asociada": "moderada"},
    {"codigo": "fotosensibilidad", "nombre": "Fotosensibilidad", "descripcion": "Sensibilidad cutanea a la luz solar", "gravedad_asociada": "leve"},
    {"codigo": "steven_johnson", "nombre": "Sindrome de Stevens-Johnson", "descripcion": "Reaccion cutanea grave con ampollas", "gravedad_asociada": "anafilaxia"},
    {"codigo": "necrolisis_toxica", "nombre": "Necrolisis epidermica toxica", "descripcion": "Desprendimiento extenso de la piel (>30%)", "gravedad_asociada": "anafilaxia"},
    {"codigo": "otro", "nombre": "Otro", "descripcion": "Otra reaccion no clasificada", "gravedad_asociada": "leve"},
]
