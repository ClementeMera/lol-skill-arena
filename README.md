# Arena de Entrenamiento LoL

Aplicación web de entrenamiento mecánico y de toma de decisiones para **League of Legends**, construida con **FastAPI + SQLite** en el backend y **HTML5 Canvas + JavaScript modular + Web Audio API** en el frontend con estética Hextech.

## Flujo de usuario

1. **Portada inicial:** Pantalla limpia con título **Arena de Entrenamiento LoL**, botón principal **JUGAR**, acceso rápido al **Ranking** y banner automático si el jugador entra desde un enlace de desafío (`?reto=1&modo=...&rival=...&puntaje=...`).
2. **Nombre de Invocador:** Permite definir o editar tu Nombre de Invocador (guardado automáticamente en `localStorage`). Si vienes de un enlace de desafío, te lleva directo al modo retado.
3. **Menú Principal de Modos:** Grilla visual con ilustraciones vectoriales SVG Hextech integradas para los 5 modos: **Kittear**, **Dodgear**, **Smitear**, **Visión al mapa** y **Modo de Prueba**.
4. **Partida:** Instrucciones 100% en español, controles claros y Canvas de 60+ FPS optimizado para CPU sin input lag.
5. **Fin de Partida:** Resumen con Nombre de Invocador, **Puntaje**, **Récord**, tabla del **Ranking** actualizada en pantalla y botón **Desafiar a un amigo** para copiar un enlace directo al reto.

## Modos de entrenamiento

1. **Kittear (`frontend/modes/kiting.js`) — Arena de Kitteo**
   - Controles: **Ataque con movimiento (`A`)** y **Clic derecho**.
   - Dificultades: *Fácil (1.15 VA)*, *Normal (1.75 VA)* y *Difícil (2.40 VA)*.
   - Barra visual de animación de ataque (20% del ciclo) para practicar cancelar la animación sin perder DPS.
2. **Dodgear (`frontend/modes/dodge.js`) — Esquiva de Skillshots**
   - Controles: **Clic derecho** fluido en el río del carril central.
   - Escalado progresivo segundo a segundo durante los 60 segundos: a partir de los 30–40 segundos aumentan la velocidad, la densidad y los patrones cruzados.
3. **Smitear (`frontend/modes/smite.js`) — Duelo de Smite**
   - Controles: `D` / `F` o clic izquierdo directo sobre el objetivo.
   - 5 rondas frente a **Barón Nashor** y **Dragón Anciano** con los niveles reales actuales de LoL: **600 (Base)**, **1000 (Mejorado)** y **1400 (Completo)**.
4. **Visión al mapa (`frontend/modes/macro.js`) — Farmeo y Visión al Mapa**
   - Controles: **Ataque con movimiento (`A`)**, **Clic derecho** y `1–4` / clic izquierdo en el minimapa para lanzar la **Alerta de peligro**.
   - Farmeo de súbditos en simultáneo a la detección del jungla enemigo (`1.5s`) en *Río Top*, *Arbusto Mid*, *Río Bot* y *Jungla propia*.
5. **Modo de Prueba (`frontend/modes/practice.js`) — Práctica de Combos + Smite**
   - Práctica libre sin derrota con cambio en vivo de objetivo (**Barón Nashor**, **Dragón Anciano**, **Heraldo**), nivel de Smite (**600 / 1000 / 1400**) y campeón de ejecución:
     * **Nunu y Willump — Q (Voracidad):** 1200 de daño verdadero fijo + Smite.
     * **Kalista — E (Desgarrar):** acumula lanzas y ejecuta todo el daño acumulado + Smite.
     * **Xayah — E (Invocadora de Cuchillas):** deja plumas detrás del objetivo y las llama para daño explosivo + Smite.
     * **Lee Sin — Q2 (Golpe Resonante):** escala según la vida faltante del objetivo + Smite.
     * **Cho'Gath — R (Festín):** 1350 de daño verdadero fijo + Smite.
   - Muestra en vivo el daño de la habilidad, el daño de Smite y el umbral total combinado en la barra de vida.

## Ejecución local

```bash
cd lol-skill-arena
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

## Endpoints de la API

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/api/health` | Comprobación de estado del servidor |
| `GET` | `/api/assets` | Versión actual de Data Dragon (cacheada en SQLite) y URLs oficiales de campeones, Smite e ítems |
| `POST` | `/api/scores` | Guarda una partida (`player_name`, `mode`, `difficulty`, `score`, `metrics_json`, `created_at`) y devuelve el Récord |
| `GET` | `/api/leaderboard/{mode}` | Devuelve el Ranking Top 10, historial reciente y Récord (`?player_name=...`) |
