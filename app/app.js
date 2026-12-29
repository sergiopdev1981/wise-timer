    (function () {
      'use strict';

      // ---------- Utilities ----------
      function uid() {
        return 't_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      }
      function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
      function pad2(n) { return String(n).padStart(2, '0'); }
      function formatTime(totalSeconds) {
        var s = Math.max(0, Math.floor(totalSeconds));
        var m = Math.floor(s / 60);
        var sec = s % 60;
        return String(m) + ':' + pad2(sec);
      }
      function formatMinutes(mins) {
        var m = Number(mins);
        if (!isFinite(m) || m <= 0) return '0 min';
        if (Math.abs(m - Math.round(m)) < 0.01) return Math.round(m) + ' min';
        return m.toFixed(1).replace(/\.0$/, '') + ' min';
      }
      function phaseLabel(type) { return type === 'break' ? 'Descanso' : 'Trabajo'; }
      function phaseLabelLong(type, index, total) {
        return (type === 'break' ? 'Descanso' : 'Trabajo') + ' ' + (index + 1) + ' de ' + total;
      }
      function totalMinutes(phases) {
        var sum = 0;
        for (var i = 0; i < phases.length; i++) sum += Number(phases[i].minutes) || 0;
        return sum;
      }
      function sequenceToText(phases) {
        return phases.map(function (p) {
          var m = Number(p.minutes);
          var val = (Math.abs(m - Math.round(m)) < 0.01) ? String(Math.round(m)) : String(m);
          return p.type === 'break' ? ('b' + val) : val;
        }).join(', ');
      }
      function parseSequenceText(text) {
        var raw = String(text || '').trim();
        if (!raw) return { phases: null, error: 'Escribe una secuencia o usa el constructor visual.' };
        var parts = raw.split(/[\s,;]+/).filter(Boolean);
        if (parts.length === 0) return { phases: null, error: 'Escribe una secuencia o usa el constructor visual.' };
        var phases = [];
        for (var i = 0; i < parts.length; i++) {
          var token = parts[i].toLowerCase();
          var isBreak = token.charAt(0) === 'b';
          var numStr = isBreak ? token.slice(1) : token;
          numStr = numStr.replace(',', '.');
          var num = Number(numStr);
          if (!isFinite(num) || num <= 0) {
            return { phases: null, error: 'No se pudo leer "' + parts[i] + '". Usa números como 25 o descansos como b5.' };
          }
          if (num > 600) {
            return { phases: null, error: 'La duración máxima por fase es 600 minutos.' };
          }
          phases.push({ type: isBreak ? 'break' : 'work', minutes: Math.round(num * 100) / 100 });
        }
        return { phases: phases, error: '' };
      }
      function clonePhases(phases) {
        return phases.map(function (p) { return { type: p.type, minutes: Number(p.minutes) }; });
      }
      function escapeText(str) {
        return String(str);
      }

      // ---------- Storage (fallback safe) ----------
      var memoryStore = {};
      function storageGet(key) {
        try {
          var v = localStorage.getItem(key);
          return v;
        } catch (e) {
          return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
        }
      }
      function storageSet(key, value) {
        try {
          localStorage.setItem(key, value);
          return true;
        } catch (e) {
          memoryStore[key] = value;
          return false;
        }
      }

      // ---------- State ----------
      var STORAGE_KEY = 'wise-timer-pro-state-v1';
      var defaultTimers = [
        {
          id: uid(),
          name: 'Mañana de enfoque',
          phases: [
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 5 },
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 5 },
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 15 }
          ],
          autoContinue: true,
          currentPhaseIndex: 0,
          remainingSeconds: 25 * 60,
          status: 'idle',
          totalSecondsForPhase: 25 * 60,
          warned10: false,
          note: '',
          tag: 'Trabajo'
        },
        {
          id: uid(),
          name: 'Escritura profunda',
          phases: [
            { type: 'work', minutes: 50 },
            { type: 'break', minutes: 10 }
          ],
          autoContinue: false,
          currentPhaseIndex: 0,
          remainingSeconds: 50 * 60,
          status: 'idle',
          totalSecondsForPhase: 50 * 60,
          warned10: false,
          note: '',
          tag: 'Personal'
        },
        {
          id: uid(),
          name: 'Repaso rápido',
          phases: [
            { type: 'work', minutes: 15 },
            { type: 'break', minutes: 3 },
            { type: 'work', minutes: 15 }
          ],
          autoContinue: true,
          currentPhaseIndex: 0,
          remainingSeconds: 15 * 60,
          status: 'idle',
          totalSecondsForPhase: 15 * 60,
          warned10: false,
          note: '',
          tag: 'Estudio'
        }
      ];

      function makeSampleHistory() {
        var now = new Date();
        function daysAgo(n, hour, min) {
          var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, min, 0, 0);
          d.setDate(d.getDate() - n);
          return d.toISOString();
        }
        return [
          { id: uid(), timerId: null, name: 'Mañana de enfoque', completedAt: daysAgo(0, 9, 40), totalMinutes: 100, note: 'Planificación del día y correo.' },
          { id: uid(), timerId: null, name: 'Repaso rápido', completedAt: daysAgo(1, 18, 10), totalMinutes: 33, note: '' },
          { id: uid(), timerId: null, name: 'Mañana de enfoque', completedAt: daysAgo(2, 10, 5), totalMinutes: 100, note: 'Diseño de la pantalla principal.' },
          { id: uid(), timerId: null, name: 'Escritura profunda', completedAt: daysAgo(2, 16, 30), totalMinutes: 60, note: '' },
          { id: uid(), timerId: null, name: 'Mañana de enfoque', completedAt: daysAgo(4, 9, 55), totalMinutes: 100, note: '' },
          { id: uid(), timerId: null, name: 'Repaso rápido', completedAt: daysAgo(5, 14, 20), totalMinutes: 33, note: 'Lectura de notas.' }
        ];
      }

      var state = {
        timers: defaultTimers,
        selectedTimerId: defaultTimers[0].id,
        theme: 'light',
        trayMinimized: false,
        history: makeSampleHistory(),
        weeklyGoal: 5,
        filterTag: 'all',
        settings: {
          notifyStart: true,
          notifyWarn10: true,
          notifyEnd: true,
          sound: false
        }
      };

      var editorState = {
        open: false,
        editingId: null,
        draftName: '',
        draftPhases: []
      };

      var tickHandle = null;

      // ---------- Tauri bridge ----------
      var TAURI = (window.__TAURI__ && window.__TAURI__.core) ? window.__TAURI__.core : null;
      var TAURI_EVENT = (window.__TAURI__ && window.__TAURI__.event) ? window.__TAURI__.event : null;
      function isTauri() { return !!TAURI; }
      async function tauriInvoke(cmd, args) {
        if (!TAURI) return null;
        return await TAURI.invoke(cmd, args || {});
      }
      function applyBackendState(s) {
        if (!s) return;
        state.timers = s.timers || [];
        state.selectedTimerId = s.selectedTimerId || (state.timers[0] ? state.timers[0].id : null);
        state.filterTag = s.filterTag || 'all';
        state.history = s.history || [];
        if (s.settings) {
          state.theme = s.settings.theme || state.theme;
          state.weeklyGoal = typeof s.settings.weeklyGoal === 'number' ? s.settings.weeklyGoal : state.weeklyGoal;
          if (s.settings.notifications) {
            state.settings.notifyStart = !!s.settings.notifications.start;
            state.settings.notifyWarn10 = !!s.settings.notifications.warn10;
            state.settings.notifyEnd = !!s.settings.notifications.end;
            state.settings.sound = !!s.settings.notifications.sound;
          }
        }
        ensureSelection();
        renderAll();
      }
      function backendSettings() {
        return {
          theme: state.theme,
          weeklyGoal: state.weeklyGoal,
          notifications: {
            start: !!state.settings.notifyStart,
            warn10: !!state.settings.notifyWarn10,
            end: !!state.settings.notifyEnd,
            sound: !!state.settings.sound
          }
        };
      }

      // ---------- Elements ----------
      var timerListEl = document.getElementById('timerList');
      var listEmptyEl = document.getElementById('listEmpty');
      var detailTitleEl = document.getElementById('detailTitle');
      var detailSubEl = document.getElementById('detailSub');
      var detailKickerEl = document.getElementById('detailKicker');
      var detailKickerTextEl = document.getElementById('detailKickerText');
      var phaseLabelEl = document.getElementById('phaseLabel');
      var timeDisplayEl = document.getElementById('timeDisplay');
      var timeContextEl = document.getElementById('timeContext');
      var progressFillEl = document.getElementById('progressFill');
      var progressPercentEl = document.getElementById('progressPercent');
      var progressTrackEl = document.getElementById('progressTrack');
      var progressLabelEl = document.getElementById('progressLabel');
      var startPauseBtn = document.getElementById('startPauseBtn');
      var startPauseTextEl = document.getElementById('startPauseText');
      var startPauseIconEl = document.getElementById('startPauseIcon');
      var resetBtn = document.getElementById('resetBtn');
      var skipPhaseBtn = document.getElementById('skipPhaseBtn');
      var editTimerBtn = document.getElementById('editTimerBtn');
      var deleteTimerBtn = document.getElementById('deleteTimerBtn');
      var newTimerBtn = document.getElementById('newTimerBtn');
      var timelineEl = document.getElementById('timeline');
      var timelineHintEl = document.getElementById('timelineHint');
      var statPhaseEl = document.getElementById('statPhase');
      var statTotalEl = document.getElementById('statTotal');
      var statDoneEl = document.getElementById('statDone');
      var statNextEl = document.getElementById('statNext');
      var autoContinueToggle = document.getElementById('autoContinueToggle');
      var themeToggle = document.getElementById('themeToggle');
      var themeIcon = document.getElementById('themeIcon');
      var toastArea = document.getElementById('toastArea');
      var statusBarDot = document.getElementById('statusBarDot');
      var statusBarState = document.getElementById('statusBarState');
      var statusBarText = document.getElementById('statusBarText');
      var statusBarMeta = document.getElementById('statusBarMeta');
      var statusBarTime = document.getElementById('statusBarTime');
      var trayDot = document.getElementById('trayDot');
      var trayPillText = document.getElementById('trayPillText');
      var saveProfileBtn = document.getElementById('saveProfileBtn');
      var loadProfileBtn = document.getElementById('loadProfileBtn');
      var weekChartEl = document.getElementById('weekChart');
      var recentListEl = document.getElementById('recentList');
      var recentEmptyEl = document.getElementById('recentEmpty');
      var statsTotalEl = document.getElementById('statsTotal');
      var statsHintEl = document.getElementById('statsHint');
      var weeklyGoalInput = document.getElementById('weeklyGoalInput');
      var goalFillEl = document.getElementById('goalFill');
      var goalCountEl = document.getElementById('goalCount');
      var goalSubEl = document.getElementById('goalSub');
      var goalTrackEl = document.getElementById('goalTrack');
      var notifyStartToggle = document.getElementById('notifyStartToggle');
      var notifyWarnToggle = document.getElementById('notifyWarnToggle');
      var notifyEndToggle = document.getElementById('notifyEndToggle');
      var soundToggle = document.getElementById('soundToggle');
      var sessionNoteInput = document.getElementById('sessionNoteInput');
      var tagFilterEl = document.getElementById('tagFilter');
      var monthTitleEl = document.getElementById('monthTitle');
      var monthSubEl = document.getElementById('monthSub');
      var monthSessionsEl = document.getElementById('monthSessions');
      var monthMinutesEl = document.getElementById('monthMinutes');
      var monthBestDayEl = document.getElementById('monthBestDay');

      // Editor elements
      var editorDialog = document.getElementById('editorDialog');
      var editorTitle = document.getElementById('editorTitle');
      var editorSub = document.getElementById('editorSub');
      var closeEditorBtn = document.getElementById('closeEditorBtn');
      var cancelEditorBtn = document.getElementById('cancelEditorBtn');
      var saveTimerBtn = document.getElementById('saveTimerBtn');
      var timerNameInput = document.getElementById('timerNameInput');
      var nameError = document.getElementById('nameError');
      var timerTagInput = document.getElementById('timerTagInput');
      var phaseListEl = document.getElementById('phaseList');
      var phasesError = document.getElementById('phasesError');
      var builderSummary = document.getElementById('builderSummary');
      var quickInput = document.getElementById('quickInput');
      var quickError = document.getElementById('quickError');
      var applyQuickBtn = document.getElementById('applyQuickBtn');
      var addWorkBtn = document.getElementById('addWorkBtn');
      var addBreakBtn = document.getElementById('addBreakBtn');
      // ---------- Core helpers ----------
      function getSelectedTimer() {
        for (var i = 0; i < state.timers.length; i++) {
          if (state.timers[i].id === state.selectedTimerId) return state.timers[i];
        }
        return state.timers[0] || null;
      }
      function findTimer(id) {
        for (var i = 0; i < state.timers.length; i++) {
          if (state.timers[i].id === id) return state.timers[i];
        }
        return null;
      }
      function ensureSelection() {
        if (state.timers.length === 0) {
          state.selectedTimerId = null;
          return;
        }
        if (!findTimer(state.selectedTimerId)) {
          state.selectedTimerId = state.timers[0].id;
        }
      }
      function phaseTotalSeconds(timer, phaseIndex) {
        var p = timer.phases[phaseIndex];
        if (!p) return 0;
        return Math.max(1, Math.round(Number(p.minutes) * 60));
      }
      function syncTimerPhaseBounds(timer) {
        if (!timer || timer.phases.length === 0) return;
        if (timer.currentPhaseIndex < 0) timer.currentPhaseIndex = 0;
        if (timer.currentPhaseIndex >= timer.phases.length) timer.currentPhaseIndex = timer.phases.length - 1;
        var total = phaseTotalSeconds(timer, timer.currentPhaseIndex);
        timer.totalSecondsForPhase = total;
        if (typeof timer.remainingSeconds !== 'number' || !isFinite(timer.remainingSeconds)) {
          timer.remainingSeconds = total;
        }
        if (timer.remainingSeconds > total) timer.remainingSeconds = total;
        if (timer.remainingSeconds < 0) timer.remainingSeconds = 0;
      }
      function timerCompleted(timer) {
        return timer.status === 'completed';
      }
      function overallProgressPercent(timer) {
        var total = 0;
        for (var i = 0; i < timer.phases.length; i++) total += phaseTotalSeconds(timer, i);
        if (total <= 0) return 0;
        var done = 0;
        for (var j = 0; j < timer.phases.length; j++) {
          if (j < timer.currentPhaseIndex) {
            done += phaseTotalSeconds(timer, j);
          } else if (j === timer.currentPhaseIndex) {
            if (timer.status === 'completed') {
              done += phaseTotalSeconds(timer, j);
            } else {
              done += Math.max(0, phaseTotalSeconds(timer, j) - timer.remainingSeconds);
            }
          }
        }
        if (timer.status === 'completed') done = total;
        return clamp(Math.round((done / total) * 100), 0, 100);
      }
      function phaseProgressPercent(timer) {
        var total = timer.totalSecondsForPhase || phaseTotalSeconds(timer, timer.currentPhaseIndex);
        if (total <= 0) return 0;
        if (timer.status === 'completed') return 100;
        var done = total - timer.remainingSeconds;
        return clamp(Math.round((done / total) * 100), 0, 100);
      }
      function currentPhase(timer) {
        return timer.phases[timer.currentPhaseIndex] || timer.phases[0] || { type: 'work', minutes: 25 };
      }

      // ---------- Notifications ----------
      function playSoftTone(kind) {
        if (!state.settings.sound) return;
        try {
          var AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          if (!playSoftTone.ctx) playSoftTone.ctx = new AudioCtx();
          var ctx = playSoftTone.ctx;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(function () {});
          }
          var now = ctx.currentTime;
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = 'sine';
          var freq = 660;
          if (kind === 'warn') freq = 740;
          if (kind === 'end') freq = 520;
          if (kind === 'break') freq = 600;
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.3);
        } catch (e) {
          // no sound available
        }
      }

      function showToast(title, message, kind) {
        var el = document.createElement('div');
        el.className = 'toast' + (kind ? ' is-' + kind : '');
        var t = document.createElement('p');
        t.className = 'toast-title';
        t.textContent = title;
        var m = document.createElement('p');
        m.className = 'toast-msg';
        m.textContent = message;
        el.appendChild(t);
        el.appendChild(m);
        toastArea.appendChild(el);
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 4200);
      }

      function notify(settingKey, title, message, kind, soundKind) {
        var enabled = true;
        if (settingKey === 'start') enabled = !!state.settings.notifyStart;
        if (settingKey === 'warn10') enabled = !!state.settings.notifyWarn10;
        if (settingKey === 'end') enabled = !!state.settings.notifyEnd;
        if (settingKey === 'always') enabled = true;
        if (enabled) showToast(title, message, kind);
        if (enabled) playSoftTone(soundKind || kind || 'focus');
      }

      // ---------- Rendering ----------
      function getAllTags() {
        var tags = [];
        for (var i = 0; i < state.timers.length; i++) {
          var tag = (state.timers[i].tag || '').trim();
          if (tag && tags.indexOf(tag) === -1) tags.push(tag);
        }
        return tags;
      }

      function renderTagFilter() {
        var tags = getAllTags();
        var current = state.filterTag || 'all';
        if (current !== 'all' && tags.indexOf(current) === -1) {
          state.filterTag = 'all';
          current = 'all';
        }
        tagFilterEl.innerHTML = '';
        var optAll = document.createElement('option');
        optAll.value = 'all';
        optAll.textContent = 'Todas';
        tagFilterEl.appendChild(optAll);
        for (var i = 0; i < tags.length; i++) {
          var opt = document.createElement('option');
          opt.value = tags[i];
          opt.textContent = tags[i];
          tagFilterEl.appendChild(opt);
        }
        tagFilterEl.value = current;
      }

      function renderTimerList() {
        renderTagFilter();
        timerListEl.innerHTML = '';
        var visible = [];
        for (var i = 0; i < state.timers.length; i++) {
          var t = state.timers[i];
          if (state.filterTag && state.filterTag !== 'all' && (t.tag || '') !== state.filterTag) continue;
          visible.push(t);
        }
        if (state.timers.length === 0) {
          listEmptyEl.hidden = false;
          listEmptyEl.querySelector('p').textContent = 'No hay temporizadores todavía';
          return;
        }
        if (visible.length === 0) {
          listEmptyEl.hidden = false;
          listEmptyEl.innerHTML = '<p style="margin:0 0 6px; font-weight:600; color:var(--text);">No hay temporizadores en esta categoría</p><p style="margin:0;">Prueba con otra categoría o crea uno nuevo.</p>';
          return;
        }
        listEmptyEl.hidden = true;
        // restore default empty content
        listEmptyEl.innerHTML = '<p style="margin:0 0 6px; font-weight:600; color:var(--text);">No hay temporizadores todavía</p><p style="margin:0;">Crea uno nuevo para empezar una secuencia de enfoque y descanso.</p>';
        for (var j = 0; j < visible.length; j++) {
          var timer = visible[j];
          var btn = document.createElement('button');
          btn.type = 'button';
          var isSelected = timer.id === state.selectedTimerId;
          var phase = currentPhase(timer);
          var isBreakCurrent = phase.type === 'break' && timer.status !== 'completed';
          btn.className = 'timer-card' + (isSelected ? ' is-selected' : '') + (isSelected && isBreakCurrent ? ' is-break' : '');
          btn.dataset.timerId = timer.id;
          btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
          btn.setAttribute('aria-label', 'Seleccionar temporizador ' + timer.name);

          var top = document.createElement('div');
          top.className = 'card-top';

          var left = document.createElement('div');
          left.style.minWidth = '0';
          var name = document.createElement('p');
          name.className = 'card-name';
          name.textContent = timer.name;
          var meta = document.createElement('p');
          meta.className = 'card-meta';
          if (timer.status === 'completed') {
            meta.textContent = 'Secuencia completada · ' + timer.phases.length + ' fases';
          } else {
            meta.textContent = phaseLabelLong(phase.type, timer.currentPhaseIndex, timer.phases.length);
          }
          left.appendChild(name);
          left.appendChild(meta);
          if (timer.tag) {
            var tag = document.createElement('span');
            tag.className = 'tag-pill';
            tag.textContent = timer.tag;
            left.appendChild(tag);
          }

          var badge = document.createElement('span');
          var badgeClass = 'status-badge';
          var badgeText = 'En espera';
          if (timer.status === 'running' && phase.type === 'break') { badgeClass += ' is-break'; badgeText = 'Descanso'; }
          else if (timer.status === 'running') { badgeClass += ' is-focus'; badgeText = 'En foco'; }
          else if (timer.status === 'paused' && phase.type === 'break') { badgeClass += ' is-break'; badgeText = 'Pausado'; }
          else if (timer.status === 'paused') { badgeClass += ' is-focus'; badgeText = 'Pausado'; }
          else if (timer.status === 'completed') { badgeClass += ' is-done'; badgeText = 'Completado'; }
          badge.className = badgeClass;
          var dot = document.createElement('span');
          dot.className = 'status-dot';
          dot.setAttribute('aria-hidden', 'true');
          var badgeLabel = document.createElement('span');
          badgeLabel.textContent = badgeText;
          badge.appendChild(dot);
          badge.appendChild(badgeLabel);

          top.appendChild(left);
          top.appendChild(badge);

          var bottom = document.createElement('div');
          bottom.className = 'card-bottom';
          var time = document.createElement('p');
          time.className = 'card-time';
          time.textContent = (timer.status === 'completed') ? '00:00' : formatTime(timer.remainingSeconds);

          var progWrap = document.createElement('div');
          progWrap.className = 'card-progress';
          var track = document.createElement('div');
          track.className = 'mini-track';
          var fill = document.createElement('div');
          var fillClass = 'mini-fill';
          if (timer.status === 'completed') fillClass += ' is-done';
          else if (phase.type === 'break') fillClass += ' is-break';
          fill.className = fillClass;
          var pct = overallProgressPercent(timer);
          fill.style.width = pct + '%';
          track.appendChild(fill);
          var pctLabel = document.createElement('p');
          pctLabel.className = 'card-progress-label';
          pctLabel.textContent = pct + '% del total';
          progWrap.appendChild(track);
          progWrap.appendChild(pctLabel);

          bottom.appendChild(time);
          bottom.appendChild(progWrap);

          btn.appendChild(top);
          btn.appendChild(bottom);
          timerListEl.appendChild(btn);
        }
      }

      function renderDetail() {
        var timer = getSelectedTimer();
        var hasTimer = !!timer;
        editTimerBtn.disabled = !hasTimer;
        deleteTimerBtn.disabled = !hasTimer;
        startPauseBtn.disabled = !hasTimer;
        resetBtn.disabled = !hasTimer;
        skipPhaseBtn.disabled = !hasTimer;
        autoContinueToggle.disabled = !hasTimer;

        if (!timer) {
          detailKickerTextEl.textContent = 'Sin temporizador';
          detailKickerEl.className = 'detail-kicker';
          detailTitleEl.textContent = 'Crea tu primer temporizador';
          detailSubEl.textContent = 'Define una secuencia de trabajo y descanso para comenzar.';
          phaseLabelEl.textContent = 'Listo';
          phaseLabelEl.className = 'phase-label';
          timeDisplayEl.textContent = '00:00';
          timeContextEl.textContent = 'Cuando crees un temporizador, aquí verás la fase actual y el progreso.';
          progressFillEl.style.width = '0%';
          progressFillEl.className = 'progress-fill';
          progressPercentEl.textContent = '0%';
          progressTrackEl.setAttribute('aria-valuenow', '0');
          statPhaseEl.textContent = '—';
          statTotalEl.textContent = '—';
          statDoneEl.textContent = '0%';
          statNextEl.textContent = '—';
          timelineHintEl.textContent = 'Sin fases';
          timelineEl.innerHTML = '';
          startPauseTextEl.textContent = 'Iniciar';
          setStartIcon('play');
          sessionNoteInput.value = '';
          sessionNoteInput.disabled = true;
          return;
        }
        sessionNoteInput.disabled = false;

        var phase = currentPhase(timer);
        var isBreak = phase.type === 'break';
        var isDone = timer.status === 'completed';
        var isRunning = timer.status === 'running';
        var total = timer.phases.length;

        detailTitleEl.textContent = timer.name;
        if (isDone) {
          detailSubEl.textContent = 'Secuencia completada · ' + total + ' fases';
          detailKickerTextEl.textContent = 'Secuencia completada';
          detailKickerEl.className = 'detail-kicker';
        } else {
          detailSubEl.textContent = phaseLabelLong(phase.type, timer.currentPhaseIndex, total);
          detailKickerTextEl.textContent = isRunning ? (isBreak ? 'Descanso en curso' : 'Enfoque en curso') : (isBreak ? 'Descanso listo' : 'Enfoque listo');
          detailKickerEl.className = 'detail-kicker ' + (isBreak ? 'is-break' : 'is-focus');
        }

        phaseLabelEl.textContent = isDone ? 'Completado' : phaseLabel(phase.type);
        phaseLabelEl.className = 'phase-label ' + (isDone ? '' : (isBreak ? 'is-break' : 'is-focus'));
        timeDisplayEl.textContent = isDone ? '00:00' : formatTime(timer.remainingSeconds);

        if (isDone) {
          timeContextEl.textContent = 'Has terminado todas las fases. Puedes reiniciar la secuencia cuando quieras.';
        } else if (isRunning) {
          timeContextEl.textContent = isBreak ? 'Tómate un respiro. La siguiente fase se mostrará aquí al terminar.' : 'Concéntrate en una sola cosa. El descanso llegará al final de esta fase.';
        } else if (timer.status === 'paused') {
          timeContextEl.textContent = 'Temporizador en pausa. Puedes continuar cuando estés listo.';
        } else {
          timeContextEl.textContent = isBreak ? 'Descanso listo. Inicia cuando quieras comenzar esta fase.' : 'Listo para comenzar. Tu próxima pausa aparecerá aquí.';
        }

        var pct = phaseProgressPercent(timer);
        progressFillEl.style.width = pct + '%';
        progressFillEl.className = 'progress-fill' + (isBreak && !isDone ? ' is-break' : '');
        progressPercentEl.textContent = pct + '%';
        progressTrackEl.setAttribute('aria-valuenow', String(pct));
        progressLabelEl.textContent = isDone ? 'Progreso total' : 'Progreso de la fase';

        statPhaseEl.textContent = isDone ? 'Completado' : (phaseLabel(phase.type) + ' ' + (timer.currentPhaseIndex + 1) + ' de ' + total);
        statTotalEl.textContent = totalMinutes(timer.phases) + ' min';
        statDoneEl.textContent = overallProgressPercent(timer) + '%';
        var next = timer.phases[timer.currentPhaseIndex + 1];
        statNextEl.textContent = isDone ? '—' : (next ? (phaseLabel(next.type) + ' · ' + formatMinutes(next.minutes)) : 'Fin de secuencia');

        autoContinueToggle.checked = !!timer.autoContinue;
        notifyStartToggle.checked = !!state.settings.notifyStart;
        notifyWarnToggle.checked = !!state.settings.notifyWarn10;
        notifyEndToggle.checked = !!state.settings.notifyEnd;
        soundToggle.checked = !!state.settings.sound;
        if (sessionNoteInput.value !== (timer.note || '')) {
          sessionNoteInput.value = timer.note || '';
        }

        if (isRunning) {
          startPauseTextEl.textContent = 'Pausar';
          setStartIcon('pause');
        } else if (isDone) {
          startPauseTextEl.textContent = 'Reiniciar y empezar';
          setStartIcon('play');
        } else if (timer.status === 'paused' || timer.remainingSeconds < timer.totalSecondsForPhase) {
          startPauseTextEl.textContent = 'Continuar';
          setStartIcon('play');
        } else {
          startPauseTextEl.textContent = 'Iniciar';
          setStartIcon('play');
        }

        skipPhaseBtn.disabled = isDone;

        // Timeline
        timelineEl.innerHTML = '';
        for (var i = 0; i < timer.phases.length; i++) {
          var p = timer.phases[i];
          var chip = document.createElement('div');
          var chipClass = 'phase-chip ' + (p.type === 'break' ? 'is-break' : 'is-work');
          var stateLabel = '';
          if (isDone || i < timer.currentPhaseIndex) {
            chipClass += ' is-done';
            stateLabel = 'Listo';
          } else if (i === timer.currentPhaseIndex) {
            chipClass += ' is-current';
            stateLabel = isDone ? 'Listo' : (isRunning ? 'En curso' : (timer.status === 'paused' ? 'Pausada' : 'Actual'));
          } else {
            stateLabel = 'Pendiente';
          }
          chip.className = chipClass;

          var t1 = document.createElement('span');
          t1.className = 'phase-chip-type';
          t1.textContent = phaseLabel(p.type) + ' ' + (i + 1);
          var t2 = document.createElement('span');
          t2.className = 'phase-chip-dur';
          t2.textContent = formatMinutes(p.minutes);
          var t3 = document.createElement('span');
          t3.className = 'phase-chip-state';
          t3.textContent = stateLabel;
          chip.appendChild(t1);
          chip.appendChild(t2);
          chip.appendChild(t3);
          timelineEl.appendChild(chip);
        }
        timelineHintEl.textContent = total + (total === 1 ? ' fase' : ' fases') + ' · ' + totalMinutes(timer.phases) + ' min en total';
      }

      function setStartIcon(kind) {
        // Replace icon content safely
        while (startPauseIconEl.firstChild) startPauseIconEl.removeChild(startPauseIconEl.firstChild);
        var ns = 'http://www.w3.org/2000/svg';
        if (kind === 'pause') {
          startPauseIconEl.setAttribute('fill', 'currentColor');
          startPauseIconEl.setAttribute('stroke', 'none');
          var r1 = document.createElementNS(ns, 'rect');
          r1.setAttribute('x', '7'); r1.setAttribute('y', '5'); r1.setAttribute('width', '3'); r1.setAttribute('height', '14'); r1.setAttribute('rx', '1');
          var r2 = document.createElementNS(ns, 'rect');
          r2.setAttribute('x', '14'); r2.setAttribute('y', '5'); r2.setAttribute('width', '3'); r2.setAttribute('height', '14'); r2.setAttribute('rx', '1');
          startPauseIconEl.appendChild(r1);
          startPauseIconEl.appendChild(r2);
        } else {
          startPauseIconEl.setAttribute('fill', 'currentColor');
          startPauseIconEl.setAttribute('stroke', 'none');
          var p = document.createElementNS(ns, 'path');
          p.setAttribute('d', 'M8 5l11 7-11 7z');
          startPauseIconEl.appendChild(p);
        }
      }

      function renderTray() {
        var timer = getSelectedTimer();
        var active = null;
        for (var i = 0; i < state.timers.length; i++) {
          if (state.timers[i].status === 'running') { active = state.timers[i]; break; }
        }
        var paused = null;
        if (!active) {
          for (var j = 0; j < state.timers.length; j++) {
            if (state.timers[j].status === 'paused') { paused = state.timers[j]; break; }
          }
        }
        var shown = active || paused || timer;
        var status = 'En espera';
        var dotClass = 'status-bar-dot';
        var phaseText = 'Sin fase activa';
        var timeText = '--:--';
        var metaText = '';

        if (!shown) {
          status = 'En espera';
          dotClass = 'status-bar-dot';
          statusBarText.innerHTML = '<strong>Sin temporizador</strong> · Sin fase activa';
          statusBarMeta.textContent = 'Auto-continuar: —';
          statusBarTime.textContent = '--:--';
          statusBarState.textContent = status;
          statusBarDot.className = dotClass;
          trayDot.className = 'tray-dot';
          trayPillText.textContent = 'En segundo plano: inactivo';
          return;
        }

        var phase = currentPhase(shown);
        var isBreak = phase.type === 'break';
        if (shown.status === 'running') {
          status = isBreak ? 'Descanso' : 'En foco';
          dotClass = 'status-bar-dot ' + (isBreak ? 'is-break' : 'is-focus');
          timeText = formatTime(shown.remainingSeconds);
          phaseText = phaseLabelLong(phase.type, shown.currentPhaseIndex, shown.phases.length);
        } else if (shown.status === 'paused') {
          status = 'En pausa';
          dotClass = 'status-bar-dot is-paused';
          timeText = formatTime(shown.remainingSeconds);
          phaseText = phaseLabelLong(phase.type, shown.currentPhaseIndex, shown.phases.length);
        } else if (shown.status === 'completed') {
          status = 'Completado';
          dotClass = 'status-bar-dot is-done';
          timeText = '00:00';
          phaseText = 'Secuencia completada';
        } else {
          status = 'En espera';
          dotClass = 'status-bar-dot';
          timeText = formatTime(shown.remainingSeconds);
          phaseText = phaseLabelLong(phase.type, shown.currentPhaseIndex, shown.phases.length);
        }

        var next = shown.phases[shown.currentPhaseIndex + 1];
        if (shown.status === 'completed') {
          metaText = 'Auto-continuar: ' + (shown.autoContinue ? 'activado' : 'desactivado');
        } else if (next) {
          metaText = 'Siguiente: ' + phaseLabel(next.type) + ' · Auto: ' + (shown.autoContinue ? 'sí' : 'no');
        } else {
          metaText = 'Última fase · Auto: ' + (shown.autoContinue ? 'sí' : 'no');
        }

        statusBarState.textContent = status;
        statusBarDot.className = dotClass;
        statusBarText.textContent = '';
        var strong = document.createElement('strong');
        strong.textContent = shown.name;
        statusBarText.appendChild(strong);
        statusBarText.appendChild(document.createTextNode(' · ' + phaseText));
        statusBarMeta.textContent = metaText;
        statusBarTime.textContent = timeText;

        // Top pill keeps compact background status
        trayDot.className = 'tray-dot';
        if (active) {
          trayDot.className = 'tray-dot ' + (currentPhase(active).type === 'break' ? 'is-break' : 'is-running');
          trayPillText.textContent = (currentPhase(active).type === 'break' ? 'Descanso' : 'Enfoque') + ' · ' + formatTime(active.remainingSeconds);
        } else if (paused) {
          trayPillText.textContent = 'Pausado · ' + formatTime(paused.remainingSeconds);
        } else if (shown.status === 'completed') {
          trayPillText.textContent = 'Completado';
        } else {
          trayPillText.textContent = 'En espera';
        }
      }

      function getLast7Days() {
        var days = [];
        var now = new Date();
        for (var i = 6; i >= 0; i--) {
          var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
          d.setDate(d.getDate() - i);
          days.push(d);
        }
        return days;
      }
      function sameDay(a, b) {
        return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
      }
      function dayShortName(date) {
        var names = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
        return names[date.getDay()];
      }
      function formatRecentDate(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        var now = new Date();
        var same = sameDay(d, now);
        var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        var isYesterday = sameDay(d, yesterday);
        var time = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
        if (same) return 'Hoy · ' + time;
        if (isYesterday) return 'Ayer · ' + time;
        return dayShortName(d) + ' ' + d.getDate() + ' · ' + time;
      }

      function renderStats() {
        var days = getLast7Days();
        var today = new Date();
        var counts = [];
        for (var i = 0; i < days.length; i++) {
          var count = 0;
          for (var j = 0; j < state.history.length; j++) {
            var dt = new Date(state.history[j].completedAt);
            if (!isNaN(dt.getTime()) && sameDay(dt, days[i])) count++;
          }
          counts.push(count);
        }
        var max = 0;
        for (var k = 0; k < counts.length; k++) if (counts[k] > max) max = counts[k];
        var total = 0;
        for (var m = 0; m < counts.length; m++) total += counts[m];

        statsTotalEl.textContent = total + (total === 1 ? ' completada' : ' completadas');
        statsHintEl.textContent = 'Sesiones completadas en los últimos 7 días.';

        // Monthly summary
        var monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
        var monthSessions = 0;
        var monthMinutes = 0;
        var dayCounts = {};
        for (var mh = 0; mh < state.history.length; mh++) {
          var hdt = new Date(state.history[mh].completedAt);
          if (isNaN(hdt.getTime())) continue;
          if (hdt.getFullYear() === today.getFullYear() && hdt.getMonth() === today.getMonth()) {
            monthSessions++;
            monthMinutes += Number(state.history[mh].totalMinutes) || 0;
            var key = hdt.getDate();
            dayCounts[key] = (dayCounts[key] || 0) + 1;
          }
        }
        var bestDay = null;
        var bestCount = 0;
        for (var dk in dayCounts) {
          if (Object.prototype.hasOwnProperty.call(dayCounts, dk) && dayCounts[dk] > bestCount) {
            bestCount = dayCounts[dk];
            bestDay = Number(dk);
          }
        }
        monthTitleEl.textContent = 'Este mes · ' + monthNames[today.getMonth()];
        monthSubEl.textContent = 'Sesiones completadas en ' + monthNames[today.getMonth()] + ' de ' + today.getFullYear() + '.';
        monthSessionsEl.textContent = String(monthSessions);
        monthMinutesEl.textContent = String(monthMinutes);
        monthBestDayEl.textContent = bestDay ? (bestDay + ' de ' + monthNames[today.getMonth()].slice(0,3)) : '—';

        // Goal
        var goal = Math.max(1, Math.min(50, Number(state.weeklyGoal) || 5));
        var goalPct = Math.min(100, Math.round((total / goal) * 100));
        goalFillEl.style.width = goalPct + '%';
        goalTrackEl.setAttribute('aria-valuenow', String(goalPct));
        goalTrackEl.setAttribute('aria-valuemax', '100');
        goalCountEl.textContent = total + '/' + goal;
        if (weeklyGoalInput.value !== String(goal)) weeklyGoalInput.value = String(goal);
        if (total >= goal) {
          goalSubEl.textContent = 'Meta cumplida. Has completado ' + total + ' de ' + goal + ' sesiones esta semana.';
        } else {
          var remaining = goal - total;
          goalSubEl.textContent = 'Te faltan ' + remaining + (remaining === 1 ? ' sesión' : ' sesiones') + ' para llegar a tu meta semanal.';
        }

        weekChartEl.innerHTML = '';
        for (var d = 0; d < days.length; d++) {
          var col = document.createElement('div');
          col.className = 'chart-col';

          var countEl = document.createElement('span');
          countEl.className = 'chart-count';
          countEl.textContent = counts[d] > 0 ? String(counts[d]) : '';

          var track = document.createElement('div');
          track.className = 'chart-bar-track';
          var bar = document.createElement('div');
          var isToday = sameDay(days[d], today);
          var isZero = counts[d] === 0;
          bar.className = 'chart-bar' + (isToday ? ' is-today' : '') + (isZero ? ' is-zero' : '');
          var pct = max > 0 ? (counts[d] / max) * 100 : 0;
          if (counts[d] > 0 && pct < 12) pct = 12;
          bar.style.height = pct + '%';
          bar.setAttribute('aria-hidden', 'true');
          track.appendChild(bar);

          var dayEl = document.createElement('span');
          dayEl.className = 'chart-day' + (isToday ? ' is-today' : '');
          dayEl.textContent = dayShortName(days[d]);

          col.appendChild(countEl);
          col.appendChild(track);
          col.appendChild(dayEl);
          weekChartEl.appendChild(col);
        }
        weekChartEl.setAttribute('aria-label', 'Sesiones completadas por día en los últimos 7 días. Total: ' + total + '.');

        // Recent list
        recentListEl.innerHTML = '';
        var recent = state.history.slice(0, 4);
        if (recent.length === 0) {
          recentEmptyEl.hidden = false;
        } else {
          recentEmptyEl.hidden = true;
          for (var r = 0; r < recent.length; r++) {
            var item = recent[r];
            var row = document.createElement('div');
            row.className = 'recent-item';

            var left = document.createElement('div');
            left.style.minWidth = '0';
            var name = document.createElement('p');
            name.className = 'recent-name';
            name.textContent = item.name || 'Temporizador';
            var meta = document.createElement('p');
            meta.className = 'recent-meta';
            var metaText = formatRecentDate(item.completedAt);
            if (item.note && String(item.note).trim()) {
              metaText += ' · ' + String(item.note).trim();
            }
            meta.textContent = metaText;
            left.appendChild(name);
            left.appendChild(meta);

            var badge = document.createElement('span');
            badge.className = 'recent-badge';
            badge.textContent = (item.totalMinutes || 0) + ' min';

            row.appendChild(left);
            row.appendChild(badge);
            recentListEl.appendChild(row);
          }
        }
      }

      function renderAll() {
        ensureSelection();
        renderTimerList();
        renderDetail();
        renderTray();
        renderStats();
      }
      // ---------- Actions ----------
      function startTimer(timer) {
        if (!timer || timer.phases.length === 0) return;
        if (isTauri()) { tauriInvoke('timer_start', { id: timer.id }); return; }
        if (timer.status === 'completed') {
          resetTimer(timer, false);
        }
        timer.status = 'running';
        timer.warned10 = false;
        var p = currentPhase(timer);
        notify('start', 'Fase iniciada', phaseLabel(p.type) + ' en curso: ' + formatMinutes(p.minutes) + '.', p.type === 'break' ? 'break' : 'focus', p.type === 'break' ? 'break' : 'focus');
        renderAll();
        ensureTicking();
      }

      function pauseTimer(timer) {
        if (!timer || timer.status !== 'running') return;
        if (isTauri()) { tauriInvoke('timer_pause', { id: timer.id }); return; }
        timer.status = 'paused';
        renderAll();
        ensureTicking();
      }

      function resetTimer(timer, notify) {
        if (!timer || timer.phases.length === 0) return;
        if (isTauri()) { tauriInvoke('timer_reset', { id: timer.id }); return; }
        timer.currentPhaseIndex = 0;
        timer.totalSecondsForPhase = phaseTotalSeconds(timer, 0);
        timer.remainingSeconds = timer.totalSecondsForPhase;
        timer.status = 'idle';
        timer.warned10 = false;
        if (notify) showToast('Temporizador reiniciado', 'La secuencia volvió al inicio.', 'done');
        renderAll();
        ensureTicking();
      }

      function skipPhase(timer) {
        if (!timer || timer.status === 'completed') return;
        if (isTauri()) { tauriInvoke('timer_skip_phase', { id: timer.id }); return; }
        advancePhase(timer, true);
      }

      function recordCompletion(timer) {
        var note = typeof timer.note === 'string' ? timer.note.trim() : '';
        state.history.unshift({
          id: uid(),
          timerId: timer.id,
          name: timer.name,
          completedAt: new Date().toISOString(),
          totalMinutes: totalMinutes(timer.phases),
          note: note
        });
        if (state.history.length > 60) state.history.length = 60;
        timer.note = '';
      }

      function advancePhase(timer, manual) {
        var wasLast = timer.currentPhaseIndex >= timer.phases.length - 1;
        if (wasLast) {
          timer.status = 'completed';
          timer.remainingSeconds = 0;
          timer.warned10 = false;
          recordCompletion(timer);
          notify('end', 'Secuencia completada', timer.name + ' terminó todas sus fases.', 'done', 'end');
          renderAll();
          ensureTicking();
          return;
        }
        timer.currentPhaseIndex += 1;
        timer.totalSecondsForPhase = phaseTotalSeconds(timer, timer.currentPhaseIndex);
        timer.remainingSeconds = timer.totalSecondsForPhase;
        timer.warned10 = false;
        var p = currentPhase(timer);
        if (timer.autoContinue) {
          timer.status = 'running';
          notify('start', 'Nueva fase', phaseLabel(p.type) + ' iniciado: ' + formatMinutes(p.minutes) + '.', p.type === 'break' ? 'break' : 'focus', p.type === 'break' ? 'break' : 'focus');
        } else {
          timer.status = 'idle';
          notify('start', manual ? 'Fase saltada' : 'Fase lista', 'Siguiente: ' + phaseLabel(p.type) + ' (' + formatMinutes(p.minutes) + '). Pulsa iniciar cuando quieras.', p.type === 'break' ? 'break' : 'focus', p.type === 'break' ? 'break' : 'focus');
        }
        renderAll();
        ensureTicking();
      }

      function deleteTimer(timerId) {
        if (isTauri()) { tauriInvoke('timer_delete', { id: timerId }); return; }
        var idx = -1;
        for (var i = 0; i < state.timers.length; i++) {
          if (state.timers[i].id === timerId) { idx = i; break; }
        }
        if (idx === -1) return;
        var removed = state.timers[idx];
        state.timers.splice(idx, 1);
        if (state.selectedTimerId === timerId) {
          state.selectedTimerId = state.timers.length > 0 ? state.timers[Math.max(0, idx - 1)].id : null;
        }
        showToast('Temporizador eliminado', '"' + removed.name + '" se quitó de la lista.', 'done');
        renderAll();
        ensureTicking();
      }

      function ensureTicking() {
        if (isTauri()) return; // backend owns ticking
        var anyRunning = false;
        for (var i = 0; i < state.timers.length; i++) {
          if (state.timers[i].status === 'running') { anyRunning = true; break; }
        }
        if (anyRunning && !tickHandle) {
          tickHandle = window.setInterval(tick, 1000);
        } else if (!anyRunning && tickHandle) {
          window.clearInterval(tickHandle);
          tickHandle = null;
        }
      }

      function tick() {
        var changed = false;
        for (var i = 0; i < state.timers.length; i++) {
          var t = state.timers[i];
          if (t.status !== 'running') continue;
          changed = true;
          if (t.remainingSeconds > 0) {
            t.remainingSeconds -= 1;
          }
          if (t.remainingSeconds === 10 && !t.warned10) {
            t.warned10 = true;
            notify('warn10', 'Quedan 10 segundos', phaseLabel(currentPhase(t).type) + ' está por terminar.', 'warn', 'warn');
          }
          if (t.remainingSeconds <= 0) {
            t.remainingSeconds = 0;
            advancePhase(t, false);
            // advancePhase renders/ensures ticking; continue loop safely
          }
        }
        if (changed) {
          // advancePhase may have already rendered; but render to update times
          renderAll();
        }
      }
      // ---------- Editor ----------
      function openEditor(timerId) {
        editorState.editingId = timerId || null;
        nameError.textContent = '';
        phasesError.textContent = '';
        quickError.textContent = '';
        timerNameInput.classList.remove('has-error');
        quickInput.classList.remove('has-error');

        if (timerId) {
          var t = findTimer(timerId);
          if (!t) return;
          editorState.draftName = t.name;
          editorState.draftTag = t.tag || '';
          editorState.draftPhases = clonePhases(t.phases);
          editorTitle.textContent = 'Editar temporizador';
          editorSub.textContent = 'Ajusta el nombre, la categoría o la secuencia. Los cambios se aplicarán a este temporizador.';
        } else {
          editorState.draftName = '';
          editorState.draftTag = '';
          editorState.draftPhases = [
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 5 },
            { type: 'work', minutes: 25 }
          ];
          editorTitle.textContent = 'Nuevo temporizador';
          editorSub.textContent = 'Define un nombre y arma la secuencia con bloques visuales o con texto rápido.';
        }
        timerNameInput.value = editorState.draftName;
        timerTagInput.value = editorState.draftTag || '';
        quickInput.value = sequenceToText(editorState.draftPhases);
        renderEditorPhases();

        editorDialog.showModal();
        // Focus name after dialog is visible
        window.requestAnimationFrame(function () {
          timerNameInput.focus();
        });
      }

      function closeEditor() {
        if (editorDialog.open) editorDialog.close();
        editorState.open = false;
      }

      function renderEditorPhases() {
        phaseListEl.innerHTML = '';
        for (var i = 0; i < editorState.draftPhases.length; i++) {
          var p = editorState.draftPhases[i];
          var row = document.createElement('div');
          row.className = 'phase-row';
          row.dataset.index = String(i);

          var typeWrap = document.createElement('div');
          var typeLabel = document.createElement('label');
          typeLabel.className = 'phase-row-label';
          var typeId = 'phaseType_' + i;
          typeLabel.setAttribute('for', typeId);
          typeLabel.textContent = 'Tipo de fase';
          var select = document.createElement('select');
          select.className = 'select-input';
          select.id = typeId;
          select.dataset.role = 'type';
          select.dataset.index = String(i);
          var optWork = document.createElement('option');
          optWork.value = 'work';
          optWork.textContent = 'Trabajo';
          var optBreak = document.createElement('option');
          optBreak.value = 'break';
          optBreak.textContent = 'Descanso';
          select.appendChild(optWork);
          select.appendChild(optBreak);
          select.value = p.type;
          typeWrap.appendChild(typeLabel);
          typeWrap.appendChild(select);

          var minWrap = document.createElement('div');
          var minLabel = document.createElement('label');
          minLabel.className = 'phase-row-label';
          var minId = 'phaseMin_' + i;
          minLabel.setAttribute('for', minId);
          minLabel.textContent = 'Minutos';
          var minInput = document.createElement('input');
          minInput.className = 'num-input';
          minInput.id = minId;
          minInput.type = 'number';
          minInput.min = '1';
          minInput.max = '600';
          minInput.step = '1';
          minInput.value = String(p.minutes);
          minInput.dataset.role = 'minutes';
          minInput.dataset.index = String(i);
          minWrap.appendChild(minLabel);
          minWrap.appendChild(minInput);

          var actions = document.createElement('div');
          actions.className = 'phase-row-actions';

          actions.appendChild(makeIconBtn('Subir', i, 'up', i === 0, '<path d="M12 19V5"></path><path d="m5 12 7-7 7 7"></path>'));
          actions.appendChild(makeIconBtn('Bajar', i, 'down', i === editorState.draftPhases.length - 1, '<path d="M12 5v14"></path><path d="m19 12-7 7-7-7"></path>'));
          actions.appendChild(makeIconBtn('Eliminar fase', i, 'remove', editorState.draftPhases.length === 1, '<path d="M6 6l12 12"></path><path d="M18 6 6 18"></path>'));

          row.appendChild(typeWrap);
          row.appendChild(minWrap);
          row.appendChild(actions);
          phaseListEl.appendChild(row);
        }
        updateBuilderSummary();
      }

      function makeIconBtn(label, index, action, disabled, svgInner) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'icon-btn-sm';
        b.dataset.action = action;
        b.dataset.index = String(index);
        b.setAttribute('aria-label', label);
        b.title = label;
        b.disabled = !!disabled;
        b.innerHTML = '<svg class="od-icon" style="--od-icon-size:16px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + svgInner + '</svg>';
        return b;
      }

      function updateBuilderSummary() {
        var count = editorState.draftPhases.length;
        var mins = totalMinutes(editorState.draftPhases);
        builderSummary.innerHTML = '<strong>' + count + (count === 1 ? ' fase' : ' fases') + '</strong> · ' + mins + ' min en total';
      }

      function syncQuickFromDraft() {
        quickInput.value = sequenceToText(editorState.draftPhases);
        quickError.textContent = '';
        quickInput.classList.remove('has-error');
      }

      function addPhase(type) {
        editorState.draftPhases.push({ type: type, minutes: type === 'break' ? 5 : 25 });
        renderEditorPhases();
        syncQuickFromDraft();
      }

      function readDraftFromInputs() {
        // read minutes from current DOM inputs to avoid losing typed values
        var rows = phaseListEl.querySelectorAll('.phase-row');
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          var idx = Number(row.dataset.index);
          if (!editorState.draftPhases[idx]) continue;
          var typeSel = row.querySelector('select[data-role="type"]');
          var minInp = row.querySelector('input[data-role="minutes"]');
          if (typeSel) editorState.draftPhases[idx].type = typeSel.value === 'break' ? 'break' : 'work';
          if (minInp) {
            var v = Number(minInp.value);
            if (isFinite(v) && v > 0) editorState.draftPhases[idx].minutes = Math.round(v * 100) / 100;
          }
        }
      }

      function applyQuickText() {
        readDraftFromInputs();
        var parsed = parseSequenceText(quickInput.value);
        if (parsed.error) {
          quickError.textContent = parsed.error;
          quickInput.classList.add('has-error');
          quickInput.focus();
          return;
        }
        editorState.draftPhases = parsed.phases;
        quickError.textContent = '';
        quickInput.classList.remove('has-error');
        renderEditorPhases();
        syncQuickFromDraft();
      }

      async function saveEditor() {
        readDraftFromInputs();
        var name = String(timerNameInput.value || '').trim();
        var ok = true;
        if (!name) {
          nameError.textContent = 'Escribe un nombre para identificar este temporizador.';
          timerNameInput.classList.add('has-error');
          ok = false;
        } else {
          nameError.textContent = '';
          timerNameInput.classList.remove('has-error');
        }

        var phases = clonePhases(editorState.draftPhases);
        if (phases.length === 0) {
          phasesError.textContent = 'Agrega al menos una fase a la secuencia.';
          ok = false;
        } else {
          var bad = false;
          for (var i = 0; i < phases.length; i++) {
            var m = Number(phases[i].minutes);
            if (!isFinite(m) || m <= 0 || m > 600) { bad = true; break; }
          }
          if (bad) {
            phasesError.textContent = 'Cada fase debe tener una duración entre 1 y 600 minutos.';
            ok = false;
          } else {
            phasesError.textContent = '';
          }
        }

        if (!ok) {
          if (!name) timerNameInput.focus();
          return;
        }

        var tag = String(timerTagInput.value || '').trim();
        var payload = { name: name, tag: tag, phases: phases, autoContinue: true };

        if (isTauri()) {
          try {
            if (editorState.editingId) {
              var existing = findTimer(editorState.editingId);
              payload.autoContinue = existing ? !!existing.autoContinue : true;
              await tauriInvoke('timer_update', { id: editorState.editingId, payload: payload });
              showToast('Temporizador actualizado', 'La secuencia se guardó y se reinició para aplicar los cambios.', 'done');
            } else {
              await tauriInvoke('timer_create', { payload: payload });
              showToast('Temporizador creado', '"' + name + '" ya está listo para usarse.', 'focus');
            }
            closeEditor();
          } catch (e) {
            phasesError.textContent = 'No se pudo guardar: ' + String(e);
          }
          return;
        }

        if (editorState.editingId) {
          var t = findTimer(editorState.editingId);
          if (t) {
            t.name = name;
            t.tag = tag;
            t.phases = phases;
            t.currentPhaseIndex = 0;
            t.totalSecondsForPhase = phaseTotalSeconds(t, 0);
            t.remainingSeconds = t.totalSecondsForPhase;
            t.status = 'idle';
            t.warned10 = false;
            if (typeof t.note !== 'string') t.note = '';
            showToast('Temporizador actualizado', 'La secuencia se guardó y se reinició para aplicar los cambios.', 'done');
          }
        } else {
          var newTimer = {
            id: uid(),
            name: name,
            tag: tag,
            phases: phases,
            autoContinue: true,
            currentPhaseIndex: 0,
            remainingSeconds: Math.max(1, Math.round(phases[0].minutes * 60)),
            status: 'idle',
            totalSecondsForPhase: Math.max(1, Math.round(phases[0].minutes * 60)),
            warned10: false,
            note: ''
          };
          state.timers.unshift(newTimer);
          state.selectedTimerId = newTimer.id;
          showToast('Temporizador creado', '"' + name + '" ya está listo para usarse.', 'focus');
        }

        closeEditor();
        renderAll();
        ensureTicking();
      }
      // ---------- Event bindings ----------
      timerListEl.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-timer-id]');
        if (!btn) return;
        var id = btn.dataset.timerId;
        if (id) {
          state.selectedTimerId = id;
          renderAll();
          if (isTauri()) { tauriInvoke('timer_select', { id: id }); }
        }
      });

      startPauseBtn.addEventListener('click', function () {
        var t = getSelectedTimer();
        if (!t) return;
        if (t.status === 'running') {
          pauseTimer(t);
        } else if (t.status === 'completed') {
          resetTimer(t, false);
          startTimer(t);
        } else {
          startTimer(t);
        }
      });

      resetBtn.addEventListener('click', function () {
        var t = getSelectedTimer();
        if (!t) return;
        resetTimer(t, true);
      });

      skipPhaseBtn.addEventListener('click', function () {
        var t = getSelectedTimer();
        if (!t) return;
        skipPhase(t);
      });

      newTimerBtn.addEventListener('click', function () { openEditor(null); });
      editTimerBtn.addEventListener('click', function () {
        var t = getSelectedTimer();
        if (t) openEditor(t.id);
      });
      deleteTimerBtn.addEventListener('click', function () {
        var t = getSelectedTimer();
        if (!t) return;
        deleteTimer(t.id);
      });

      autoContinueToggle.addEventListener('change', function () {
        var t = getSelectedTimer();
        if (!t) return;
        t.autoContinue = !!autoContinueToggle.checked;
        renderAll();
        if (isTauri()) { tauriInvoke('timer_set_auto_continue', { id: t.id, value: !!t.autoContinue }); }
      });

      function persistSettings() {
        if (isTauri()) { tauriInvoke('settings_update', { settings: backendSettings() }); }
      }
      notifyStartToggle.addEventListener('change', function () { state.settings.notifyStart = !!notifyStartToggle.checked; persistSettings(); });
      notifyWarnToggle.addEventListener('change', function () { state.settings.notifyWarn10 = !!notifyWarnToggle.checked; persistSettings(); });
      notifyEndToggle.addEventListener('change', function () { state.settings.notifyEnd = !!notifyEndToggle.checked; persistSettings(); });
      soundToggle.addEventListener('change', function () {
        state.settings.sound = !!soundToggle.checked;
        if (state.settings.sound) playSoftTone('focus');
        persistSettings();
      });

      weeklyGoalInput.addEventListener('change', function () {
        var v = Number(weeklyGoalInput.value);
        if (!isFinite(v) || v < 1) v = 1;
        if (v > 50) v = 50;
        state.weeklyGoal = Math.round(v);
        weeklyGoalInput.value = String(state.weeklyGoal);
        renderStats();
        persistSettings();
      });

      sessionNoteInput.addEventListener('input', function () {
        var t = getSelectedTimer();
        if (!t) return;
        t.note = sessionNoteInput.value;
        if (isTauri()) { tauriInvoke('timer_set_note', { id: t.id, note: t.note }); }
      });

      themeToggle.addEventListener('click', function () {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        applyTheme();
        if (isTauri()) { tauriInvoke('app_set_theme', { theme: state.theme }); }
      });

      function applyTheme() {
        document.documentElement.setAttribute('data-theme', state.theme === 'dark' ? 'dark' : 'light');
        var isDark = state.theme === 'dark';
        themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
        themeToggle.setAttribute('aria-label', isDark ? 'Activar modo claro' : 'Activar modo oscuro');
        themeToggle.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
        // swap icon
        while (themeIcon.firstChild) themeIcon.removeChild(themeIcon.firstChild);
        var ns = 'http://www.w3.org/2000/svg';
        if (isDark) {
          // sun icon
          var c = document.createElementNS(ns, 'circle');
          c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '4');
          themeIcon.appendChild(c);
          var d = ['M12 2v2.5','M12 19.5V22','M4.2 4.2l1.8 1.8','M18 18l1.8 1.8','M2 12h2.5','M19.5 12H22','M4.2 19.8 6 18','M18 6l1.8-1.8'];
          for (var i = 0; i < d.length; i++) {
            var p = document.createElementNS(ns, 'path');
            p.setAttribute('d', d[i]);
            themeIcon.appendChild(p);
          }
        } else {
          var pth = document.createElementNS(ns, 'path');
          pth.setAttribute('d', 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z');
          themeIcon.appendChild(pth);
        }
      }


      tagFilterEl.addEventListener('change', function () {
        state.filterTag = tagFilterEl.value || 'all';
        renderAll();
        if (isTauri()) { tauriInvoke('set_filter_tag', { filterTag: state.filterTag }); }
      });

      // Save/load profile
      function serializeState() {
        return {
          version: 1,
          timers: state.timers.map(function (t) {
            return {
              id: t.id,
              name: t.name,
              tag: typeof t.tag === 'string' ? t.tag : '',
              phases: clonePhases(t.phases),
              autoContinue: !!t.autoContinue,
              currentPhaseIndex: t.currentPhaseIndex,
              remainingSeconds: t.remainingSeconds,
              status: t.status,
              totalSecondsForPhase: t.totalSecondsForPhase,
              warned10: !!t.warned10,
              note: typeof t.note === 'string' ? t.note : ''
            };
          }),
          selectedTimerId: state.selectedTimerId,
          theme: state.theme,
          weeklyGoal: Math.max(1, Math.min(50, Number(state.weeklyGoal) || 5)),
          settings: {
            notifyStart: !!state.settings.notifyStart,
            notifyWarn10: !!state.settings.notifyWarn10,
            notifyEnd: !!state.settings.notifyEnd,
            sound: !!state.settings.sound
          },
          history: state.history.map(function (h) {
            return {
              id: h.id,
              timerId: h.timerId || null,
              name: h.name || 'Temporizador',
              completedAt: h.completedAt,
              totalMinutes: Number(h.totalMinutes) || 0,
              note: typeof h.note === 'string' ? h.note : ''
            };
          })
        };
      }
      function loadSerialized(obj) {
        if (!obj || !Array.isArray(obj.timers)) return false;
        var timers = [];
        for (var i = 0; i < obj.timers.length; i++) {
          var t = obj.timers[i];
          if (!t || typeof t.name !== 'string' || !Array.isArray(t.phases) || t.phases.length === 0) continue;
          var phases = [];
          for (var j = 0; j < t.phases.length; j++) {
            var p = t.phases[j];
            var mins = Number(p && p.minutes);
            var type = (p && p.type === 'break') ? 'break' : 'work';
            if (isFinite(mins) && mins > 0) phases.push({ type: type, minutes: Math.round(mins * 100) / 100 });
          }
          if (phases.length === 0) continue;
          var timer = {
            id: typeof t.id === 'string' ? t.id : uid(),
            name: t.name,
            tag: typeof t.tag === 'string' ? t.tag : '',
            phases: phases,
            autoContinue: !!t.autoContinue,
            currentPhaseIndex: Math.max(0, Math.min(phases.length - 1, Number(t.currentPhaseIndex) || 0)),
            remainingSeconds: Math.max(0, Number(t.remainingSeconds) || 0),
            status: (t.status === 'running' || t.status === 'paused' || t.status === 'completed') ? t.status : 'idle',
            totalSecondsForPhase: Math.max(1, Number(t.totalSecondsForPhase) || Math.round(phases[0].minutes * 60)),
            warned10: !!t.warned10,
            note: typeof t.note === 'string' ? t.note : ''
          };
          syncTimerPhaseBounds(timer);
          if (timer.status === 'idle') {
            // keep remaining as saved if valid, else reset
            if (timer.remainingSeconds <= 0) timer.remainingSeconds = timer.totalSecondsForPhase;
          }
          timers.push(timer);
        }
        if (timers.length === 0) return false;
        state.timers = timers;
        state.selectedTimerId = typeof obj.selectedTimerId === 'string' ? obj.selectedTimerId : timers[0].id;
        if (obj.theme === 'dark' || obj.theme === 'light') state.theme = obj.theme;
        if (obj.weeklyGoal !== undefined) {
          var wg = Number(obj.weeklyGoal);
          if (isFinite(wg) && wg >= 1) state.weeklyGoal = Math.min(50, Math.round(wg));
        }
        if (obj.settings && typeof obj.settings === 'object') {
          if (typeof obj.settings.notifyStart === 'boolean') state.settings.notifyStart = obj.settings.notifyStart;
          if (typeof obj.settings.notifyWarn10 === 'boolean') state.settings.notifyWarn10 = obj.settings.notifyWarn10;
          if (typeof obj.settings.notifyEnd === 'boolean') state.settings.notifyEnd = obj.settings.notifyEnd;
          if (typeof obj.settings.sound === 'boolean') state.settings.sound = obj.settings.sound;
        }
        var history = [];
        if (Array.isArray(obj.history)) {
          for (var h = 0; h < obj.history.length; h++) {
            var item = obj.history[h];
            if (!item || typeof item.completedAt !== 'string') continue;
            var dt = new Date(item.completedAt);
            if (isNaN(dt.getTime())) continue;
            history.push({
              id: typeof item.id === 'string' ? item.id : uid(),
              timerId: typeof item.timerId === 'string' ? item.timerId : null,
              name: typeof item.name === 'string' ? item.name : 'Temporizador',
              completedAt: item.completedAt,
              totalMinutes: Number(item.totalMinutes) || 0,
              note: typeof item.note === 'string' ? item.note : ''
            });
          }
        }
        if (history.length > 0 || Array.isArray(obj.history)) {
          state.history = history;
        }
        ensureSelection();
        return true;
      }

      saveProfileBtn.addEventListener('click', async function () {
        if (isTauri()) {
          try { await tauriInvoke('profile_save'); showToast('Perfil guardado', 'Tus temporizadores y preferencias se guardaron.', 'done'); }
          catch (e) { showToast('No se pudo guardar', String(e), 'warn'); }
          return;
        }
        var ok = storageSet(STORAGE_KEY, JSON.stringify(serializeState()));
        if (ok) {
          showToast('Perfil guardado', 'Tus temporizadores y preferencias se guardaron en este navegador.', 'done');
        } else {
          showToast('Perfil guardado en memoria', 'El almacenamiento local no está disponible aquí, pero el perfil se guardó para esta sesión.', 'warn');
        }
      });

      loadProfileBtn.addEventListener('click', async function () {
        if (isTauri()) {
          try { await tauriInvoke('profile_load'); showToast('Perfil cargado', 'Se restauraron tus temporizadores guardados.', 'done'); }
          catch (e) { showToast('No se pudo cargar', String(e), 'warn'); }
          return;
        }
        var raw = storageGet(STORAGE_KEY);
        if (!raw) {
          showToast('No hay perfil guardado', 'Guarda un perfil primero para poder cargarlo después.', 'warn');
          return;
        }
        try {
          var obj = JSON.parse(raw);
          var ok = loadSerialized(obj);
          if (ok) {
            applyTheme();
            renderAll();
            ensureTicking();
            showToast('Perfil cargado', 'Se restauraron tus temporizadores guardados.', 'done');
          } else {
            showToast('No se pudo cargar', 'El perfil guardado no tiene un formato válido.', 'warn');
          }
        } catch (e) {
          showToast('No se pudo cargar', 'El perfil guardado no se pudo leer.', 'warn');
        }
      });

      // Editor events
      closeEditorBtn.addEventListener('click', closeEditor);
      cancelEditorBtn.addEventListener('click', closeEditor);

      editorDialog.addEventListener('click', function (e) {
        var tagBtn = e.target.closest('button[data-tag]');
        if (tagBtn && tagBtn.classList.contains('tag-suggest')) {
          timerTagInput.value = tagBtn.dataset.tag || '';
          timerTagInput.focus();
          return;
        }
        var tBtn = e.target.closest('button[data-template]');
        if (!tBtn) return;
        var key = tBtn.dataset.template;
        var templates = {
          'pomodoro': [
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 5 },
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 5 },
            { type: 'work', minutes: 25 },
            { type: 'break', minutes: 15 }
          ],
          '52-17': [
            { type: 'work', minutes: 52 },
            { type: 'break', minutes: 17 }
          ],
          'repaso': [
            { type: 'work', minutes: 15 },
            { type: 'break', minutes: 3 },
            { type: 'work', minutes: 15 }
          ]
        };
        if (templates[key]) {
          editorState.draftPhases = clonePhases(templates[key]);
          renderEditorPhases();
          syncQuickFromDraft();
          quickError.textContent = '';
          quickInput.classList.remove('has-error');
        }
      });
      editorDialog.addEventListener('click', function (e) {
        if (e.target === editorDialog) closeEditor();
      });

      addWorkBtn.addEventListener('click', function () { readDraftFromInputs(); addPhase('work'); });
      addBreakBtn.addEventListener('click', function () { readDraftFromInputs(); addPhase('break'); });
      applyQuickBtn.addEventListener('click', applyQuickText);

      quickInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyQuickText();
        }
      });

      timerNameInput.addEventListener('input', function () {
        nameError.textContent = '';
        timerNameInput.classList.remove('has-error');
      });

      phaseListEl.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-action]');
        if (!btn) return;
        var action = btn.dataset.action;
        var index = Number(btn.dataset.index);
        readDraftFromInputs();
        if (action === 'remove') {
          if (editorState.draftPhases.length <= 1) return;
          editorState.draftPhases.splice(index, 1);
          renderEditorPhases();
          syncQuickFromDraft();
          // focus a sensible control
          var rows = phaseListEl.querySelectorAll('select[data-role="type"]');
          var focusIndex = Math.min(index, rows.length - 1);
          if (rows[focusIndex]) rows[focusIndex].focus();
        } else if (action === 'up' && index > 0) {
          var tmp = editorState.draftPhases[index - 1];
          editorState.draftPhases[index - 1] = editorState.draftPhases[index];
          editorState.draftPhases[index] = tmp;
          renderEditorPhases();
          syncQuickFromDraft();
          var upBtn = phaseListEl.querySelector('button[data-action="up"][data-index="' + (index - 1) + '"]');
          if (upBtn) upBtn.focus();
        } else if (action === 'down' && index < editorState.draftPhases.length - 1) {
          var tmp2 = editorState.draftPhases[index + 1];
          editorState.draftPhases[index + 1] = editorState.draftPhases[index];
          editorState.draftPhases[index] = tmp2;
          renderEditorPhases();
          syncQuickFromDraft();
          var downBtn = phaseListEl.querySelector('button[data-action="down"][data-index="' + (index + 1) + '"]');
          if (downBtn) downBtn.focus();
        }
      });

      phaseListEl.addEventListener('change', function (e) {
        var t = e.target;
        if (!(t instanceof HTMLElement)) return;
        var idx = Number(t.dataset.index);
        if (!editorState.draftPhases[idx]) return;
        if (t.dataset.role === 'type') {
          editorState.draftPhases[idx].type = t.value === 'break' ? 'break' : 'work';
          syncQuickFromDraft();
          updateBuilderSummary();
        } else if (t.dataset.role === 'minutes') {
          var v = Number(t.value);
          if (isFinite(v) && v > 0) {
            editorState.draftPhases[idx].minutes = Math.round(v * 100) / 100;
            t.value = String(editorState.draftPhases[idx].minutes);
            syncQuickFromDraft();
            updateBuilderSummary();
          }
        }
      });

      saveTimerBtn.addEventListener('click', saveEditor);

      // Keyboard shortcuts
      document.addEventListener('keydown', function (e) {
        if (e.defaultPrevented) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var target = e.target;
        var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
        var isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable);
        if (isTyping) return;
        if (editorDialog && editorDialog.open) return;
        var isInteractive = tag === 'button' || tag === 'a' || tag === 'summary' || (target && target.getAttribute && target.getAttribute('role') === 'button');

        var key = e.key.toLowerCase();
        if (key === ' ' || key === 'spacebar') {
          if (isInteractive) return;
          e.preventDefault();
          var t = getSelectedTimer();
          if (!t) return;
          if (t.status === 'running') pauseTimer(t);
          else if (t.status === 'completed') { resetTimer(t, false); startTimer(t); }
          else startTimer(t);
          return;
        }
        if (key === 'r') {
          if (isInteractive) return;
          e.preventDefault();
          var tr = getSelectedTimer();
          if (tr) resetTimer(tr, true);
          return;
        }
        if (key === 'n') {
          if (isInteractive) return;
          e.preventDefault();
          openEditor(null);
        }
      });

      // ---------- Init ----------
      async function init() {
        if (isTauri()) {
          try {
            if (TAURI_EVENT) {
              await TAURI_EVENT.listen('state_changed', function (event) {
                applyBackendState(event.payload);
                applyTheme();
              });
              await TAURI_EVENT.listen('phase_started', function (event) {
                var p = event.payload || {};
                var t = state.timers.find(function (x) { return x.id === p.timerId; });
                var name = t ? t.name : 'Temporizador';
                var kind = p.type === 'break' ? 'break' : 'focus';
                notify('start', 'Nueva fase', name + ': ' + (p.type === 'break' ? 'Descanso' : 'Trabajo') + ' (' + (p.minutes || 0) + ' min).', kind, kind);
              });
              await TAURI_EVENT.listen('phase_warning_10s', function (event) {
                var p = event.payload || {};
                var t = state.timers.find(function (x) { return x.id === p.timerId; });
                notify('warn10', 'Quedan 10 segundos', (t ? t.name : 'Temporizador') + ': la fase está por terminar.', 'warn', 'warn');
              });
              await TAURI_EVENT.listen('sequence_completed', function (event) {
                var p = event.payload || {};
                var t = state.timers.find(function (x) { return x.id === p.timerId; });
                notify('end', 'Secuencia completada', (t ? t.name : 'Temporizador') + ' terminó todas sus fases.', 'done', 'end');
              });
            }
            var s = await tauriInvoke('get_state');
            applyBackendState(s);
            applyTheme();
            return;
          } catch (e) {
            console.error('Tauri init failed, falling back to demo mode', e);
          }
        }

        // Demo/local mode
        (function initFromStorage() {
          var raw = storageGet(STORAGE_KEY);
          if (raw) {
            try {
              var obj = JSON.parse(raw);
              if (obj && (obj.theme === 'dark' || obj.theme === 'light')) {
                state.theme = obj.theme;
              }
            } catch (e) { /* ignore */ }
          }
        })();
        applyTheme();
        ensureSelection();
        for (var i = 0; i < state.timers.length; i++) syncTimerPhaseBounds(state.timers[i]);
        renderAll();
        ensureTicking();
      }

      init();
    })();