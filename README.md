<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Wise Timer Pro icon" width="96">
</p>

<h1 align="center">Wise Timer Pro</h1>

<p align="center">
  Temporizadores por secuencias para foco y descanso, con una interfaz calma y 100% local.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/UI-OpenDesign-353535?style=for-the-badge" alt="OpenDesign">
  <img src="https://img.shields.io/badge/App-Tauri%20v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri">
  <img src="https://img.shields.io/badge/Frontend-HTML%2FCSS%2FJS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Backend-Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/Linux-Stable-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Linux">
  <img src="https://img.shields.io/badge/Android-Beta%20(ARM64)-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android beta">
  <img src="https://img.shields.io/badge/license-MIT-2ea44f?style=for-the-badge" alt="MIT License">
</p>

<p align="center">
  <img src="docs/screenshots/main.png" alt="Wise Timer Pro desktop screenshot" width="100%">
</p>

## Overview

**Wise Timer Pro** es una app de escritorio y móvil (Android beta) para ejecutar secuencias de tiempo como `25, b5, 25, b5, 25, b15`. Está pensada para foco/descanso, con controles simples, notificaciones y estadísticas locales.

## Features

- **Secuencias por fases** (trabajo/descanso), con constructor visual y entrada rápida.
- **Controles de ejecución**: iniciar, pausar/continuar, reiniciar y saltar fase.
- **Auto-continuación** entre fases.
- **Notificaciones** in-app y nativas (inicio de fase, aviso de 10s, fin de secuencia).
- **Bandeja del sistema** en desktop (mostrar app, iniciar/pausar, reiniciar, salir).
- **Estadísticas**: objetivo semanal, progreso y resumen mensual.
- **Notas, categorías y plantillas**.
- **Modo claro/oscuro**.
- **Persistencia local** de timers, ajustes, historial y perfil.

## Platform status

| Platform | Status | Notes |
|---|---|---|
| Linux (Tauri v2) | Stable | App desktop funcional |
| Android (Tauri v2) | Beta | APK ARM64 funcional (probado en emulador). Pendiente: notificación persistente/segundo plano y permisos POST_NOTIFICATIONS en Android 13+ |

## Download / Install (Linux)

Los paquetes se generan localmente con Tauri:

```bash
source "$HOME/.cargo/env"
pnpm install
pnpm tauri build
```

Artefactos generados en `src-tauri/target/release/bundle/`:

- `deb/` (Debian/Ubuntu)
- `rpm/` (Fedora/RHEL)
- `appimage/` (portable)
- `pacman/` (Arch)

Ejemplo en Fedora:

```bash
sudo dnf install "./src-tauri/target/release/bundle/rpm/Wise Timer Pro-0.2.0-1.x86_64.rpm"
```

## Development

### Prerequisites

- Node.js + pnpm
- Rust (stable)
- Dependencias de Tauri para Linux (WebKitGTK)

### Run in dev mode

```bash
source "$HOME/.cargo/env"
pnpm install
pnpm tauri dev
```

### Android (beta)

```bash
source "$HOME/.cargo/env"
export ANDROID_HOME="$HOME/Android/Sdk"
export NDK_HOME="$ANDROID_HOME/ndk/<version>"
pnpm tauri android init   # solo la primera vez

# APK debug (universal)
pnpm tauri android build --apk --debug

# APK release ARM64 (recomendado para celular)
pnpm tauri android build --apk --target aarch64
```

APK generado (release ARM64, sin firmar por defecto en release):
`src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk`

## Privacy

- Los datos se guardan **localmente** en tu dispositivo.
- No requiere cuenta ni servicios externos para funcionar.

## Project structure

```text
app/                 # Frontend (HTML/CSS/JS)
src-tauri/           # Backend Rust + configuración Tauri
docs/design/         # Handoff y prototipos de OpenDesign
docs/screenshots/    # Capturas para README
```

## Design & credits

- UI/UX diseñada en [OpenDesign](https://opendesign.dev).
- Handoff/prototipos: `docs/design/HANDOFF_IMPLEMENTACION.md`, `docs/design/index.html`, `docs/design/HANDOFF_MOBILE.md`.
- Implementación: Tauri v2 + HTML/CSS/JS + Rust.

## Contributing

Contribuciones, ideas y reportes son bienvenidos.

1. Abrí un issue con el contexto.
2. Para cambios de código, creá un fork/branch y enviá un PR.
3. Mantené los cambios alineados con el diseño y el estilo existente.

## License

[MIT](./LICENSE) — libre, gratis y de código abierto. Podés usarlo, modificarlo y compartirlo.
