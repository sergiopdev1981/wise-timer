# Handoff de implementación — Wise Timer Pro (Tauri v2)

Documento de entrega para implementar la app real reutilizando al máximo el prototipo `index.html` (HTML/CSS/JS). El backend nativo (temporizador real, persistencia, bandeja, notificaciones del sistema, audio nativo) se implementa en Tauri/Rust; el frontend mantiene la estructura y el diseño del prototipo.

## 0. Resumen de funcionalidades

| # | Funcionalidad | Prioridad | Estado en prototipo | Nota para implementación real |
|---|---|---|---|---|
| 1 | Lista de temporizadores con estado y progreso | MVP | Implementada | Conectar a estado persistido y tick real |
| 2 | Crear temporizador (nombre + secuencia) | MVP | Implementada | Validar y guardar en backend |
| 3 | Constructor visual de secuencia por bloques | MVP | Implementada | Reutilizable tal cual |
| 4 | Entrada rápida por texto (`25, b5, 25`) | MVP | Implementada | Reutilizar parser/serializador |
| 5 | Plantillas rápidas (Pomodoro, 52/17, Repaso corto) | Luego | Implementada | Reutilizable; opcionalmente configurables |
| 6 | Editar temporizador existente | MVP | Implementada | Al editar, reinicia la ejecución (regla actual) |
| 7 | Eliminar temporizador | MVP | Implementada | Confirmación opcional en app real |
| 8 | Ejecutar secuencia (Iniciar/Pausar/Continuar) | MVP | Implementada | El tick debe venir del backend/reloj confiable |
| 9 | Reiniciar temporizador | MVP | Implementada | Vuelve a fase 1, estado en espera |
| 10 | Saltar fase | MVP | Implementada | Avanza a la siguiente fase o completa |
| 11 | Línea de tiempo de fases | MVP | Implementada | Reutilizable |
| 12 | Continuar automáticamente entre fases | MVP | Implementada | Ajuste por temporizador |
| 13 | Avisos en la app (inicio fase, 10 s, fin) | MVP | Implementada | Complementar con notificaciones nativas |
| 14 | Configuración de avisos (toggles) | MVP | Implementada | Persistir en ajustes |
| 15 | Sonido suave opcional | Luego | Implementada (demo Web Audio) | Reemplazar por audio nativo/configurable |
| 16 | Modo claro/oscuro | MVP | Implementada | Persistir preferencia |
| 17 | Guardar/Cargar perfil local | MVP | Implementada (localStorage) | Reemplazar por persistencia Tauri |
| 18 | Estadísticas semanales (últimos 7 días) | Luego | Implementada | Calcular desde historial persistido |
| 19 | Objetivo semanal configurable | Luego | Implementada | Persistir meta |
| 20 | Resumen mensual | Luego | Implementada | Calcular desde historial persistido |
| 21 | Nota de sesión | Luego | Implementada | Guardar nota con la sesión completada |
| 22 | Categorías/etiquetas + filtro | Luego | Implementada | Persistir etiqueta y filtro opcional |
| 23 | Atajos de teclado | Luego | Implementada | Mantener y documentar en app |
| 24 | Barra de estado fija (lo que está pasando) | MVP | Implementada | Mantener como estado en vivo; conectar a estado real |
| 25 | Bandeja/segundo plano (sistema) | MVP | Simulada (indicador) | Implementar tray real de Tauri + notificaciones nativas |

---

## 1. Listado completo de funcionalidades

### MVP
1. **Gestión de temporizadores:** crear, editar, eliminar, seleccionar.
2. **Secuencias por fases:** trabajo/descanso con duración en minutos.
3. **Constructor visual + entrada rápida:** ambas formas sincronizables.
4. **Ejecución confiable:** iniciar, pausar, continuar, reiniciar, saltar fase.
5. **Estados claros:** en espera, en foco, descanso, pausado, completado.
6. **Auto-continuación opcional** por temporizador.
7. **Avisos de fase:** inicio de fase, aviso 10 segundos antes, fin de secuencia.
8. **Notificaciones no intrusivas:** in-app y nativas del sistema (al minimizar/a bandeja).
9. **Persistencia:** timers, ajustes, historial y perfil.
10. **Modo claro/oscuro.**
11. **Bandeja/segundo plano:** cerrar/minimizar a bandeja, seguir corriendo, restaurar.
12. **Accesibilidad básica:** teclado, foco visible, labels, estados no solo por color.

### Luego
1. Plantillas rápidas de secuencia.
2. Estadísticas semanales (últimos 7 días).
3. Objetivo semanal configurable.
4. Resumen mensual.
5. Notas de sesión guardadas en historial.
6. Categorías/etiquetas y filtro de lista.
7. Atajos de teclado globales/locales.
8. Sonido suave opcional (configurable).
9. Duplicar temporizador.
10. Exportar/importar perfil (JSON).

---

## 2. Especificación por funcionalidad

### 2.1 Lista de temporizadores
- **Objetivo:** ver todas las rutinas y su estado actual de un vistazo.
- **Flujo:**
  1. El usuario abre la app y ve la lista en el panel izquierdo.
  2. Cada tarjeta muestra nombre, fase actual, tiempo restante, estado y progreso total.
  3. Hace clic en una tarjeta para verla en el panel principal.
- **Estados UI:**
  - Vacío: mensaje “No hay temporizadores todavía” + CTA “Nuevo temporizador”.
  - Con elementos: tarjetas seleccionable/normal.
  - Seleccionado en foco: borde/acento verde.
  - Seleccionado en descanso: borde/acento ámbar.
  - Completado: badge “Completado”, tiempo `00:00`, barra neutra.
- **Reglas:** la selección no cambia el estado de ejecución; solo cambia el temporizador mostrado.
- **Copy clave:** “Tus temporizadores”, “Secuencias”, “No hay temporizadores todavía”.

### 2.2 Crear temporizador
- **Objetivo:** crear una rutina nueva sin depender solo de sintaxis.
- **Flujo:**
  1. Clic en “Nuevo temporizador”.
  2. Completar nombre, categoría (opcional), bloques o texto rápido.
  3. Clic en “Guardar temporizador”.
  4. El temporizador aparece en la lista y queda seleccionado.
- **Estados UI:** modal abierto, error de nombre vacío, error de secuencia inválida.
- **Reglas:** nombre obligatorio; al menos 1 fase; cada fase 1–600 minutos.
- **Copy clave:** “Nuevo temporizador”, “Guardar temporizador”.

### 2.3 Constructor visual de secuencia
- **Objetivo:** armar secuencias de forma guiada.
- **Flujo:**
  1. Agregar bloque “Trabajo” o “Descanso”.
  2. Ajustar minutos.
  3. Reordenar con subir/bajar o eliminar.
  4. Ver resumen total (fases/minutos).
- **Estados UI:** filas normales; botón subir deshabilitado en primera; bajar en última; eliminar deshabilitado si solo hay una fase.
- **Reglas:** no permitir secuencia vacía; cambios actualizan el resumen y el texto rápido.
- **Copy clave:** “Secuencia de fases”, “Agregar trabajo/descanso”, “N fases · X min en total”.

### 2.4 Entrada rápida por texto
- **Objetivo:** mantener velocidad para usuarios avanzados.
- **Flujo:**
  1. Escribir secuencia (ej. `25, b5, 25, b5, 25, b15`).
  2. Clic en “Aplicar texto” o Enter.
  3. El constructor visual se actualiza.
- **Estados UI:** input normal, error de parseo.
- **Reglas:** números = minutos de trabajo; prefijo `b`/`B` = descanso; separadores coma/espacio/punto y coma; aceptar decimal con punto/coma (normalizar); rango 1–600.
- **Copy clave:** “Entrada rápida (opcional)”, “Usa números para minutos de trabajo y b para descanso”.

### 2.5 Plantillas rápidas
- **Objetivo:** empezar rápido con rutinas comunes.
- **Flujo:** en el editor, clic en “Pomodoro”, “52/17” o “Repaso corto”; se carga la secuencia.
- **Estados UI:** botones normales/hover/focus.
- **Reglas:**
  - Pomodoro: `25, b5, 25, b5, 25, b15`
  - 52/17: `52, b17`
  - Repaso corto: `15, b3, 15`
- **Copy clave:** “Pomodoro 25·5”, “52/17 foco largo”, “Repaso corto 15·3”.

### 2.6 Editar temporizador
- **Objetivo:** ajustar una rutina existente.
- **Flujo:** seleccionar timer > “Editar secuencia” > cambiar datos > guardar.
- **Estados UI:** modal con datos precargados.
- **Reglas:** al guardar cambios se reinicia la ejecución del timer (fase 1, en espera) para evitar inconsistencias con la secuencia nueva. Se conserva la nota actual (decisión del prototipo; confirmar en producto).
- **Copy clave:** “Editar temporizador”, “Guardar temporizador”.

### 2.7 Eliminar temporizador
- **Objetivo:** quitar rutinas que ya no se usan.
- **Flujo:** seleccionar timer > “Eliminar”.
- **Estados UI:** acción destructiva (estilo rojo discreto).
- **Reglas:** elimina de la lista y del almacenamiento. Si era el seleccionado, seleccionar el anterior o el primero disponible. En app real: agregar confirmación.
- **Copy clave:** “Eliminar”, “Temporizador eliminado”.

### 2.8 Ejecución (iniciar/pausar/continuar)
- **Objetivo:** controlar la sesión con mínima fricción.
- **Flujo:**
  1. Clic en “Iniciar”.
  2. El contador baja cada segundo.
  3. Clic en “Pausar” detiene.
  4. Clic en “Continuar” retoma.
- **Estados UI:**
  - En espera: botón “Iniciar”.
  - En ejecución: botón “Pausar”, indicador “En foco/Descanso en curso”.
  - Pausado: botón “Continuar”, texto “Temporizador en pausa”.
- **Reglas:** el botón principal cambia según estado; si está completado, muestra “Reiniciar y empezar”.
- **Copy clave:** “Iniciar”, “Pausar”, “Continuar”, “Reiniciar y empezar”.

### 2.9 Reiniciar y saltar fase
- **Objetivo:** recuperar control rápido.
- **Flujo:** “Reiniciar” vuelve al inicio; “Saltar fase” avanza.
- **Estados UI:** “Saltar fase” deshabilitado si está completado.
- **Reglas:**
  - Reiniciar: fase actual = primera, tiempo restante = duración de fase 1, estado = idle.
  - Saltar fase: si hay siguiente fase, pasa a ella (respeta auto-continue); si era la última, completa la secuencia.
- **Copy clave:** “Reiniciar”, “Saltar fase”, “Temporizador reiniciado”.

### 2.10 Auto-continuación
- **Objetivo:** permitir sesiones fluidas o pausas manuales.
- **Flujo:** activar/desactivar el switch “Continuar automáticamente”.
- **Estados UI:** switch on/off.
- **Reglas:** si está activo, al terminar una fase inicia la siguiente automáticamente; si no, queda en espera mostrando “Siguiente fase lista”.
- **Copy clave:** “Continuar automáticamente”.

### 2.11 Avisos y notificaciones
- **Objetivo:** avisar sin interrumpir con modales.
- **Flujo:** según configuración, mostrar aviso al iniciar fase, a los 10 s finales y al completar.
- **Estados UI:** toast in-app (esquina inferior derecha), no bloqueante.
- **Reglas:**
  - Inicio de fase: solo si `notifyStart` activo.
  - 10 segundos: solo si `notifyWarn10` activo; se dispara una vez por fase (`warned10`).
  - Fin de secuencia: solo si `notifyEnd` activo.
  - En app real, además enviar notificación nativa si la ventana está oculta/minimizada o el usuario lo habilita.
- **Copy clave:** “Fase iniciada”, “Nueva fase”, “Quedan 10 segundos”, “Secuencia completada”.

### 2.12 Sonido suave opcional
- **Objetivo:** refuerzo auditivo discreto.
- **Flujo:** activar “Sonido suave”; se reproduce un tono breve en avisos habilitados.
- **Estados UI:** switch on/off.
- **Reglas:** apagado por defecto. En prototipo usa Web Audio; en Tauri usar audio nativo. Respetar “No molestar”/preferencia del sistema cuando sea posible.
- **Copy clave:** “Sonido suave”, “Reproducir un tono breve junto al aviso (opcional)”.

### 2.13 Modo claro/oscuro
- **Objetivo:** comodidad visual.
- **Flujo:** clic en botón de tema en la barra superior.
- **Estados UI:** icono luna (modo claro activo) / sol (modo oscuro activo), `aria-pressed`.
- **Reglas:** persistir preferencia; aplicar tokens de tema.
- **Copy clave:** “Activar modo oscuro/claro”.

### 2.14 Guardar/Cargar perfil
- **Objetivo:** conservar configuración y rutinas.
- **Flujo:** “Guardar perfil” guarda estado; “Cargar perfil guardado” lo restaura.
- **Estados UI:** toasts de éxito/ausencia/error de lectura.
- **Reglas:** en prototipo usa `localStorage` con fallback en memoria. En Tauri guardar JSON en app data. Incluir versión de esquema.
- **Copy clave:** “Guardar perfil”, “Cargar perfil guardado”.

### 2.15 Estadísticas semanales
- **Objetivo:** mostrar progreso reciente.
- **Flujo:** al completar secuencias, el gráfico semanal se actualiza.
- **Estados UI:** barras por día (últimos 7 días), contador total, lista de actividad reciente o vacío.
- **Reglas:** ventana móvil de 7 días (hoy + 6 días anteriores). Conteo por fecha local. El historial guarda completaciones.
- **Copy clave:** “Estadísticas de la semana”, “Sesiones completadas en los últimos 7 días”.

### 2.16 Objetivo semanal
- **Objetivo:** motivación ligera.
- **Flujo:** ajustar número “Meta”; ver progreso.
- **Estados UI:** barra de progreso y texto “faltan X sesiones” / “Meta cumplida”.
- **Reglas:** meta entera 1–50. Progreso = sesiones completadas en últimos 7 días / meta.
- **Copy clave:** “Objetivo semanal”, “Meta cumplida”.

### 2.17 Resumen mensual
- **Objetivo:** visión de mediano plazo.
- **Flujo:** ver bloque “Resumen mensual”.
- **Estados UI:** sesiones del mes, minutos acumulados, mejor día.
- **Reglas:** mes calendario actual (fecha local). Minutos = suma de `totalMinutes` de completaciones del mes. Mejor día = día con más completaciones.
- **Copy clave:** “Resumen mensual”, “Este mes”.

### 2.18 Nota de sesión
- **Objetivo:** registrar contexto de trabajo.
- **Flujo:** escribir nota en el panel lateral; al completar secuencia se guarda en historial.
- **Estados UI:** textarea; actividad reciente muestra nota si existe.
- **Reglas:** la nota pertenece al temporizador activo; al completar se copia al registro histórico y se limpia la nota del timer.
- **Copy clave:** “Nota de sesión”, “Anota en qué estás trabajando”.

### 2.19 Categorías/etiquetas y filtro
- **Objetivo:** organizar rutinas.
- **Flujo:** asignar etiqueta al crear/editar; filtrar lista por categoría.
- **Estados UI:** sugerencias (Trabajo, Estudio, Personal, Sin etiqueta), input libre, pill en tarjeta, selector “Todas”.
- **Reglas:** etiqueta texto corto (máx. 24). Filtro `all` o etiqueta exacta. Si la categoría filtrada desaparece, volver a “Todas”.
- **Copy clave:** “Categoría / etiqueta”, “Todas”.

### 2.20 Atajos de teclado
- **Objetivo:** uso rápido en escritorio.
- **Flujo:** usar teclas cuando no se está escribiendo.
- **Estados UI:** ayuda visible en panel lateral.
- **Reglas:** ver sección 5.

### 2.21 Barra de estado fija
- **Objetivo:** mostrar de forma compacta lo que está pasando ahora, sin acciones redundantes.
- **Flujo:**
  1. La barra permanece visible en la parte inferior de la ventana.
  2. Actualiza su contenido según el temporizador activo/seleccionado.
  3. No incluye botones de navegación (el usuario ya está en la app).
- **Estados UI:** en foco, descanso, en pausa, en espera, completado.
- **Reglas/contenido mínimo:**
  - Estado actual.
  - Nombre del temporizador activo.
  - Fase actual (ej. “Trabajo 2 de 4”).
  - Tiempo restante.
  - Indicación breve de auto-continuar (on/off) y/o siguiente fase cuando cabe.
- **Copy clave:** “En foco”, “Descanso”, “En pausa”, “En espera”, “Completado”, “Auto-continuar: sí/no”.

### 2.22 Bandeja / segundo plano (UX esperado)
- **Objetivo:** que el timer siga funcionando sin molestar.
- **Flujo esperado real:**
  1. Usuario minimiza o cierra a bandeja.
  2. La app sigue contando.
  3. La bandeja del sistema muestra estado y tiempo restante.
  4. Notificación nativa al cambiar fase / 10 s / finalizar.
  5. Al restaurar la ventana, la barra de estado fija refleja el estado real actual.
- **Estados UI:** barra de estado fija en la app; icono/menú de bandeja en el sistema (Tauri).
- **Reglas:** no perder el tick al ocultar ventana; evitar múltiples instancias; al restaurar, sincronizar tiempo real.

---

## 3. Estructura de UI para implementación

### Pantallas/secciones (una sola ventana)
1. **Barra superior (fija/sticky):**
   - Marca: “Wise Timer Pro” + subtítulo.
   - Pill de estado en segundo plano.
   - Botón de tema.
2. **Panel izquierdo (lista):**
   - Título y descripción.
   - CTA “Nuevo temporizador”.
   - Filtro por categoría.
   - Lista de tarjetas.
   - Estado vacío.
   - Acciones de perfil (guardar/cargar).
3. **Panel principal (detalle/ejecución):**
   - Encabezado: estado actual, nombre, fase N de total, acciones editar/eliminar.
   - Bloque foco: etiqueta de fase, tiempo grande, contexto, barra de progreso, controles.
   - Resumen lateral: fase actual, tiempo total, completado, siguiente, auto-continue, avisos, nota, atajos.
   - Línea de tiempo de fases.
   - Estadísticas: objetivo semanal, resumen mensual, gráfico 7 días, actividad reciente.
4. **Modal/editor (diálogo):**
   - Nombre.
   - Categoría.
   - Constructor visual.
   - Entrada rápida.
   - Cancelar/Guardar.
5. **Toasts:** pila no bloqueante en esquina inferior derecha (sobre la barra de estado).
6. **Barra de estado fija (inferior):** siempre visible; solo informativa (sin botón “Mostrar app”). Muestra estado, temporizador, fase, tiempo restante y auto-continuar/siguiente fase.

### Jerarquía y layout
- Layout principal: grid 2 columnas (`minmax(300px,400px)` + contenido) en desktop amplio.
- Panel izquierdo sticky en desktop.
- Panel principal en flujo vertical, sin superposición.
- Barra de estado fija abajo (siempre visible); el contenido deja espacio inferior para no quedar tapado.
- Modal nativo para edición/creación (foco atrapado por el navegador en prototipo; mantener comportamiento accesible en Tauri).
- Toasts fuera del flujo, con `aria-live="polite"`.

### Responsive/desktop
- >1120px: dos columnas.
- <=1120px: una columna (lista arriba, detalle abajo).
- <=720px: paddings reducidos, controles apilados, stats en una columna.
- <=420px: filas del editor y stats se apilan.
- App desktop: ancho mínimo recomendado 960px; ideal 1280px+. No scroll horizontal.

---

## 4. Guía visual (design tokens)

### Tipografía
- Fuente: `DM Sans`, fallback `system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif`.
- Tamaños clave: body 16px, labels 12–14px, título panel 20px, título detalle 30px, tiempo 56–96px.
- Números: `font-variant-numeric: tabular-nums`.

### Paleta (claro)
| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#F6F8F7` | Fondo general |
| `--bg-subtle` | `#EEF2F0` | Fondos suaves |
| `--surface` | `#FFFFFF` | Tarjetas/paneles |
| `--surface-alt` | `#F2F6F4` | Superficies secundarias |
| `--surface-hover` | `#F8FAF9` | Hover |
| `--border` | `#D9E3DF` | Bordes |
| `--border-strong` | `#B9C9C2` | Bordes/input |
| `--text` | `#1D2623` | Texto principal |
| `--text-muted` | `#5B6965` | Texto secundario |
| `--focus` | `#3E7A63` | Acento foco |
| `--focus-soft` | `#E8F2EE` | Fondo foco |
| `--focus-strong` | `#2F6652` | Texto foco |
| `--break` | `#B8743F` | Acento descanso |
| `--break-soft` | `#FBF1E8` | Fondo descanso |
| `--break-strong` | `#9A5C2E` | Texto descanso |
| `--danger` | `#B45454` | Destructivo |

### Paleta (oscuro)
| Token | Valor |
|---|---|
| `--bg` | `#141A18` |
| `--bg-subtle` | `#111716` |
| `--surface` | `#1C2422` |
| `--surface-alt` | `#202A28` |
| `--surface-hover` | `#24302D` |
| `--border` | `#32403C` |
| `--border-strong` | `#47605A` |
| `--text` | `#E7ECEA` |
| `--text-muted` | `#AAB6B2` |
| `--focus` | `#6FB596` |
| `--focus-soft` | `#1E332C` |
| `--focus-strong` | `#8CCCAD` |
| `--break` | `#E2A86A` |
| `--break-soft` | `#33271D` |
| `--break-strong` | `#F0C28E` |
| `--danger` | `#E07A7A` |

### Espaciado, radios, sombras
- Espaciado base: 4/8/10/12/14/16/20/24/28.
- Radios: 18px (modal), 14px (paneles/cards grandes), 12px (tarjetas), 10px (botones/inputs), 999px (pills).
- Sombra: suave (`0 1px 2px ... 0 6px 16px ...`).
- Transiciones: 180–260ms, ease-out.

### Estilos por estado
- **Focus (trabajo):** verde (`--focus*`), barra verde, badge/fill verde.
- **Break (descanso):** ámbar (`--break*`), barra ámbar.
- **Paused:** conserva color de fase, texto/estado “Pausado”.
- **Completed:** neutro, `00:00`, badge “Completado”, barra neutra.
- **Error:** texto/borde `--danger` en campos inválidos.

### Iconografía
- SVG inline simple (stroke/fill), estilo consistente 1.8px, esquinas redondeadas.
- Íconos usados: reloj/marca, play, pause, reinicio, editar, eliminar, cerrar, luna/sol, más.

---

## 5. Interacciones y accesibilidad

### Atajos de teclado (exactos)
| Tecla | Acción | Condición |
|---|---|---|
| `Espacio` | Iniciar/Pausar/Continuar (o reiniciar y empezar si completado) | Solo si no hay foco en input/textarea/select/contenteditable, no hay modificadores (Ctrl/Meta/Alt), y el editor no está abierto. Ignora si el foco está en botón/enlace. |
| `R` | Reiniciar temporizador seleccionado | Mismas condiciones; ignora en controles interactivos. |
| `N` | Abrir “Nuevo temporizador” | Mismas condiciones; ignora en controles interactivos. |
| `Enter` | Aplicar entrada rápida | Cuando el foco está en el campo de entrada rápida. |
| `Tab` / `Shift+Tab` | Navegación por controles | Nativo. |
| `Esc` | Cerrar modal | Nativo del `<dialog>`. |

### Sonidos / notificaciones
- **Canales:** toast in-app (siempre disponible) + sonido suave opcional + notificación nativa (recomendada en Tauri).
- **Eventos:** inicio de fase, aviso 10 segundos, fin de secuencia.
- **Configuración:** 4 toggles: Inicio de fase, Aviso de 10 segundos, Fin de secuencia, Sonido suave.
- **Default:** avisos activados; sonido desactivado.
- **Sonido:** en prototipo tono Web Audio breve. En real: archivo corto/local, volumen bajo por defecto, respetar silencio del sistema.

### Bandeja / segundo plano (UX esperado)
- Minimizar a bandeja no detiene timers.
- Menú de bandeja del sistema recomendado: Mostrar ventana, Iniciar/Pausar, Reiniciar, Salir.
- Tooltip de bandeja: `Nombre — Fase — mm:ss`.
- La barra inferior dentro de la app es solo de estado (sin acciones redundantes).
- Al restaurar ventana, refrescar estado desde backend (fuente de verdad).
- Si hay varios timers, definir política: MVP = solo un timer activo a la vez; o permitir múltiples con indicador claro.

---

## 6. Modelo de datos sugerido

### Entidades

#### Timer
```json
{
  "id": "t_abc123",
  "name": "Mañana de enfoque",
  "tag": "Trabajo",
  "phases": [
    { "type": "work", "minutes": 25 },
    { "type": "break", "minutes": 5 }
  ],
  "autoContinue": true,
  "currentPhaseIndex": 0,
  "remainingSeconds": 1500,
  "totalSecondsForPhase": 1500,
  "status": "idle",
  "warned10": false,
  "note": "Preparar presentación"
}
```

#### CompletionRecord (historial)
```json
{
  "id": "h_001",
  "timerId": "t_abc123",
  "name": "Mañana de enfoque",
  "completedAt": "2026-12-29T09:40:00.000Z",
  "totalMinutes": 100,
  "note": "Planificación del día"
}
```

#### Settings
```json
{
  "theme": "light",
  "weeklyGoal": 5,
  "notifications": {
    "start": true,
    "warn10": true,
    "end": true,
    "sound": false
  }
}
```

#### AppState (persistido)
```json
{
  "version": 1,
  "selectedTimerId": "t_abc123",
  "filterTag": "all",
  "timers": [],
  "history": [],
  "settings": {
    "theme": "light",
    "weeklyGoal": 5,
    "notifications": { "start": true, "warn10": true, "end": true, "sound": false }
  }
}
```

### Reglas de datos
- `status`: `idle | running | paused | completed`.
- `type`: `work | break`.
- `minutes`: número > 0 y <= 600.
- `weeklyGoal`: entero 1–50.
- `history`: guardar máximo razonable (ej. 500) o paginar.
- Guardar timestamps en ISO UTC; calcular estadísticas en hora local.

---

## 7. Mapa de reutilización del prototipo

### Reutilizable tal cual (frontend)
- **HTML:** estructura general de layout, paneles, modal, tarjetas, timeline, bloques de estadísticas.
- **CSS:** tokens, tema claro/oscuro, componentes, responsive, estilos de estado (focus/break/completed), toasts.
- **JS reutilizable como lógica UI:**
  - `parseSequenceText()` / `sequenceToText()`
  - helpers de formato (`formatTime`, `formatMinutes`)
  - render de lista, detalle, timeline, estadísticas
  - validaciones del editor
  - manejo de atajos (con adaptación)
  - plantillas rápidas

### Demo/mock a reemplazar por backend
- `setInterval` de 1s en frontend → tick confiable en backend (o reloj monotónico).
- `localStorage` → persistencia Tauri (archivo JSON/SQLite).
- Indicador de bandeja simulado → tray real Tauri.
- Toasts in-app solamente → notificaciones nativas + toasts.
- Web Audio simple → sonido nativo.
- Historial de ejemplo precargado → datos reales.

### Contrato frontend ↔ backend (eventos/acciones)
Frontend emite (invoke):
- `timer_create(payload)`
- `timer_update(id, payload)`
- `timer_delete(id)`
- `timer_select(id)`
- `timer_start(id)`
- `timer_pause(id)`
- `timer_reset(id)`
- `timer_skip_phase(id)`
- `timer_set_auto_continue(id, value)`
- `timer_set_note(id, note)`
- `settings_update(settings)`
- `profile_save()`
- `profile_load()`
- `app_set_theme(theme)`
- `window_minimize_to_tray()`
- `window_restore()`

Backend emite (events):
- `timer_tick` `{ timerId, remainingSeconds, currentPhaseIndex, status }`
- `phase_started` `{ timerId, phaseIndex, type, minutes }`
- `phase_warning_10s` `{ timerId, phaseIndex }`
- `sequence_completed` `{ timerId, completedAt, totalMinutes }`
- `state_changed` `{ state }` (o estado parcial)
- `tray_action` `{ action }`

### Recomendación de integración
- Mantener el frontend como “vista” y mover la fuente de verdad al backend.
- El frontend renderiza a partir de `state_changed`.
- Evitar doble tick (si backend emite tick, no correr otro intervalo local).

---

## 8. Criterios de aceptación

### Gestión de temporizadores
- [ ] Puedo crear un timer con nombre y al menos una fase.
- [ ] Puedo editar un timer y los cambios se guardan.
- [ ] Puedo eliminar un timer y desaparece de la lista.
- [ ] La lista muestra estado, fase actual, tiempo y progreso.

### Secuencias
- [ ] Acepta `25, b5, 25` y genera fases correctas.
- [ ] El constructor visual y el texto rápido quedan sincronizados.
- [ ] No permite fases inválidas (0, negativas, vacías, >600).

### Ejecución
- [ ] Iniciar/Pausar/Continuar funciona y actualiza el botón.
- [ ] Reiniciar vuelve a fase 1 en estado en espera.
- [ ] Saltar fase avanza correctamente.
- [ ] Auto-continue respeta on/off.
- [ ] Al completar la última fase, el estado pasa a “Completado”.

### Avisos
- [ ] Muestra aviso al iniciar fase cuando está habilitado.
- [ ] Muestra aviso a los 10 segundos una sola vez por fase.
- [ ] Muestra aviso al completar secuencia.
- [ ] Los toggles desactivan/activan cada aviso.
- [ ] Sonido suave solo suena si está activado.

### Persistencia y datos
- [ ] Timers, ajustes, historial y meta se guardan y restauran.
- [ ] El historial registra sesiones completadas con fecha y duración.
- [ ] La nota se guarda con la sesión completada.

### Estadísticas
- [ ] El gráfico semanal refleja los últimos 7 días.
- [ ] El objetivo semanal muestra progreso correcto.
- [ ] El resumen mensual muestra sesiones, minutos y mejor día del mes actual.

### Organización
- [ ] Puedo asignar etiqueta a un timer.
- [ ] Puedo filtrar la lista por categoría.
- [ ] Las etiquetas se ven en las tarjetas.

### UX desktop/accesibilidad
- [ ] Modo claro/oscuro funciona y persiste.
- [ ] Atajos Espacio/R/N funcionan con las reglas definidas.
- [ ] No hay modales bloqueantes para avisos de fase.
- [ ] Controles accesibles por teclado y con foco visible.
- [ ] La barra inferior fija muestra estado, temporizador, fase, tiempo restante y auto-continuar/siguiente fase.
- [ ] La barra inferior no incluye acciones redundantes como “Mostrar app”.
- [ ] En bandeja/segundo plano el timer sigue y la app restaura estado correcto.
