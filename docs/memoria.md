# Memoria del proyecto StayLake Málaga

## 1. Objetivo

Construir de principio a fin, con datos reales y sobre **Databricks Free Edition**, una plataforma de análisis del alojamiento turístico de Málaga: ingesta, modelado por capas, visualización, automatización, un modelo de Machine Learning que estima el precio anunciado y un asistente de consulta en lenguaje natural. Sin servicios de pago, sin scraping y sin infraestructura externa.

## 2. Datos

| | |
|---|---|
| Fuente | [Inside Airbnb](https://insideairbnb.com/get-the-data/), Málaga, publicación del 28/09/2026 (CC BY 4.0) |
| `listings` | 9.505 alojamientos × 90 columnas |
| `calendar` | 3.469.487 filas (alojamiento y día), del 28/09/2026 al 03/10/2027 |

Dos límites de los datos condicionan todo lo demás:

- El **precio** es una cotización anunciada para unas fechas concretas, no el precio pagado.
- **No disponible** no significa ocupado: puede ser una reserva o un bloqueo del anfitrión. La disponibilidad no mide la demanda.

## 3. Arquitectura

Todo vive en el catálogo `staylake` de Unity Catalog:

| Esquema | Contenido |
|---|---|
| `bronze` | Volumen con los archivos originales y tablas Delta con los datos tal como llegan, más archivo de origen, fecha de los datos y momento de carga |
| `silver` | Tipos correctos, nombres en español y un indicador de precio verificado |
| `gold` | `alojamientos` (listo para análisis y para el modelo) y `disponibilidad_mensual` (12 meses completos) |
| `ml` | Modelo registrado `precio_alojamiento` |

Un Lakeflow Job (`staylake_medallion`) encadena Bronze, Silver y Gold. Las tablas se sobrescriben en cada ejecución, de modo que repetirla no duplica filas.

## 4. Decisiones de diseño

| Decisión | Motivo |
|---|---|
| Conservar los alojamientos sin precio o con precio dudoso y marcar `precio_verificado` | Siguen siendo oferta; lo que se descarta es su precio, no el alojamiento |
| Usar la **mediana** en vez de la media | Hay precios extremos (máximo de 110.700 €) |
| Guardar recuentos de días y calcular el porcentaje de disponibilidad al final (`SUM / SUM`) | Los porcentajes no se pueden promediar: así el dato es correcto con cualquier filtro |
| Entrenar solo con precios de hasta 1.000 € (se descartan 83 de 8.478, el 1 %) | Los extremos distorsionan el error; el corte se fijó mirando la distribución, no el resultado del modelo |
| Excluir `precio_por_persona` de las entradas del modelo | Se calcula a partir del precio: sería fuga de datos |
| scikit-learn sobre pandas en vez de Spark MLlib | Con unas 8.400 filas Spark no aporta nada y el código es más sencillo |
| Dar a Genie solo las tablas Gold | Evita que use precios no verificados |
| Servir el modelo en CPU con escalado a cero | Mínimo consumo de cuota |
| El Job no tiene horario | Los datos son una única publicación: programarlo solo gastaría cuota |

## 5. Resultados

**Dashboard.** Centro concentra la oferta (unos 6.350 de 9.505 alojamientos). Campanillas tiene la mediana de precio más alta (260,53 €) pero solo 33 alojamientos. La mediana general es de 150 € y la puntuación media, de 4,65.

**Modelo.** Estimar el precio anunciado por noche con 11 características (distrito, tipo de alojamiento, capacidad, dormitorios, camas, baños, noches mínimas, latitud, longitud, puntuación y superhost). Evaluación sobre 1.679 alojamientos que el modelo no vio al entrenar:

| Modelo | Error medio (MAE) | RMSE | R² |
|---|---|---|---|
| Referencia: predecir siempre la mediana | 79,56 € | — | 0 |
| Regresión lineal | 65,88 € | 115,92 € | 0,343 |
| **Random Forest** | **49,50 €** | **84,86 €** | **0,648** |

El Random Forest se registró en Unity Catalog (`staylake.ml.precio_alojamiento`, versión 1, alias `champion`) y se publicó en un endpoint de Model Serving: Free Edition permite servir un modelo scikit-learn en CPU.

**Genie.** Responde bien a preguntas sobre precios y disponibilidad (comprobado contra los datos). Ante una pregunta sobre "ocupación" respondía con ocupación potencial y temporada alta; tras reforzar las instrucciones responde que no hay datos de ocupación y ofrece la disponibilidad. Aun así sigue insinuando a veces demanda.

## 6. Qué se aprendió

- La calidad del dato se decide en Silver: un precio sin moneda verificada contamina cualquier estadística posterior.
- En un dashboard, el dataset que se elige decide qué significa "contar".
- Una buena métrica no basta: hay que compararla con una referencia simple y revisar posibles fugas de datos.
- Las instrucciones a un asistente de lenguaje natural reducen sus errores, pero no los eliminan.

## 7. Limitaciones y trabajo futuro

- Una sola publicación: no hay evolución histórica ni estacionalidad observada.
- El modelo no cubre alojamientos de más de 1.000 € por noche y explica cerca del 65 % de la variación del precio.
- La evaluación es una sola división 80/20 y puede ser optimista, porque alojamientos casi idénticos del mismo anfitrión pueden quedar a ambos lados. Mejora pendiente: separar por anfitrión.
- Sin ajuste de hiperparámetros, sin transformación del precio y sin más entradas.
- `noches_minimas` falta en 1.594 de los 9.505 alojamientos.
- Sin pruebas automáticas ni integración continua.
- El dashboard publicado exige iniciar sesión en Databricks, por eso el repositorio incluye capturas.
