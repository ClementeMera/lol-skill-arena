# LoL Skill Arena

Aplicación web de entrenamiento mecánico y de toma de decisiones para **League of Legends**, construida con **FastAPI + SQLite** en el backend y **HTML5 Canvas + JavaScript modular + Web Audio API** en el frontend con estética Hextech moderna.

## Características Principales

### 1. Activos Oficiales de Data Dragon (con caché en SQLite)
- Obtiene automáticamente la última versión del parche desde `https://ddragon.leagueoflegends.com/api/versions.json` y la cachea en `data/arena.db`.
- Carga retratos oficiales de campeones jugables (**Jinx, Ezreal, Kai'Sa, Vayne, Ashe**), enemigos de arena (**Darius, Zed, Lux, Blitzcrank, Thresh, Morgana, Ahri**), junglas para *Map Awareness* (**Lee Sin, Kha'Zix, Vi, Kayn, Elise, Nidalee**), Hechizo de Invocador (**Smite**) e ítems de referencia (**Botas de Berserker, Arco Recurvo, Filo Infinito, Verdugo de Krakens, Espada de Doran**).

### 2. Motor de Sonido Sintetizado (Web Audio API)
Sin dependencias externas ni archivos MP3 rotos (`frontend/sound.js`), con control de volumen y silencio en la barra superior:
- Clic táctil diferenciado para movimiento y *Attack Move*.
- Disparo de autoataque e impacto seco (con brillo extra en críticos).
- Tono grave de advertencia al cancelar un autoataque durante el *wind-up*.
- Trueno metálico para **Smite** con fanfarria de confirmación al asegurar o tono de fallo al errar.
- **Danger Ping** clásico en dos tonos ascendentes para alertas del minimapa.
- Tintineo metálico de moneda al asegurar el *last-hit* de un súbdito.

### 3. Cuatro Modos de Entrenamiento en HTML5 Canvas (60+ FPS `deltaTime`)
1. **Kiting & Orb-Walking Arena (`frontend/modes/kiting.js`)**
   - Movimiento instantáneo con clic derecho y *Attack Move Click* instantáneo con `A` (sin requerir segundo clic, además de clic derecho directo sobre el enemigo).
   - Selector de velocidad de ataque: *Early Game (1.15 AS)*, *Mid Game (1.75 AS)* y *Late Game (2.40 AS)*.
   - Barra visual de *wind-up* (20% del ciclo de ataque) sobre el campeón para entrenar la cancelación de animación con fluidez.
   - Métricas: DPS efectivo (%), autos completados, autos cancelados, tiempo muerto sin pegar y misclicks.
2. **Skillshot Dodge & Reaction (`frontend/modes/dodge.js`)**
   - Arena inspirada en el río de midlane enfocada 100% en esquivar con movimiento de clic derecho fluido y preciso frente a tiros de habilidad telegrafiados (*Ezreal Q*, ganchos tipo *Blitzcrank/Thresh*, rayo retardado tipo *Lux R* y abanicos).
   - Métricas: tiempo sobrevivido, proyectiles esquivados, mejor racha y tiempo promedio de reacción (`ms`).
3. **Smite Fight Simulator (`frontend/modes/smite.js`)**
   - 5 rondas consecutivas frente a **Barón Nashor** y **Dragón Anciano** con barra gigante superior, marcador dorado de umbral (`600`, `900` o `1200` HP), daño irregular, ráfagas repentinas de habilidades y jungla rival intentando robar el objetivo.
   - Métricas: % de objetivos asegurados, HP restante al lanzar Smite y reacción tras entrar en rango letal (`ms`).
4. **Last-Hit + Map Awareness Trainer (`frontend/modes/macro.js`)**
   - Entrenamiento simultáneo: farmeo de oleadas de súbditos con indicador de daño letal en el centro mientras un minimapa táctico inferior derecho muestra durante `1.5s` al jungla enemigo en una de 4 zonas (*Top River*, *Mid Bush*, *Bot River*, *Jungla Propia*).
   - Alertas con teclas `1`–`4` o clic directo en el minimapa (disparando *Danger Ping* visual y sonoro).
   - Métricas: % de CS perfecto, % de gankeos detectados y tiempo de reacción en minimapa (`ms`).

### 4. Controles, HUD In-Game y Rendimiento
- Cursor nativo del sistema (`default` / `crosshair`) con 0 ms de input lag y coordenadas del mouse mapeadas con `getBoundingClientRect()` cacheado solo en `resize`/`scroll`.
- Renderizado 2D optimizado para CPU: cero `shadowBlur`, cero `backdrop-filter`, piso cacheado en Canvas offscreen y rellenos planos limpios.
- Menú contextual (`contextmenu`) bloqueado sobre el Canvas para que el clic derecho funcione exactamente como en League of Legends.
- Modal de configuración rápida de teclas (`Attack Move`, `Smite` y opción de *Attack Move Click instantáneo*).
- HUD estilo LoL dibujado en el Canvas (retrato circular, barra de vida segmentada, Smite con barrido radial de enfriamiento, ítems, AS, oro y racha).
- Guardado automático de sesiones en SQLite (`data/arena.db`), comparación contra récord personal y clasificación Top 10 + historial reciente por modo.

---

## Estructura del Proyecto

```text
lol-skill-arena/
├── main.py                  # Servidor FastAPI + endpoints API + archivos estáticos
├── requirements.txt
├── .gitignore
├── README.md
├── src/
│   ├── __init__.py
│   └── database.py          # Persistencia SQLite (caché Data Dragon y puntajes)
├── data/
│   └── arena.db             # Generado automáticamente (excluido en .gitignore)
└── frontend/
    ├── index.html           # Interfaz Hextech y modales
    ├── style.css            # Estilos Hextech (#091428, #C89B3C, glassmorphism)
    ├── sound.js             # Motor de audio sintetizado con Web Audio API
    ├── hud.js               # HUD in-game, flechas en suelo, partículas y cursor
    ├── app.js               # Controlador principal, carga de activos y bucle FPS
    └── modes/
        ├── kiting.js
        ├── dodge.js
        ├── smite.js
        └── macro.js
```

---

## Instalación y Ejecución

```bash
cd lol-skill-arena
python -m venv .venv
# En Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Iniciar servidor
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Luego abre en tu navegador: **http://127.0.0.1:8000**

---

## Endpoints de la API

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/api/health` | Comprobación de estado del servidor |
| `GET` | `/api/assets` | Versión actual de Data Dragon (cacheada en SQLite) y URLs oficiales de campeones, hechizos e ítems |
| `POST` | `/api/scores` | Guarda una sesión (`player_name`, `mode`, `difficulty`, `score`, `metrics_json`, `created_at`) y devuelve comparación con el récord personal |
| `GET` | `/api/leaderboard/{mode}` | Devuelve el Top 10, historial reciente y récord personal opcional (`?player_name=...`) para `kiting`, `dodge`, `smite` o `macro` |
