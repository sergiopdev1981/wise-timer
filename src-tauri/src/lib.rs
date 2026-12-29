use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::PathBuf,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum PhaseType {
    Work,
    Break,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Phase {
    #[serde(rename = "type")]
    phase_type: PhaseType,
    minutes: u32,
    #[serde(default)]
    label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum TimerStatus {
    Idle,
    Running,
    Paused,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimerItem {
    id: String,
    name: String,
    tag: String,
    phases: Vec<Phase>,
    auto_continue: bool,
    current_phase_index: usize,
    remaining_seconds: u32,
    total_seconds_for_phase: u32,
    status: TimerStatus,
    warned_10: bool,
    note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompletionRecord {
    id: String,
    timer_id: String,
    name: String,
    completed_at: String,
    total_minutes: u32,
    note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotificationSettings {
    start: bool,
    warn10: bool,
    end: bool,
    sound: bool,
}

impl Default for NotificationSettings {
    fn default() -> Self {
        Self { start: true, warn10: true, end: true, sound: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    theme: String,
    weekly_goal: u32,
    notifications: NotificationSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self { theme: "light".into(), weekly_goal: 5, notifications: NotificationSettings::default() }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppStateData {
    version: u32,
    selected_timer_id: Option<String>,
    filter_tag: String,
    timers: Vec<TimerItem>,
    history: Vec<CompletionRecord>,
    settings: Settings,
}

impl Default for AppStateData {
    fn default() -> Self {
        Self {
            version: 1,
            selected_timer_id: None,
            filter_tag: "all".into(),
            timers: vec![],
            history: vec![],
            settings: Settings::default(),
        }
    }
}

struct AppStore(Mutex<AppStateData>);

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    // Howard Hinnant's civil_from_days algorithm (public domain)
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe/1460 + doe/36524 - doe/146096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365*yoe + yoe/4 - yoe/100);
    let mp = (5*doy + 2)/153;
    let d = (doy - (153*mp + 2)/5 + 1) as i64;
    let m = if mp < 10 { mp as i64 + 3 } else { mp as i64 - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year, m, d)
}

fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
    let days = secs.div_euclid(86400);
    let mut rem = secs.rem_euclid(86400);
    let hour = rem / 3600; rem %= 3600;
    let min = rem / 60; let sec = rem % 60;
    let (y, m, d) = civil_from_days(days);
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", y, m, d, hour, min, sec)
}

fn uid(prefix: &str) -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    format!("{prefix}_{nanos}")
}

fn total_minutes(phases: &[Phase]) -> u32 {
    phases.iter().map(|p| p.minutes).sum()
}

fn normalize_phase(mut p: Phase) -> Phase {
    if p.minutes < 1 { p.minutes = 1; }
    if p.minutes > 600 { p.minutes = 600; }
    if p.label.trim().is_empty() {
        p.label = match p.phase_type { PhaseType::Work => "Trabajo".into(), PhaseType::Break => "Descanso".into() };
    }
    p
}

fn make_timer(name: String, tag: String, phases: Vec<Phase>, auto_continue: bool) -> TimerItem {
    let phases: Vec<Phase> = phases.into_iter().map(normalize_phase).collect();
    let first = phases.first();
    let total = first.map(|p| p.minutes * 60).unwrap_or(0);
    TimerItem {
        id: uid("t"),
        name,
        tag,
        phases,
        auto_continue,
        current_phase_index: 0,
        remaining_seconds: total,
        total_seconds_for_phase: total,
        status: TimerStatus::Idle,
        warned_10: false,
        note: String::new(),
    }
}

fn config_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("state.json"))
}

fn load_state(app: &AppHandle) -> AppStateData {
    let Some(path) = config_path(app) else { return AppStateData::default(); };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_state(app: &AppHandle, state: &AppStateData) {
    let Some(path) = config_path(app) else { return; };
    if let Some(parent) = path.parent() { let _ = fs::create_dir_all(parent); }
    if let Ok(s) = serde_json::to_string_pretty(state) {
        let _ = fs::write(path, s);
    }
}

fn emit_state(app: &AppHandle, state: &AppStateData) {
    let _ = app.emit("state_changed", state.clone());
    save_state(app, state);
    update_tray(app, state);
}

fn selected_or_first(state: &AppStateData) -> Option<String> {
    if let Some(id) = &state.selected_timer_id {
        if state.timers.iter().any(|t| &t.id == id) { return Some(id.clone()); }
    }
    state.timers.first().map(|t| t.id.clone())
}

fn core_create_timer(state: &mut AppStateData, payload: TimerPayload) -> Result<String, String> {
    if payload.name.trim().is_empty() { return Err("name required".into()); }
    if payload.phases.is_empty() { return Err("phases required".into()); }
    let timer = make_timer(payload.name.trim().to_string(), payload.tag.unwrap_or_default(), payload.phases, payload.auto_continue.unwrap_or(true));
    let id = timer.id.clone();
    state.timers.push(timer);
    state.selected_timer_id = Some(id.clone());
    Ok(id)
}

fn core_update_timer(state: &mut AppStateData, id: &str, payload: TimerPayload) -> Result<(), String> {
    if payload.name.trim().is_empty() { return Err("name required".into()); }
    if payload.phases.is_empty() { return Err("phases required".into()); }
    let t = state.timers.iter_mut().find(|t| t.id == id).ok_or("not found")?;
    t.name = payload.name.trim().to_string();
    t.tag = payload.tag.unwrap_or_default();
    t.phases = payload.phases.into_iter().map(normalize_phase).collect();
    t.auto_continue = payload.auto_continue.unwrap_or(t.auto_continue);
    t.current_phase_index = 0;
    t.total_seconds_for_phase = t.phases.first().map(|p| p.minutes * 60).unwrap_or(0);
    t.remaining_seconds = t.total_seconds_for_phase;
    t.status = TimerStatus::Idle;
    t.warned_10 = false;
    Ok(())
}

fn core_delete_timer(state: &mut AppStateData, id: &str) {
    state.timers.retain(|t| t.id != id);
    if state.selected_timer_id.as_deref() == Some(id) {
        state.selected_timer_id = state.timers.first().map(|t| t.id.clone());
    }
}

fn core_select_timer(state: &mut AppStateData, id: &str) {
    if state.timers.iter().any(|t| t.id == id) {
        state.selected_timer_id = Some(id.to_string());
    }
}

fn core_start_timer(state: &mut AppStateData, id: &str) {
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
        match t.status {
            TimerStatus::Completed => {
                t.current_phase_index = 0;
                t.total_seconds_for_phase = t.phases.first().map(|p| p.minutes * 60).unwrap_or(0);
                t.remaining_seconds = t.total_seconds_for_phase;
                t.warned_10 = false;
                t.status = TimerStatus::Running;
            }
            TimerStatus::Idle | TimerStatus::Paused => { t.status = TimerStatus::Running; }
            TimerStatus::Running => {}
        }
    }
}

fn core_pause_timer(state: &mut AppStateData, id: &str) {
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
        if t.status == TimerStatus::Running { t.status = TimerStatus::Paused; }
    }
}

fn core_reset_timer(state: &mut AppStateData, id: &str) {
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
        t.current_phase_index = 0;
        t.total_seconds_for_phase = t.phases.first().map(|p| p.minutes * 60).unwrap_or(0);
        t.remaining_seconds = t.total_seconds_for_phase;
        t.status = TimerStatus::Idle;
        t.warned_10 = false;
    }
}

fn core_skip_phase(state: &mut AppStateData, id: &str) {
    let mut completed_record: Option<CompletionRecord> = None;
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
        if t.current_phase_index + 1 < t.phases.len() {
            t.current_phase_index += 1;
            t.total_seconds_for_phase = t.phases[t.current_phase_index].minutes * 60;
            t.remaining_seconds = t.total_seconds_for_phase;
            t.warned_10 = false;
        } else {
            t.status = TimerStatus::Completed;
            t.remaining_seconds = 0;
            t.warned_10 = false;
            completed_record = Some(CompletionRecord {
                id: uid("h"),
                timer_id: t.id.clone(),
                name: t.name.clone(),
                completed_at: now_iso(),
                total_minutes: total_minutes(&t.phases),
                note: t.note.clone(),
            });
            t.note.clear();
        }
    }
    if let Some(rec) = completed_record { state.history.insert(0, rec); }
}

fn core_set_auto_continue(state: &mut AppStateData, id: &str, value: bool) {
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) { t.auto_continue = value; }
}

fn core_set_note(state: &mut AppStateData, id: &str, note: String) {
    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) { t.note = note; }
}

fn core_update_settings(state: &mut AppStateData, settings: Settings) {
    state.settings = settings;
}

fn core_set_theme(state: &mut AppStateData, theme: String) {
    state.settings.theme = theme;
}

fn core_set_filter_tag(state: &mut AppStateData, filter_tag: String) {
    state.filter_tag = filter_tag;
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum TickEventKind {
    Tick,
    Warning10s,
    PhaseStarted,
    SequenceCompleted,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TickEvent {
    kind: TickEventKind,
    timer_id: String,
    phase_index: usize,
    remaining_seconds: u32,
    status: TimerStatus,
}

fn core_tick(state: &mut AppStateData) -> Vec<TickEvent> {
    let mut changed = false;
    let mut events: Vec<TickEvent> = vec![];
    let mut completions: Vec<CompletionRecord> = vec![];

    for t in state.timers.iter_mut() {
        if t.status != TimerStatus::Running { continue; }
        if t.remaining_seconds == 0 { continue; }
        t.remaining_seconds -= 1;
        changed = true;
        events.push(TickEvent { kind: TickEventKind::Tick, timer_id: t.id.clone(), phase_index: t.current_phase_index, remaining_seconds: t.remaining_seconds, status: t.status.clone() });

        if t.remaining_seconds == 10 && !t.warned_10 {
            t.warned_10 = true;
            events.push(TickEvent { kind: TickEventKind::Warning10s, timer_id: t.id.clone(), phase_index: t.current_phase_index, remaining_seconds: t.remaining_seconds, status: t.status.clone() });
        }

        if t.remaining_seconds == 0 {
            if t.current_phase_index + 1 < t.phases.len() {
                t.current_phase_index += 1;
                t.total_seconds_for_phase = t.phases[t.current_phase_index].minutes * 60;
                t.remaining_seconds = t.total_seconds_for_phase;
                t.warned_10 = false;
                if !t.auto_continue { t.status = TimerStatus::Paused; }
                events.push(TickEvent { kind: TickEventKind::PhaseStarted, timer_id: t.id.clone(), phase_index: t.current_phase_index, remaining_seconds: t.remaining_seconds, status: t.status.clone() });
            } else {
                t.status = TimerStatus::Completed;
                t.warned_10 = false;
                let rec = CompletionRecord {
                    id: uid("h"),
                    timer_id: t.id.clone(),
                    name: t.name.clone(),
                    completed_at: now_iso(),
                    total_minutes: total_minutes(&t.phases),
                    note: t.note.clone(),
                };
                t.note.clear();
                completions.push(rec);
                events.push(TickEvent { kind: TickEventKind::SequenceCompleted, timer_id: t.id.clone(), phase_index: t.current_phase_index, remaining_seconds: 0, status: t.status.clone() });
            }
        }
    }

    for rec in completions { state.history.insert(0, rec); }
    if state.history.len() > 500 { state.history.truncate(500); }
    if !changed { events.clear(); }
    events
}

#[tauri::command]
fn get_state(store: State<'_, AppStore>) -> AppStateData {
    store.0.lock().unwrap().clone()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimerPayload {
    name: String,
    tag: Option<String>,
    phases: Vec<Phase>,
    auto_continue: Option<bool>,
}

#[tauri::command]
fn timer_create(app: AppHandle, store: State<'_, AppStore>, payload: TimerPayload) -> Result<AppStateData, String> {
    let mut state = store.0.lock().unwrap();
    core_create_timer(&mut state, payload)?;
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
fn timer_update(app: AppHandle, store: State<'_, AppStore>, id: String, payload: TimerPayload) -> Result<AppStateData, String> {
    let mut state = store.0.lock().unwrap();
    core_update_timer(&mut state, &id, payload)?;
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
fn timer_delete(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_delete_timer(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_select(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_select_timer(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_start(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_start_timer(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_pause(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_pause_timer(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_reset(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_reset_timer(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_skip_phase(app: AppHandle, store: State<'_, AppStore>, id: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_skip_phase(&mut state, &id);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_set_auto_continue(app: AppHandle, store: State<'_, AppStore>, id: String, value: bool) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_set_auto_continue(&mut state, &id, value);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn timer_set_note(app: AppHandle, store: State<'_, AppStore>, id: String, note: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_set_note(&mut state, &id, note);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn settings_update(app: AppHandle, store: State<'_, AppStore>, settings: Settings) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_update_settings(&mut state, settings);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn app_set_theme(app: AppHandle, store: State<'_, AppStore>, theme: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_set_theme(&mut state, theme);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn profile_save(app: AppHandle, store: State<'_, AppStore>) -> Result<String, String> {
    let state = store.0.lock().unwrap().clone();
    save_state(&app, &state);
    Ok("saved".into())
}

#[tauri::command]
fn profile_load(app: AppHandle, store: State<'_, AppStore>) -> AppStateData {
    let loaded = load_state(&app);
    let mut state = store.0.lock().unwrap();
    *state = loaded;
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

#[tauri::command]
fn set_filter_tag(app: AppHandle, store: State<'_, AppStore>, filter_tag: String) -> AppStateData {
    let mut state = store.0.lock().unwrap();
    core_set_filter_tag(&mut state, filter_tag);
    let snapshot = state.clone();
    drop(state);
    emit_state(&app, &snapshot);
    snapshot
}

fn send_native_notification(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

fn tick_once(app: &AppHandle) {
    let store = app.state::<AppStore>();
    let mut state = store.0.lock().unwrap();
    let notify_start = state.settings.notifications.start;
    let notify_warn10 = state.settings.notifications.warn10;
    let notify_end = state.settings.notifications.end;
    let events = core_tick(&mut state);
    if events.is_empty() { return; }
    let snapshot = state.clone();
    drop(state);

    for ev in &events {
        match ev.kind {
            TickEventKind::Tick => {
                let _ = app.emit("timer_tick", serde_json::json!({
                    "timerId": ev.timer_id,
                    "remainingSeconds": ev.remaining_seconds,
                    "currentPhaseIndex": ev.phase_index,
                    "status": ev.status,
                }));
            }
            TickEventKind::Warning10s => {
                let _ = app.emit("phase_warning_10s", serde_json::json!({
                    "timerId": ev.timer_id,
                    "phaseIndex": ev.phase_index,
                }));
                if notify_warn10 {
                    let name = snapshot.timers.iter().find(|t| t.id == ev.timer_id).map(|t| t.name.clone()).unwrap_or_else(|| "Temporizador".into());
                    send_native_notification(app, "Wise Timer Pro", &format!("{}: quedan 10 segundos.", name));
                }
            }
            TickEventKind::PhaseStarted => {
                let t = snapshot.timers.iter().find(|t| t.id == ev.timer_id);
                let (ptype, minutes, name) = if let Some(t) = t {
                    let p = t.phases.get(ev.phase_index);
                    (p.map(|p| p.phase_type.clone()).unwrap_or(PhaseType::Work), p.map(|p| p.minutes).unwrap_or(0), t.name.clone())
                } else { (PhaseType::Work, 0, "Temporizador".into()) };
                let _ = app.emit("phase_started", serde_json::json!({
                    "timerId": ev.timer_id,
                    "phaseIndex": ev.phase_index,
                    "type": ptype,
                    "minutes": minutes,
                }));
                if notify_start {
                    let kind = match ptype { PhaseType::Work => "Trabajo", PhaseType::Break => "Descanso" };
                    send_native_notification(app, "Wise Timer Pro", &format!("{}: {} ({} min).", name, kind, minutes));
                }
            }
            TickEventKind::SequenceCompleted => {
                let (name, total_minutes_v) = snapshot.timers.iter().find(|t| t.id == ev.timer_id)
                    .map(|t| (t.name.clone(), total_minutes(&t.phases)))
                    .unwrap_or_else(|| ("Temporizador".into(), 0));
                if notify_end {
                    send_native_notification(app, "Wise Timer Pro", &format!("{} terminó todas sus fases.", name));
                }
                let _ = app.emit("sequence_completed", serde_json::json!({
                    "timerId": ev.timer_id,
                    "completedAt": now_iso(),
                    "totalMinutes": total_minutes_v,
                }));
            }
        }
    }

    let _ = app.emit("state_changed", snapshot.clone());
    save_state(app, &snapshot);
    update_tray(app, &snapshot);
}

fn start_tick_loop(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        tick_once(&app);
    });
}

#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

fn tray_tooltip(state: &AppStateData) -> String {
    let selected = state.selected_timer_id.as_ref()
        .and_then(|id| state.timers.iter().find(|t| &t.id == id))
        .or_else(|| state.timers.first());
    if let Some(t) = selected {
        let phase = t.phases.get(t.current_phase_index);
        let phase_name = phase.map(|p| p.label.clone()).unwrap_or_else(|| "Fase".into());
        let mm = t.remaining_seconds / 60;
        let ss = t.remaining_seconds % 60;
        let status = match t.status { TimerStatus::Running => "En curso", TimerStatus::Paused => "Pausado", TimerStatus::Completed => "Completado", TimerStatus::Idle => "En espera" };
        format!("{} — {} — {:02}:{:02} ({})", t.name, phase_name, mm, ss, status)
    } else {
        "Wise Timer Pro".into()
    }
}

#[cfg(desktop)]
fn update_tray(app: &AppHandle, state: &AppStateData) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(tray_tooltip(state)));
    }
}
#[cfg(not(desktop))]
fn update_tray(_app: &AppHandle, _state: &AppStateData) {}

#[cfg(desktop)]
fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Mostrar app", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Iniciar/Pausar", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "Reiniciar", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &toggle, &reset, &quit])?;

    TrayIconBuilder::with_id("main-tray")
        .tooltip("Wise Timer Pro")
        .icon(app.default_window_icon().unwrap().clone())
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "toggle" => {
                let store = app.state::<AppStore>();
                let mut state = store.0.lock().unwrap();
                let id = selected_or_first(&state);
                if let Some(id) = id {
                    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
                        t.status = match t.status {
                            TimerStatus::Running => TimerStatus::Paused,
                            TimerStatus::Paused | TimerStatus::Idle => TimerStatus::Running,
                            TimerStatus::Completed => {
                                t.current_phase_index = 0;
                                t.total_seconds_for_phase = t.phases.first().map(|p| p.minutes * 60).unwrap_or(0);
                                t.remaining_seconds = t.total_seconds_for_phase;
                                t.warned_10 = false;
                                TimerStatus::Running
                            }
                        };
                    }
                }
                let snapshot = state.clone();
                drop(state);
                emit_state(app, &snapshot);
                update_tray(app, &snapshot);
            }
            "reset" => {
                let store = app.state::<AppStore>();
                let mut state = store.0.lock().unwrap();
                let id = selected_or_first(&state);
                if let Some(id) = id {
                    if let Some(t) = state.timers.iter_mut().find(|t| t.id == id) {
                        t.current_phase_index = 0;
                        t.total_seconds_for_phase = t.phases.first().map(|p| p.minutes * 60).unwrap_or(0);
                        t.remaining_seconds = t.total_seconds_for_phase;
                        t.status = TimerStatus::Idle;
                        t.warned_10 = false;
                    }
                }
                let snapshot = state.clone();
                drop(state);
                emit_state(app, &snapshot);
                update_tray(app, &snapshot);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let loaded = load_state(&app.handle());
            app.manage(AppStore(Mutex::new(loaded.clone())));
            #[cfg(desktop)]
            setup_tray(&app.handle())?;
            update_tray(&app.handle(), &loaded);
            start_tick_loop(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
            #[cfg(not(desktop))]
            let _ = (window, event);
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            timer_create,
            timer_update,
            timer_delete,
            timer_select,
            timer_start,
            timer_pause,
            timer_reset,
            timer_skip_phase,
            timer_set_auto_continue,
            timer_set_note,
            settings_update,
            app_set_theme,
            profile_save,
            profile_load,
            set_filter_tag
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}


#[cfg(test)]
mod tests {
    use super::*;

    fn sample_payload(name: &str) -> TimerPayload {
        TimerPayload {
            name: name.into(),
            tag: Some("Trabajo".into()),
            phases: vec![
                Phase { phase_type: PhaseType::Work, minutes: 25, label: "".into() },
                Phase { phase_type: PhaseType::Break, minutes: 5, label: "".into() },
            ],
            auto_continue: Some(true),
        }
    }

    fn state_with_timer() -> (AppStateData, String) {
        let mut state = AppStateData::default();
        let id = core_create_timer(&mut state, sample_payload("Focus")).unwrap();
        (state, id)
    }

    #[test]
    fn iso_timestamp_format() {
        let ts = now_iso();
        assert_eq!(ts.len(), 20);
        assert!(ts.ends_with('Z'));
        assert_eq!(&ts[4..5], "-");
        assert_eq!(&ts[10..11], "T");
    }

    #[test]
    fn civil_from_days_epoch() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(1), (1970, 1, 2));
    }

    #[test]
    fn phase_deserializes_without_label() {
        let json = r#"{"type":"work","minutes":25}"#;
        let p: Phase = serde_json::from_str(json).unwrap();
        assert_eq!(p.minutes, 25);
        assert_eq!(p.label, "");
        assert!(matches!(p.phase_type, PhaseType::Work));
    }

    #[test]
    fn create_timer_success() {
        let (state, id) = state_with_timer();
        assert_eq!(state.timers.len(), 1);
        assert_eq!(state.selected_timer_id.as_deref(), Some(id.as_str()));
        let t = &state.timers[0];
        assert_eq!(t.name, "Focus");
        assert_eq!(t.status, TimerStatus::Idle);
        assert_eq!(t.remaining_seconds, 25*60);
        assert_eq!(t.total_seconds_for_phase, 25*60);
        assert_eq!(t.current_phase_index, 0);
        assert_eq!(t.phases[0].label, "Trabajo");
        assert_eq!(t.phases[1].label, "Descanso");
    }

    #[test]
    fn create_timer_validation() {
        let mut state = AppStateData::default();
        let err = core_create_timer(&mut state, TimerPayload { name: " ".into(), tag: None, phases: vec![Phase{phase_type:PhaseType::Work, minutes:25, label:"".into()}], auto_continue: Some(true)}).unwrap_err();
        assert!(err.contains("name"));
        let err = core_create_timer(&mut state, TimerPayload { name: "X".into(), tag: None, phases: vec![], auto_continue: Some(true)}).unwrap_err();
        assert!(err.contains("phases"));
    }

    #[test]
    fn update_timer_resets_execution() {
        let (mut state, id) = state_with_timer();
        core_start_timer(&mut state, &id);
        core_update_timer(&mut state, &id, TimerPayload {
            name: "Updated".into(), tag: Some("Estudio".into()),
            phases: vec![Phase{phase_type:PhaseType::Work, minutes:10, label:"".into()}],
            auto_continue: Some(false),
        }).unwrap();
        let t = &state.timers[0];
        assert_eq!(t.name, "Updated");
        assert_eq!(t.tag, "Estudio");
        assert_eq!(t.status, TimerStatus::Idle);
        assert_eq!(t.current_phase_index, 0);
        assert_eq!(t.remaining_seconds, 600);
        assert_eq!(t.auto_continue, false);
    }

    #[test]
    fn delete_timer_removes_and_selects_next() {
        let mut state = AppStateData::default();
        let id1 = core_create_timer(&mut state, sample_payload("A")).unwrap();
        let id2 = core_create_timer(&mut state, sample_payload("B")).unwrap();
        assert_eq!(state.selected_timer_id.as_deref(), Some(id2.as_str()));
        core_delete_timer(&mut state, &id2);
        assert_eq!(state.timers.len(), 1);
        assert_eq!(state.selected_timer_id.as_deref(), Some(id1.as_str()));
    }

    #[test]
    fn select_timer_only_existing() {
        let (mut state, id) = state_with_timer();
        core_select_timer(&mut state, "nope");
        assert_eq!(state.selected_timer_id.as_deref(), Some(id.as_str()));
    }

    #[test]
    fn start_pause_reset_flow() {
        let (mut state, id) = state_with_timer();
        core_start_timer(&mut state, &id);
        assert_eq!(state.timers[0].status, TimerStatus::Running);
        core_pause_timer(&mut state, &id);
        assert_eq!(state.timers[0].status, TimerStatus::Paused);
        core_start_timer(&mut state, &id);
        assert_eq!(state.timers[0].status, TimerStatus::Running);
        core_reset_timer(&mut state, &id);
        let t = &state.timers[0];
        assert_eq!(t.status, TimerStatus::Idle);
        assert_eq!(t.remaining_seconds, 25*60);
        assert_eq!(t.current_phase_index, 0);
    }

    #[test]
    fn start_from_completed_resets() {
        let (mut state, id) = state_with_timer();
        state.timers[0].status = TimerStatus::Completed;
        state.timers[0].current_phase_index = 1;
        state.timers[0].remaining_seconds = 0;
        core_start_timer(&mut state, &id);
        let t = &state.timers[0];
        assert_eq!(t.status, TimerStatus::Running);
        assert_eq!(t.current_phase_index, 0);
        assert_eq!(t.remaining_seconds, 25*60);
    }

    #[test]
    fn skip_phase_advances_and_completes() {
        let (mut state, id) = state_with_timer();
        core_skip_phase(&mut state, &id);
        let t = &state.timers[0];
        assert_eq!(t.current_phase_index, 1);
        assert_eq!(t.remaining_seconds, 5*60);
        assert_eq!(t.status, TimerStatus::Idle);
        core_skip_phase(&mut state, &id);
        let t = &state.timers[0];
        assert_eq!(t.status, TimerStatus::Completed);
        assert_eq!(t.remaining_seconds, 0);
        assert_eq!(state.history.len(), 1);
        assert_eq!(state.history[0].total_minutes, 30);
    }

    #[test]
    fn auto_continue_and_note_and_settings() {
        let (mut state, id) = state_with_timer();
        core_set_auto_continue(&mut state, &id, false);
        assert!(!state.timers[0].auto_continue);
        core_set_note(&mut state, &id, "hola".into());
        assert_eq!(state.timers[0].note, "hola");
        core_set_theme(&mut state, "dark".into());
        assert_eq!(state.settings.theme, "dark");
        core_set_filter_tag(&mut state, "Trabajo".into());
        assert_eq!(state.filter_tag, "Trabajo");
        let mut s2 = state.settings.clone();
        s2.weekly_goal = 7;
        core_update_settings(&mut state, s2);
        assert_eq!(state.settings.weekly_goal, 7);
    }

    #[test]
    fn tick_counts_down_and_warns_10s() {
        let (mut state, id) = state_with_timer();
        core_start_timer(&mut state, &id);
        state.timers[0].remaining_seconds = 11;
        let ev = core_tick(&mut state);
        assert_eq!(state.timers[0].remaining_seconds, 10);
        assert!(ev.iter().any(|e| e.kind == TickEventKind::Tick));
        assert!(ev.iter().any(|e| e.kind == TickEventKind::Warning10s));
        // warning only once
        let ev2 = core_tick(&mut state);
        assert!(!ev2.iter().any(|e| e.kind == TickEventKind::Warning10s));
    }

    #[test]
    fn tick_phase_transition_auto_continue() {
        let (mut state, id) = state_with_timer();
        core_start_timer(&mut state, &id);
        state.timers[0].remaining_seconds = 1;
        let ev = core_tick(&mut state);
        let t = &state.timers[0];
        assert_eq!(t.current_phase_index, 1);
        assert_eq!(t.remaining_seconds, 5*60);
        assert_eq!(t.status, TimerStatus::Running);
        assert!(ev.iter().any(|e| e.kind == TickEventKind::PhaseStarted));
    }

    #[test]
    fn tick_phase_transition_pauses_when_no_auto_continue() {
        let (mut state, id) = state_with_timer();
        state.timers[0].auto_continue = false;
        core_start_timer(&mut state, &id);
        state.timers[0].remaining_seconds = 1;
        let _ = core_tick(&mut state);
        let t = &state.timers[0];
        assert_eq!(t.current_phase_index, 1);
        assert_eq!(t.status, TimerStatus::Paused);
    }

    #[test]
    fn tick_completes_sequence_and_records_history() {
        let (mut state, id) = state_with_timer();
        core_start_timer(&mut state, &id);
        state.timers[0].current_phase_index = 1;
        state.timers[0].remaining_seconds = 1;
        state.timers[0].total_seconds_for_phase = 300;
        let ev = core_tick(&mut state);
        let t = &state.timers[0];
        assert_eq!(t.status, TimerStatus::Completed);
        assert_eq!(state.history.len(), 1);
        assert_eq!(state.history[0].timer_id, id);
        assert_eq!(state.history[0].total_minutes, 30);
        assert!(ev.iter().any(|e| e.kind == TickEventKind::SequenceCompleted));
    }
}
