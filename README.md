# Arena de Entrenamiento LoL

Aplicación web de entrenamiento mecánico y de toma de decisiones para **League of Legends**, construida con **FastAPI + SQLite** en el backend y **HTML5 Canvas + JavaScript modular + Web Audio API** en el frontend con estética Hextech.

## Características principales

### 1. Activos oficiales de Data Dragon (con caché en SQLite)
- Obtiene automáticamente la última versión del parche desde `https://ddragon.leagueoflegends.com/api/versions.json` y la cachea en `data/arena.db`.
- Carga retratos oficiales de campeones jugables (**Jinx, Ezreal, Kai'Sa, Vayne, Ashe**), enemigos de arena (**Darius, Zed, Lux, Blitzcrank, Thresh, Morgana, Ahri**), junglas para **Visión al mapa** (**Lee Sin, Kha'Zix, Vi, Kayn, Elise, Nidalee**), el hechizo **Castigo (Smite)** e ítems de referencia (**Botas de Berserker, Arco Recurvo, Filo Infinito, Verdugo de Krakens, Espada de Doran**).

### 2. Efectos de sonido sintetizados (Web Audio API)
Sin dependencias externas ni archivos MP3 (`frontend/sound.js`), con control de volumen y silencio en la barra superior:
- Clic táctil diferenciado para movimiento y ataque en movimiento.
- Disparo de ataque básico e impacto seco (con acento en críticos).
- Tono grave de advertencia al cancelar un básico antes de que salga el proyectil.
- Trueno metálico al **Smitear** con fanfarria de confirmación al asegurar o tono de fallo al errar.
- Alerta de peligro en dos tonos ascendentes para pings en el minimapa.
- Tintineo metálico de moneda al asegurar el último golpe de un súbdito.

### 3. Cuatro modos de entrenamiento en HTML5 Canvas (60+ FPS `deltaTime`)
1. **Kittear (`frontend/modes/kiting.js`)**
   - Controles: `A` (ataque rápido) y `Clic derecho` (moverse / atacar a Darius).
   - Dificultades: *Fácil · Early (1.15 VA)*, *Normal · Mid (1.75 VA)* y *Difícil · Late (2.40 VA)*.
   - Barra visual de casteo (20% del ciclo de ataque) sobre el campeón para cancelar la animación con fluidez.
   - Métricas: DPS efectivo (%), autos acertados, autos cancelados, tiempo muerto, Fallos y daño total.
2. **Dodgear (`frontend/modes/dodge.js`)**
   - Controles: `Clic derecho` para moverse y esquivar en el río.
   - Dificultades: *Fácil*, *Normal* y *Retador*.
   - Tiros de habilidad telegrafiados con áreas de impacto realistas: disparos de Ezreal, ganchos de Blitzcrank/Thresh, rayo retardado de Lux y abanicos.
   - Métricas: tiempo vivo, tiros esquivados, reacción promedio (`ms`), mejor Combo y Fallos.
3. **Smitear (`frontend/modes/smite.js`)**
   - Controles: `D` / `F` o `Clic izquierdo` directo sobre el objetivo.
   - 5 rondas consecutivas frente a **Barón Nashor** y **Dragón Anciano** con barra gigante superior, umbrales *Fácil · 600 HP*, *Normal · 900 HP* y *Difícil · 1200 HP*, daño irregular, ráfagas repentinas y jungla rival intentando robar.
   - Métricas: porcentaje de objetivos asegurados, HP restante al smitear y reacción tras entrar en rango letal (`ms`).
4. **Visión al mapa (`frontend/modes/macro.js`)**
   - Controles: `A` / `Clic derecho` para farmear y `1–4` / `Clic izquierdo` en el minimapa.
   - Dificultades: *Fácil (Oro)*, *Difícil (Diamante)* y *Retador*.
   - Entrenamiento simultáneo: último golpe a oleadas de súbditos en el centro mientras un minimapa táctico inferior derecho muestra durante `1.5s` al jungla rival en una de 4 zonas (*Río Top*, *Arbusto Mid*, *Río Bot*, *Jungla propia*).
   - Métricas: precisión de CS, ganks detectados y tiempo de reacción en el minimapa (`ms`).

### 4. Controles, HUD en pantalla y rendimiento
- Cursor nativo del sistema (`default` / `crosshair`) con 0 ms de lag y coordenadas del mouse mapeadas con `getBoundingClientRect()` cacheado en `resize`/`scroll`.
- Renderizado 2D optimizado para CPU: sin `shadowBlur`, sin `backdrop-filter`, piso cacheado en Canvas offscreen y colores planos limpios.
- Feedback visual instantáneo en el Canvas: textos flotantes breves (`Hit`, `+100`, `Combo x5`, `Fallo`) y destello rojo sutil en los bordes al recibir daño o fallar.
- Menú contextual bloqueado sobre el Canvas para que el clic derecho funcione exactamente como en League of Legends.
- Modal de **Ajustes y Controles** para reasignar teclas y activar/desactivar el ataque en movimiento instantáneo.
- Guardado automático de **Puntaje** en SQLite (`data/arena.db`), comparación contra tu **Récord** y **Ranking** Top 10 + historial reciente por modo.

---

## Estructura del proyecto

```text
lol-skill-arena/
├── main.py                  # Servidor FastAPI + API + archivos estáticos
├── requirements.txt
├── .gitignore
├── README.md
├── src/
│   ├── __init__.py
│   └── database.py          # Persistencia SQLite (caché Data Dragon y puntajes)
├── data/
│   └── arena.db             # Generado automáticamente (excluido en .gitignore)
└── frontend/
    ├── index.html           # Interfaz Hextech, selección de modos y modales
    ├── style.css            # Estilos Hextech (#091428, #C89B3C)
    ├── sound.js             # Sintetizador de audio con Web Audio API
    ├── hud.js               # HUD en pantalla, indicadores en suelo, partículas y destello de borde
    ├── app.js               # Controlador principal, carga de activos y bucle FPS
    └── modes/
        ├── kiting.js        # Modo Kittear
        ├── dodge.js         # Modo Dodgear
        ├── smite.js         # Modo Smitear
        └── macro.js         # Modo Visión al mapa
```

---

## Instalación y ejecución local

```bash
cd lol-skill-arena
python -m venv .venv
# En Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Iniciar servidor local
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Luego abrí en tu navegador: **http://127.0.0.1:8000**

---

## Endpoints de la API

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/api/health` | Comprobación de estado del servidor |
| `GET` | `/api/assets` | Versión actual de Data Dragon (cacheada en SQLite) y URLs oficiales de campeones, hechizos e ítems |
| `POST` | `/api/scores` | Guarda una partida (`player_name`, `mode`, `difficulty`, `score`, `metrics_json`, `created_at`) y devuelve comparación con el Récord |
| `GET` | `/api/leaderboard/{mode}` | Devuelve el Ranking Top 10, historial reciente y Récord opcional (`?player_name=...`) para `kiting`, `dodge`, `smite` o `macro` |
