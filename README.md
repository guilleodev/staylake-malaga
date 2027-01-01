<p align="center">
  <img src="docs/img/staylake-demo.gif" alt="Recorrido por la web de StayLake Málaga: maqueta 3D de la ciudad con 8.395 alojamientos como columnas coloreadas por precio, zoom hasta los logos de Airbnb y la calculadora de precio con el modelo" width="100%">
</p>

<h1 align="center">StayLake Málaga: Data Platform</h1>

<p align="center">
  De un CSV a un modelo de precio servido, un asistente que responde en español y una maqueta 3D de Málaga para verlo todo.
</p>

<p align="center">
  <img alt="Databricks" src="https://img.shields.io/badge/Databricks-Free%20Edition-FF3621?logo=databricks&logoColor=white">
  <img alt="Delta Lake" src="https://img.shields.io/badge/Delta%20Lake-Medallion-00ADD4">
  <img alt="Python" src="https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white">
  <img alt="scikit-learn" src="https://img.shields.io/badge/scikit--learn-F7931E?logo=scikitlearn&logoColor=white">
  <img alt="MLflow" src="https://img.shields.io/badge/MLflow-0194E2?logo=mlflow&logoColor=white">
  <img alt="Inside Airbnb" src="https://img.shields.io/badge/Datos-Inside%20Airbnb-FF5A5F?logo=airbnb&logoColor=white">
  <img alt="Estado" src="https://img.shields.io/badge/Estado-Completado-5FD38D">
</p>

<p align="center">
  <strong><a href="https://staylake-malaga.netlify.app/">▶ Ver la web 3D en vivo</a></strong>
</p>

---

Los datos son la publicación de Málaga de [Inside Airbnb](https://insideairbnb.com/get-the-data/) del 28/09/2026: **9.505 alojamientos** y **3,47 millones de días de calendario**. Sobre ellos se construye, en **Databricks Free Edition**, una plataforma completa: arquitectura Medallion, dashboard, automatización, un modelo de Machine Learning que estima el precio y un asistente de consulta en lenguaje natural. Sin servicios de pago, sin scraping y sin infraestructura externa.

> **Este repositorio es de presentación.** No hace falta ejecutar nada para recorrerlo: los notebooks traen sus resultados y abajo hay capturas de cada pieza funcionando. Los pasos para reproducirlo están al final, como opción.

## Qué incluye

| Pieza | Qué hace |
|---|---|
| 🥉🥈🥇 **Medallion** | Bronze (datos tal como llegan), Silver (tipos y limpieza) y Gold (tablas listas para analizar) en Unity Catalog |
| 📊 **Dashboard AI/BI** | Mercado por distrito: oferta, precio, puntuación y disponibilidad |
| ⚙️ **Lakeflow Job** | Reconstruye Bronze, Silver y Gold en orden y sin duplicar filas |
| 🤖 **Modelo de precio** | Regresión lineal frente a Random Forest, con seguimiento en MLflow |
| 🚀 **Model Serving** | El modelo registrado en Unity Catalog y publicado en un endpoint |
| 💬 **Genie** | Preguntas en lenguaje natural sobre las tablas Gold |
| 🗺️ **Web 3D** | Escaparate visual: los alojamientos en 3D y una calculadora con el modelo |

## La web 3D

La carpeta [`web/`](web/) es un escaparate para ver el resultado de forma clara y atractiva, publicado en **[staylake-malaga.netlify.app](https://staylake-malaga.netlify.app/)**. Es una web estática, sin servidor ni backend:

- **Mapa 3D de Málaga** con los 8.395 alojamientos como columnas coloreadas por precio, filtros por distrito, tipo y precio, y un vuelo guiado con cinco hallazgos.
- **Calculadora «Calcula una noche»**: eliges distrito, tipo, personas, dormitorios, baños y puntuación, y muestra el precio que estima el modelo frente a los anuncios reales parecidos.
- **«Cómo funciona»**: el esquema de la arquitectura en Databricks, con una captura real de cada pieza.

El vuelo guiado cuenta cinco hallazgos, con las cifras calculadas en la propia web a partir de los anuncios y del modelo:

1. **Todo pasa en el mismo sitio:** gran parte de los anuncios está a menos de 1 km de la plaza de la Constitución.
2. **Viviendas enteras:** la mayoría de los anuncios alquila la vivienda completa; las habitaciones son la excepción.
3. **La Malagueta, junto al mar:** el precio mediano por noche alrededor de la playa, frente al de toda Málaga.
4. **El dato que engaña:** Palma-Palmilla parece más cara que el Centro, pero la mayoría de sus anuncios se concentra en una sola zona, al sur del distrito.
5. **¿Cuánto cuesta una noche en Málaga?:** el ejemplo de un piso para 4 personas en el Centro, con 2 dormitorios, calculado por el modelo.

Los datos salen de las tablas Gold, y los precios de la calculadora están **precalculados con el modelo `@champion`** para las 23.760 combinaciones posibles, así que no se llama al endpoint en vivo. Hecha con JavaScript, [MapLibre GL](https://maplibre.org/) y mapa base de [OpenFreeMap](https://openfreemap.org/).

> Databricks está pensado para datos masivos y aquí se usan solo unos miles de anuncios, a propósito: es un proyecto **ilustrativo y académico** para aprender la plataforma. El trabajo está en Databricks; la web solo lo enseña.

Para verla en local, desde la raíz del repositorio:

```bash
python -m http.server 8080 --directory web
```

y abrir <http://localhost:8080>.

## Arquitectura

```mermaid
flowchart LR
    A["Archivos originales<br/>listings · calendar<br/>(volumen de Unity Catalog)"] --> B["Bronze<br/>copia fiel en Delta"]
    B --> C["Silver<br/>tipos correctos"]
    C --> D["Gold<br/>alojamientos · disponibilidad_mensual"]
    D --> E["Dashboard AI/BI"]
    D --> F["Genie"]
    D --> G["Entrenamiento<br/>regresión lineal vs Random Forest"]
    G --> H["MLflow"]
    H --> I["Modelo en Unity Catalog<br/>staylake.ml.precio_alojamiento"]
    I --> J["Endpoint de Model Serving"]
    D --> W["Web 3D<br/>mapa y calculadora"]
    I -. "precios precalculados" .-> W
    K["Lakeflow Job<br/>staylake_medallion"] -. "reconstruye" .-> B
    K -.-> C
    K -.-> D
```

## Dashboard de mercado

Un dashboard AI/BI sobre las tablas Gold, con filtros globales por distrito y tipo de alojamiento. Usa la **mediana** en lugar de la media, porque hay precios extremos (hasta 110.700 €), y calcula el porcentaje de disponibilidad como suma entre suma para que sea correcto con cualquier filtro. Centro concentra la oferta, y Campanillas tiene la mediana más alta (260,53 €) con solo unas decenas de alojamientos.

<p align="center">
  <img src="capturas/dashboard_mercado.png" alt="Dashboard de mercado" width="85%">
</p>

## Automatización con Lakeflow Jobs

El Job `staylake_medallion` encadena tres tareas con dependencias (Bronze → Silver → Gold). Las tablas se sobrescriben en cada ejecución, de modo que repetirlo no duplica filas. Su definición está en [`job/`](job/).

<p align="center">
  <img src="capturas/job_diagrama.png" alt="Diagrama del Job" width="85%">
</p>

## Modelo de precio

Estimar el precio anunciado por noche con 11 características del alojamiento, evaluado sobre 1.679 alojamientos que el modelo no vio al entrenar. Se compara con una referencia simple para saber cuánto aporta de verdad:

| Modelo | Error medio (MAE) | R² |
|---|---:|---:|
| Referencia: predecir siempre la mediana (148,5 €) | 79,56 € | 0 |
| Regresión lineal | 65,88 € | 0,343 |
| **Random Forest** (registrado y servido) | **49,50 €** | **0,648** |

El entrenamiento se limita a precios de hasta 1.000 € (se descarta el 1 %) y excluye `precio_por_persona` para evitar fuga de datos. Todo el seguimiento está en MLflow.

<p align="center">
  <img src="capturas/mlflow_runs_tabla.png" alt="Runs en MLflow" width="85%">
</p>

## Registro y servicio del modelo

El Random Forest se registró en Unity Catalog como `staylake.ml.precio_alojamiento` (versión 1, alias `champion`) y se publicó en un endpoint de Model Serving en CPU con escalado a cero. Probado con un apartamento entero en Centro (4 personas, 2 dormitorios, 3 camas, 1 baño, puntuación 4,7 y superhost), devuelve **171,74 € por noche**.

> La calculadora de la web da 198,60 € para una vivienda equivalente porque no pide ni las camas ni la ubicación exacta: asume 2 camas y el centro del distrito, mientras que la petición de prueba lleva 3 camas y unas coordenadas concretas. Es el mismo modelo con entradas distintas.

<table>
  <tr>
    <td width="50%"><img src="capturas/modelo_registrado.png" alt="Modelo registrado en Unity Catalog"></td>
    <td width="50%"><img src="capturas/endpoint_respuesta.png" alt="Respuesta del endpoint"></td>
  </tr>
</table>

## Genie

Un espacio de Genie sobre las dos tablas Gold, con instrucciones en español: usar siempre el precio verificado, la mediana y la disponibilidad como porcentaje correcto. Se probó con una pregunta trampa sobre **ocupación**, que no existe en los datos. La primera versión de las instrucciones respondía con "ocupación potencial"; tras reforzarlas responde que no hay datos de ocupación. Las instrucciones completas están en [`docs/genie_instrucciones.md`](docs/genie_instrucciones.md).

<table>
  <tr>
    <td width="50%"><b>Mediana por distrito</b><br><img src="capturas/genie_mediana_distrito.png" alt="Genie: mediana por distrito"></td>
    <td width="50%"><b>Pregunta sobre ocupación (antes → después)</b><br><img src="capturas/genie_ocupacion_antes.png" alt="Antes"><br><img src="capturas/genie_ocupacion_despues.png" alt="Después"></td>
  </tr>
</table>

## Lo más destacado

- **9.505 alojamientos y 3,47 M de filas de calendario** procesados de extremo a extremo.
- **Tres capas Medallion** en Unity Catalog, con trazabilidad del archivo de origen.
- **Un modelo que mejora la referencia** de 79,56 € a 49,50 € de error medio, registrado, versionado y servido.
- **Decisiones razonadas y documentadas**: mediana en lugar de media, corte de precios fijado mirando la distribución, y sin fuga de datos.
- **Una web 3D** que enseña el resultado: 8.395 alojamientos en el mapa y una calculadora con el modelo, sin servidor.
- **Limitaciones declaradas**: el precio es el anunciado, la disponibilidad no es ocupación, y el modelo solo cubre hasta 1.000 € por noche.
- **Todo dentro de Databricks Free Edition**, sin pagar nada.

El detalle de decisiones, resultados y limitaciones está en la [memoria](docs/memoria.md).

<details>
<summary>Más capturas</summary>

**Dashboard con filtro por tipo de alojamiento**

![Dashboard con filtro Private room](capturas/dashboard_filtro_private_room.png)

**Ejecución del Job**

![Ejecución del Job](capturas/job_ejecucion.png)

**Endpoint listo**

![Endpoint listo](capturas/endpoint_ready.png)

</details>

<details>
<summary>Reproducirlo (opcional)</summary>

El proyecto no está pensado para instalarse, pero puede reproducirse en Databricks Free Edition. Hace falta descargar los datos de Inside Airbnb, que no se incluyen en este repositorio:

1. Descargar `listings.csv.gz` y `calendar.csv.gz` de Málaga (publicación del 28/09/2026).
2. Crear el catálogo `staylake`, los esquemas `bronze`, `silver`, `gold` y `ml`, y el volumen `bronze.raw`, y subir los archivos a `/Volumes/staylake/bronze/raw/2026-09-28/`.
3. Importar los cuadernos de [`notebooks/`](notebooks/) y ejecutar `02_bronze`, `03_silver` y `04_gold` (o crear el Job de [`job/`](job/), sustituyendo `<tu-usuario>`), y después `05_ml_precio`.
4. Registrar el modelo y crear el endpoint, el dashboard y el espacio de Genie desde la interfaz.

</details>

## Estructura

```
├── notebooks/   cuadernos de Databricks con sus resultados (exploración, Bronze, Silver, Gold y ML)
├── job/         definición del Job
├── web/         la web 3D (mapa, calculadora y «Cómo funciona»)
├── docs/        memoria del proyecto, instrucciones de Genie, portada y GIF de la web
└── capturas/    capturas del dashboard, Job, MLflow, modelo, endpoint y Genie
```

## Licencia y atribución

Repositorio público para consulta: todos los derechos reservados, véase [LICENSE](LICENSE).

Datos: [Inside Airbnb](https://insideairbnb.com/), publicados bajo licencia CC BY 4.0. Este proyecto transforma los datos originales y no está afiliado a Inside Airbnb ni a Airbnb. Los logotipos de Airbnb y Databricks que aparecen en la portada y en las insignias son solo una referencia a la fuente de los datos y a la plataforma utilizada, y pertenecen a sus propietarios.

Imagen de portada: edificios, costa y calles de © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (licencia ODbL); elevación de [Open-Meteo](https://open-meteo.com/) (modelo Copernicus DEM); iconos de [Simple Icons](https://simpleicons.org/). Los precios de los marcadores son medianas reales del entorno, no de un edificio concreto.

Mapa de la web: © OpenStreetMap contributors, [OpenFreeMap](https://openfreemap.org/) y © [OpenMapTiles](https://www.openmaptiles.org/), dibujado con [MapLibre GL](https://maplibre.org/).

---

<p align="center">
  Hecho por <a href="https://github.com/guilleodev"><b>guilleodev</b></a> · <a href="https://guilleodev.netlify.app/">guilleodev.netlify.app</a>
</p>
