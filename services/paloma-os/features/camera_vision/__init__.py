"""
Modulo de Vision Computacional / Video Wall (vigilancia).

Conecta a camaras IP (RTSP/ONVIF) mediante un formulario (IP, Provider,
Credenciales, Canal), las analiza con un modelo de vision en una GPU remota
(servicio `cv-inference`, host aparte) y las visualiza en un Video Wall con
anotaciones en vivo.

IMPORTANTE: mientras no exista la GPU virtual, el modulo degrada con gracia:
- `CV_INFERENCE_URL` vacio => probe/stream de inferencia responden "no disponible".
- El worker de supervision no hace nada (sleep largo) y nunca crashea.
- El CRUD de camaras/zonas/eventos funciona igual (persistencia en Mongo).
"""
