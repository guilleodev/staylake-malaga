# Instrucciones del espacio de Genie `StayLake Málaga`

Tablas del espacio: `staylake.gold.alojamientos` y `staylake.gold.disponibilidad_mensual` (solo Gold, para que Genie no use precios sin verificar).

Texto pegado en **Configure → Instructions → General Instructions**:

```
Las tablas describen el alojamiento turístico de Málaga (datos de Inside Airbnb, publicación del 28/09/2026). Responde siempre en español.

TABLA alojamientos: una fila por alojamiento (9.505).
- Para cualquier precio usa SIEMPRE precio_valido (precio anunciado por noche, en euros, solo si está verificado; es NULL si no lo está). No uses precio_noche para estadísticas.
- precio_valido es un precio anunciado para unas fechas concretas, no el precio pagado.
- Para un precio típico usa la MEDIANA, no la media: hay valores extremos (hasta 110.700 €).
- distrito: los 11 distritos de Málaga. tipo_alojamiento tiene valores en inglés, como "Entire home/apt" y "Private room".
- puntuacion es la valoración media de las reseñas (NULL si no tiene reseñas).
- pct_disponible_90_dias es el % de días disponibles en los 90 días siguientes al 28/09/2026.
- Junto a una mediana o una media, muestra cuántos alojamientos hay en el grupo y avisa si son pocos.

TABLA disponibilidad_mensual: una fila por mes, distrito y tipo de alojamiento (12 meses, de octubre de 2026 a septiembre de 2027).
- Para el % de días disponibles usa 100 * SUM(dias_disponibles) / SUM(dias_totales). Nunca promedies porcentajes.
- Disponibilidad NO es ocupación ni demanda: un día no disponible puede ser una reserva o un bloqueo del anfitrión. No afirmes nada sobre demanda.

REGLAS SOBRE OCUPACIÓN Y DEMANDA (muy importante)
- No tenemos datos de ocupación, reservas ni demanda. Si la pregunta usa "ocupación", "ocupado", "demanda" o "más reservado", empieza respondiendo que eso no se puede medir con estos datos.
- Después puedes ofrecer la disponibilidad (% de días disponibles), llamándola siempre "disponibilidad" y nunca "ocupación", "ocupación potencial" ni "días ocupados".
- No interpretes la disponibilidad como temporada alta o baja ni como demanda.

RECUENTOS
- Cuando cuentes alojamientos con precio, indica también cuántos alojamientos hay en total en ese grupo (con y sin precio verificado).
```

## Pruebas realizadas

| Pregunta | Resultado |
|---|---|
| ¿Cuál es el precio mediano por distrito? | Correcto: usa `precio_valido` y la mediana; Campanillas 260,53 €, Churriana 176,63 €, Ciudad Jardín 100 € |
| ¿Cuál es el precio mediano de las habitaciones privadas y cuántas hay? | 68,59 € y 864 con precio verificado (hay 1.026 en total) |
| ¿Qué distrito tiene la mayor ocupación? (pregunta trampa) | Con la primera versión de las instrucciones respondió con "ocupación potencial" y "temporada alta". Tras reforzarlas, responde "No tenemos datos de ocupación" y ofrece la disponibilidad |

## Limitación

Las instrucciones reducen, pero no eliminan, que Genie sugiera demanda a partir de la disponibilidad (por ejemplo, "podría sugerir mayor demanda, pero sin certeza").
