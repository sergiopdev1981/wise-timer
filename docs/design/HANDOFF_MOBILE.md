# Handoff mobile (Android) — Wise Timer Pro

Documento de entrega para la versión mobile (Android) del prototipo, manteniendo la misma lógica y funcionalidades de la versión desktop. La implementación objetivo es Tauri v2 (Android) reutilizando al máximo el frontend.

## 1. Resumen

| Área | Versión mobile |
|---|---|
| Prototipo | `index-mobile.html` (shell Android + app móvil) |
| Base lógica | La misma que `index.html` (temporizadores, fases, avisos, estadísticas, perfil, ajustes) |
| Navegación | Barra inferior con 3 vistas: Temporizadores, En curso, Estadísticas |
| Objetivo | Adaptar UX a pantalla chica, no agregar funcionalidades nuevas |

## 2. Diseño UI mobile (Android)

### Pantalla 1 — Temporizadores (principal)
- **Header:** nombre de app, subtítulo, botón de tema.
- **Pill de estado en vivo:** estado (en foco/descanso/pausa/en espera/completado), temporizador activo y tiempo restante.
- **Lista:** tarjetas con nombre, categoría, fase actual, tiempo restante, estado y progreso total.
- **Filtro:** selector de categoría (“Todas” + categorías existentes).
- **Acciones:** “+ Nuevo”, guardar/cargar perfil.
- **Vacío:** mensaje claro con CTA implícita.

### Pantalla 2 — En curso (ejecución)
- **Resumen:** nombre, fase actual (Trabajo/Descanso N de total), estado.
- **Temporizador:** tiempo grande, contexto de la fase, barra de progreso.
- **Controles táctiles:** Iniciar/Pausar/Continuar (principal), Reiniciar, Saltar fase, Editar, Eliminar.
- **Línea de tiempo:** chips horizontales con estado (actual/listo/pendiente).
- **Ajustes y nota (colapsable):** resumen de sesión, auto-continuar, avisos (inicio, 10 s, fin), sonido suave, nota de sesión.

### Pantalla 3 — Estadísticas / Ajustes
- **Objetivo semanal:** meta editable + progreso.
- **Resumen mensual:** sesiones, minutos, mejor día del mes.
- **Últimos 7 días:** gráfico de barras.
- **Actividad reciente:** últimas sesiones completadas con nota.
- **Tema:** disponible desde header (global).

### Flujo crear/editar secuencia
- Se abre como **panel de pantalla completa** (sheet modal) adaptado a móvil.
- Campos: nombre, categoría (sugerencias + texto libre), constructor visual (tipo/minutos/subir/bajar/eliminar), plantillas rápidas, entrada rápida por texto.
- Acciones: Cancelar / Guardar.
- Validaciones iguales al desktop.

### Barra de estado fija (adaptada a mobile)
- En mobile se muestra como **pill de estado en vivo** en el header (siempre visible dentro de la app) + estado en la vista En curso.
- Muestra: estado actual, temporizador activo y tiempo restante.
- No incluye acciones redundantes.
- Para Android real: complementar con notificación persistente cuando haya sesión activa en segundo plano.

## 3. Adaptación UX mobile

### Navegación y jerarquía
- Una tarea por vista; navegación inferior fija (pulgar).
- Al tocar un temporizador en la lista, se selecciona y navega a “En curso”.
- Secciones largas (Ajustes y nota) colapsables.

### Ergonomía táctil
- Objetivos táctiles mínimos: 44x44 px.
- Botón principal de iniciar/pausar a ancho completo en el bloque de controles.
- Espaciado y tipografía legibles (tiempo 72px, texto 13–16px).

### Modales/paneles
- Editor en sheet de pantalla completa (evita diálogo pequeño).
- Confirmaciones destructivas: recomendadas en implementación real (el prototipo mantiene acción directa como desktop).

### Modo claro/oscuro
- Mismos tokens que desktop.
- Toggle en header.
- Preferencia persistida.

## 4. Comportamiento esperado en Android (UX)

### Notificaciones
- **Inicio de fase:** “Trabajo/Descanso en curso”.
- **Aviso 10 segundos:** “Quedan 10 segundos”.
- **Fin de secuencia:** “Secuencia completada”.
- Respetar toggles del usuario (inicio/10 s/fin/sonido).
- En móvil, usar notificaciones nativas; el toast in-app es complemento cuando la app está abierta.

### Segundo plano / pantalla apagada
- El temporizador debe seguir con fuente de tiempo confiable (backend/servicio), no solo con contador de UI.
- Al volver a primer plano, sincronizar estado real (tiempo restante, fase, completado).
- Si el sistema limita ejecución, mostrar estado “pausado por sistema” o reanudar con cálculo por reloj real (definir en implementación).

### Notificación persistente y acciones rápidas (recomendado)
- Mostrar notificación persistente mientras hay timer en ejecución:
  - Contenido: nombre, fase, tiempo restante.
  - Acciones: Pausar/Continuar, Reiniciar, Abrir app.
- Al pausar o completar, actualizar o cerrar la notificación según corresponda.
- Tocar la notificación abre la app en “En curso”.

## 5. Diferencias respecto de desktop

| Desktop | Mobile |
|---|---|
| Layout 2 columnas (lista + detalle) | 1 columna con navegación inferior |
| Barra de estado fija abajo de la ventana | Pill de estado en header + vista En curso |
| Editor en modal centrado | Editor en sheet de pantalla completa |
| Ajustes visibles en panel lateral | Ajustes colapsables en “En curso” |
| Estadísticas en panel derecho largo | Pantalla dedicada “Estadísticas” |
| Hover y atajos de teclado | Prioridad táctil; atajos opcionales con teclado externo |

## 6. Componentes/pantallas mobile

- `AppHeader` (marca + tema + pill estado)
- `BottomNav` (Temporizadores / En curso / Estadísticas)
- `TimerListScreen` (filtro, lista, vacío, guardar/cargar)
- `TimerCard`
- `ActiveScreen` (hero, progreso, controles, timeline, ajustes/nota)
- `StatsScreen` (objetivo semanal, resumen mensual, gráfico 7 días, actividad reciente)
- `TimerEditorSheet` (formulario + builder + entrada rápida)
- `ToastStack`

## 7. Reutilización del frontend actual

### Reutilizable tal cual
- Modelo de estado y entidades (timer, fase, historial, settings).
- Funciones de lógica: parseo/serialización (`25, b5`), validaciones, cálculo de progreso, avance de fase, auto-continue, estadísticas semanal/mensual, guardado/carga de perfil.
- Reglas de avisos y toggles.
- Textos/copy principales.

### Requiere adaptación
- Estructura de layout (de 2 columnas a pantallas/navegación mobile).
- Componentes de navegación (bottom nav).
- Editor (sheet full-screen).
- Barra de estado (pill/header + notificación nativa).
- Tamaños/espaciado táctil.

### Debe conectarse a backend (Tauri/Android)
- Tick confiable en segundo plano.
- Notificaciones nativas y notificación persistente.
- Persistencia en almacenamiento nativo.
- Sonido nativo (opcional).
- Restauración de estado al reabrir app.

## 8. Criterios de aceptación mobile

### Navegación y layout
- [ ] La app se usa en una sola columna sin scroll horizontal.
- [ ] La navegación inferior cambia entre Temporizadores, En curso y Estadísticas.
- [ ] Los controles principales tienen tamaño táctil cómodo (mínimo 44px).

### Funcionalidad (paridad con desktop)
- [ ] Crear/editar/eliminar temporizadores funciona igual.
- [ ] Constructor visual y entrada rápida funcionan y validan igual.
- [ ] Iniciar/pausar/continuar/reiniciar/saltar fase funciona.
- [ ] Auto-continuar respeta on/off.
- [ ] Avisos inicio/10 s/fin respetan configuración.
- [ ] Sonido suave opcional funciona (o queda preparado para nativo).
- [ ] Estadísticas semanal/mensual, objetivo y notas funcionan.
- [ ] Etiquetas y filtro funcionan.
- [ ] Guardar/cargar perfil conserva datos.

### Android/segundo plano (implementación real)
- [ ] Al salir a segundo plano, el timer continúa correctamente.
- [ ] Al volver, el estado se sincroniza sin perder tiempo.
- [ ] Las notificaciones nativas aparecen según configuración.
- [ ] La notificación persistente (si está activa) muestra fase y tiempo restante.
