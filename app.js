// ── Backend URL ──────────────────────────────────────────────────────────────
// Update the production URL to match your deployed Render service.
const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:3001'
  : 'https://corelexicon-backend.onrender.com';

// Chrome on iOS (CriOS) — hide Speak mode, show notice instead.
// We detect by checking for CriOS *and* an iOS device in the user agent.
const IS_CRIOS = (() => {
  const ua = navigator.userAgent;
  return /CriOS/i.test(ua) && /iPhone|iPad|iPod/i.test(ua);
})();

// ── Core vocabulary data (mirrors backend TASKS) ─────────────────────────────
// Substitution groups are objects { display, forms }; plain words are strings.
const TASKS = {
  1: {
    name: 'Peanut Butter and Jelly Sandwich',
    nouns: ['bread', 'butter', 'peanut', 'jelly', 'knife', 'piece', 'jar', 'side', 'sandwich', 'slice'],
    verbs: ['put', 'get', 'take', 'spread', 'have', 'cut', 'go', 'open', 'make', 'eat'],
    functionWords: [],
  },
  2: {
    name: 'Cinderella Story Retell',
    nouns: [
      'Cinderella', 'ball', 'prince', 'slipper',
      { display: 'mother / stepmother', forms: ['mother', 'stepmother'] },
      'dress',
      { display: 'daughter / stepdaughter', forms: ['daughter', 'stepdaughter'] },
      'fairy', 'godmother',
      { display: 'sister / stepsister', forms: ['sister', 'stepsister'] },
    ],
    verbs: [
      'be', 'go', 'have', 'get', 'come', 'do', 'say', 'try',
      { display: 'marry / remarry', forms: ['marry', 'remarry'] },
      'know',
    ],
    functionWords: [],
  },
  3: {
    name: 'Broken Window',
    nouns: ['ball', 'boy', 'lamp', 'soccer', 'window'],
    verbs: ['be', 'break', 'go', 'kick', 'look', 'play', 'sit'],
    functionWords: ['a', 'and', 'he', 'in', 'it', 'of', 'out', 'over', 'the', 'through', 'to', 'up'],
  },
  4: {
    name: 'Refused Umbrella',
    nouns: [
      'boy', 'home', 'school', 'umbrella',
      { display: 'mother / mom / ma / parent', forms: ['mother', 'mom', 'ma', 'parent'] },
    ],
    verbs: ['get', 'have', 'need', 'rain', 'say', 'start', 'take', 'walk'],
    functionWords: ['a', 'back', 'in', 'little', 'not', 'out', 'she', 'so', 'that', 'then', 'wet', 'you', 'and', 'be', 'do', 'go', 'he', 'I', 'it', 'to', 'with'],
  },
  5: {
    name: 'Cat Rescue',
    nouns: [
      'cat', 'department', 'dog', 'fire', 'fireman', 'girl', 'ladder', 'tree',
      { display: 'father / dad / pa / pop / parent', forms: ['father', 'dad', 'pa', 'pop', 'parent'] },
    ],
    verbs: ['bark', 'call', 'climb', 'come', 'get', 'go', 'have', 'stick'],
    functionWords: ['a', 'and', 'be', 'down', 'he', 'in', 'little', 'not', 'out', 'she', 'so', 'the', 'their', 'there', 'to', 'up', 'with'],
  },
};

// ── App state ─────────────────────────────────────────────────────────────────
const state = {
  taskId: null,
  taskName: '',
  speechSample: '',
  results: null,
  recognition: null,
  isRecording: false,
  finalTranscript: '',
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function wordDisplay(word) {
  return typeof word === 'string' ? word : word.display;
}

function toPercent(n, d) {
  if (!d) return '';
  return Math.round((n / d) * 100) + '%';
}

function showError(id, msg) {
  const el = document.getElementById(id);
  if (el) { el.textContent = msg; el.classList.add('visible'); }
}
function hideError(id) {
  const el = document.getElementById(id);
  if (el) { el.textContent = ''; el.classList.remove('visible'); }
}

function updateWordCounter() {
  const text  = document.getElementById('sample-textarea').value.trim();
  const count = text ? text.split(/\s+/).length : 0;
  const el    = document.getElementById('word-counter');
  if (el) el.textContent = count === 1 ? '1 word' : `${count} words`;
}

// ── Screen navigation ─────────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  updateStepIndicator(id);
  document.getElementById('home-btn').classList.toggle('hidden', id === 'screen1');
  window.scrollTo({ top: 0, behavior: IS_CRIOS ? 'instant' : 'smooth' });
}

function updateStepIndicator(screenId) {
  const steps = ['screen1', 'screen2', 'screen3'];
  const current = steps.indexOf(screenId);
  steps.forEach((sid, i) => {
    const dot  = document.getElementById(`step-${i + 1}`);
    const line = document.getElementById(`step-line-${i + 1}`);
    if (!dot) return;
    dot.classList.toggle('active', i === current);
    dot.classList.toggle('done', i < current);
    if (line) line.classList.toggle('done', i < current);
  });
}

// ── Home button + confirmation modal ─────────────────────────────────────────
function initHomeButton() {
  const modal      = document.getElementById('home-modal');
  const confirmBtn = document.getElementById('modal-confirm-btn');
  const cancelBtn  = document.getElementById('modal-cancel-btn');
  const homeBtn    = document.getElementById('home-btn');

  homeBtn.addEventListener('click', () => modal.classList.remove('hidden'));
  cancelBtn.addEventListener('click', () => modal.classList.add('hidden'));

  modal.addEventListener('click', e => {
    if (e.target === modal) modal.classList.add('hidden');
  });

  confirmBtn.addEventListener('click', () => {
    modal.classList.add('hidden');
    stopRecording();
    resetState();
    showScreen('screen1');
  });
}

function resetState() {
  state.taskId       = null;
  state.taskName     = '';
  state.speechSample = '';
  state.results      = null;
  state.finalTranscript = '';
  document.getElementById('task-select').selectedIndex = 0; // .value='' unreliable on disabled options
  document.getElementById('vocab-preview-section').classList.add('hidden');
  // Clear vocab chip containers so no stale chips remain in the hidden section
  document.getElementById('vocab-col-nouns').innerHTML = '';
  document.getElementById('vocab-col-verbs').innerHTML = '';
  document.getElementById('vocab-col-funcs').innerHTML = '';
  document.getElementById('start-analysis-btn').disabled = true;
  document.getElementById('sample-textarea').value = '';
  updateWordCounter();
  hideError('analyze-error');
  // Wipe all result chip containers so no previous-session words carry into the next
  clearResultsDisplay();
}

function clearResultsDisplay() {
  ['nouns', 'verbs', 'funcs'].forEach(prefix => {
    const present = document.getElementById(`${prefix}-present`);
    const absent  = document.getElementById(`${prefix}-absent`);
    const badge   = document.getElementById(`${prefix}-score-badge`);
    if (present) present.innerHTML = '';
    if (absent)  absent.innerHTML  = '';
    if (badge)   badge.textContent = '';
  });
  ['overall', 'nouns', 'verbs', 'funcs'].forEach(key => {
    const score = document.getElementById(`metric-${key}`);
    const pct   = document.getElementById(`metric-${key}-pct`);
    if (score) score.textContent = '—';
    if (pct)   pct.textContent   = '';
  });
}

// ── Screen 1: Task Selection ──────────────────────────────────────────────────
function initScreen1() {
  document.getElementById('task-select').addEventListener('change', function () {
    const taskId = Number(this.value);
    state.taskId   = taskId;
    state.taskName = TASKS[taskId].name;
    renderVocabPreview(taskId);
    document.getElementById('vocab-preview-section').classList.remove('hidden');
    document.getElementById('start-analysis-btn').disabled = false;
  });

  document.getElementById('start-analysis-btn').addEventListener('click', () => {
    if (!state.taskId) return;
    state.speechSample = '';
    state.finalTranscript = '';
    document.getElementById('sample-textarea').value = '';
    document.getElementById('screen2-task-name').textContent = `Task: ${state.taskName}`;
    hideError('analyze-error');
    resetSpeakPanel();
    showScreen('screen2');
  });
}

function renderVocabPreview(taskId) {
  const task = TASKS[taskId];

  const renderChips = (words, category) =>
    words.map(w => `<span class="vocab-chip chip-${category}">${wordDisplay(w)}</span>`).join('');

  document.getElementById('vocab-col-nouns').innerHTML = renderChips(task.nouns, 'noun');
  document.getElementById('vocab-col-verbs').innerHTML = renderChips(task.verbs, 'verb');

  // Always show the Function Words column; show a note when the task has none
  document.getElementById('vocab-col-funcs-wrap').classList.remove('hidden');
  document.getElementById('vocab-col-funcs').innerHTML =
    task.functionWords.length > 0
      ? renderChips(task.functionWords, 'func')
      : '<span class="vocab-none">None for this task</span>';
}

// ── Screen 2: Speech Sample Input ─────────────────────────────────────────────
function initScreen2() {
  document.getElementById('mode-type-btn').addEventListener('click', () => setInputMode('type'));
  document.getElementById('mode-speak-btn').addEventListener('click', () => setInputMode('speak'));

  document.getElementById('analyze-btn').addEventListener('click', analyzeSample);

  document.getElementById('back-to-task-btn').addEventListener('click', () => {
    stopRecording();
    showScreen('screen1');
  });

  document.getElementById('sample-textarea').addEventListener('input', function () {
    state.speechSample = this.value;
    updateWordCounter();
  });

  initSpeech();

  // Default to Type mode (speak mode requires explicit opt-in for accuracy notice)
  setInputMode('type');
}

function resetSpeakPanel() {
  setInputMode('type');
  stopRecording();
}

function setInputMode(mode) {
  document.getElementById('mode-type-btn').classList.toggle('active', mode === 'type');
  document.getElementById('mode-speak-btn').classList.toggle('active', mode === 'speak');
  document.getElementById('type-panel').classList.toggle('hidden', mode !== 'type');
  document.getElementById('speak-panel').classList.toggle('hidden', mode !== 'speak');
  document.getElementById('sample-textarea').placeholder =
    'Transcript will appear here as you speak. You can also type or paste directly into this field.';
  if (mode === 'type') {
    stopRecording();
  } else {
    // Pre-warm microphone on Android Chrome (async, does not affect iOS permission flow)
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then(stream => stream.getTracks().forEach(t => t.stop()))
        .catch(() => {});
    }
  }
}

// ── Speech recognition ────────────────────────────────────────────────────────
function initSpeech() {
  if (IS_CRIOS) {
    document.getElementById('mode-speak-btn').classList.add('hidden');
    document.getElementById('ios-chrome-notice').classList.remove('hidden');
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    document.getElementById('mode-speak-btn').disabled = true;
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.continuous     = true;
  recognition.interimResults = true;
  recognition.lang           = 'en-US';

  recognition.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) state.finalTranscript += t + ' ';
      else interim = t;
    }
    const combined = (state.finalTranscript + interim).trim();
    document.getElementById('sample-textarea').value = combined;
    state.speechSample = combined;
    updateWordCounter();
    document.getElementById('interim-preview').textContent = interim ? `"${interim}"` : '';
  };

  recognition.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      showError('analyze-error',
        'Microphone access was denied. Please allow microphone access in your browser settings and try again.');
      stopRecording();
    }
    // no-speech / aborted / network: let onend auto-restart
  };

  // iOS Safari stops after a short pause — restart until the clinician taps Stop.
  // stopRecording() sets state.isRecording = false before calling stop(), so this
  // guard correctly prevents restart after an intentional stop.
  recognition.onend = () => {
    if (state.isRecording) {
      try { recognition.start(); } catch (_) {}
    }
  };

  state.recognition = recognition;

  // Click handler calls start() synchronously (no async gap) — required for iOS Safari
  // to grant microphone permission in the same user gesture.
  document.getElementById('mic-toggle-btn').addEventListener('click', () => {
    if (state.isRecording) stopRecording();
    else startRecording();
  });
}

function startRecording() {
  if (!state.recognition) return;
  state.isRecording = true;
  try {
    state.recognition.start();
  } catch (e) {
    if (e.name !== 'InvalidStateError') {
      state.isRecording = false;
      return;
    }
  }
  const btn = document.getElementById('mic-toggle-btn');
  btn.classList.replace('idle', 'recording');
  btn.innerHTML = '⏹ Stop Recording';
  document.getElementById('recording-indicator').classList.remove('hidden');
}

function stopRecording() {
  if (state.recognition && state.isRecording) {
    state.isRecording = false;
    state.recognition.stop();
  }
  state.isRecording = false;
  const btn = document.getElementById('mic-toggle-btn');
  if (btn) {
    btn.classList.remove('recording');
    btn.classList.add('idle');
    btn.innerHTML = '🎤 Start Recording';
  }
  const indicator = document.getElementById('recording-indicator');
  if (indicator) indicator.classList.add('hidden');
  const preview = document.getElementById('interim-preview');
  if (preview) preview.textContent = '';
}

// ── Analyze sample ────────────────────────────────────────────────────────────
async function analyzeSample() {
  stopRecording();

  const sample = document.getElementById('sample-textarea').value.trim();
  if (!sample) {
    showError('analyze-error', 'Please enter or record the patient speech sample before analyzing.');
    return;
  }
  state.speechSample = sample;
  hideError('analyze-error');

  const btn     = document.getElementById('analyze-btn');
  const loading = document.getElementById('analyze-loading');
  btn.disabled  = true;
  btn.innerHTML = '<span class="spinner"></span> Analyzing…';
  loading.classList.remove('hidden');

  try {
    const res = await fetch(`${BACKEND_URL}/api/analyze-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: state.taskId, speechSample: sample }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Server error ${res.status}`);
    }

    const data = await res.json();
    state.results = data;
    renderResults(data);
    showScreen('screen3');
  } catch (err) {
    showError('analyze-error', err.message || 'Something went wrong. Please try again.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Analyze Sample';
    loading.classList.add('hidden');
  }
}

// ── Screen 3: Results ─────────────────────────────────────────────────────────
function initScreen3() {
  document.getElementById('print-btn').addEventListener('click', () => window.print());

  document.getElementById('export-btn').addEventListener('click', exportClinicalReport);

  document.getElementById('reanalyze-btn').addEventListener('click', async () => {
    if (!state.speechSample || !state.taskId) return;
    hideError('analyze-error');
    const btn = document.getElementById('reanalyze-btn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner dark"></span> Analyzing…';
    try {
      const res = await fetch(`${BACKEND_URL}/api/analyze-sample`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: state.taskId, speechSample: state.speechSample }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Server error ${res.status}`);
      }
      state.results = await res.json();
      renderResults(state.results);
      window.scrollTo({ top: 0, behavior: IS_CRIOS ? 'instant' : 'smooth' });
    } catch (err) {
      alert('Re-analysis failed: ' + (err.message || 'Please try again.'));
    } finally {
      btn.disabled = false;
      btn.innerHTML = '↺ Re-Analyze';
    }
  });

  document.getElementById('new-analysis-btn').addEventListener('click', () => {
    stopRecording();
    resetState();
    showScreen('screen1');
  });
}

function renderResults(data) {
  // Task name heading
  document.getElementById('results-task-name').textContent = data.taskName;

  // ── Metric cards ──
  const overall = data.overall;
  document.getElementById('metric-overall').textContent = `${overall.present}/${overall.total}`;
  document.getElementById('metric-overall-pct').textContent = toPercent(overall.present, overall.total);

  const n = data.nouns;
  document.getElementById('metric-nouns').textContent = `${n.present.length}/${n.total}`;
  document.getElementById('metric-nouns-pct').textContent = toPercent(n.present.length, n.total);

  const v = data.verbs;
  document.getElementById('metric-verbs').textContent = `${v.present.length}/${v.total}`;
  document.getElementById('metric-verbs-pct').textContent = toPercent(v.present.length, v.total);

  const f = data.functionWords;
  if (f.total > 0) {
    document.getElementById('metric-funcs').textContent = `${f.present.length}/${f.total}`;
    document.getElementById('metric-funcs-pct').textContent = toPercent(f.present.length, f.total);
    document.getElementById('metric-funcs-card').classList.remove('hidden');
    document.getElementById('funcs-card').classList.remove('hidden');
  } else {
    document.getElementById('metric-funcs-card').classList.add('hidden');
    document.getElementById('funcs-card').classList.add('hidden');
  }

  // ── Category cards ──
  // Always render all three cards — this clears any stale chips from a prior session
  // even when the current task has no function words (the card stays hidden, content is fresh).
  renderCategoryCard('nouns', data.nouns, 'noun');
  renderCategoryCard('verbs', data.verbs, 'verb');
  renderCategoryCard('funcs', data.functionWords, 'func');
}

function renderCategoryCard(prefix, bucket, chipType) {
  document.getElementById(`${prefix}-score-badge`).textContent =
    `${bucket.present.length}/${bucket.total}`;

  document.getElementById(`${prefix}-present`).innerHTML =
    bucket.present.length > 0
      ? bucket.present.map(w => chipHtml(w, `chip-present-${chipType}`)).join('')
      : `<span style="font-size:.8rem;color:var(--muted-light);font-style:italic">None present</span>`;

  document.getElementById(`${prefix}-absent`).innerHTML =
    bucket.absent.length > 0
      ? bucket.absent.map(w => chipHtml(w, 'chip-absent')).join('')
      : `<span style="font-size:.8rem;color:var(--muted-light);font-style:italic">All present</span>`;
}

function chipHtml(wordEntry, cssClass) {
  let label = wordEntry.word;
  if (wordEntry.isSubstitution && wordEntry.foundAs) {
    label += ` (said: ${wordEntry.foundAs})`;
  }
  return `<span class="result-chip ${cssClass}">${label}</span>`;
}

// ── Clinical report export ────────────────────────────────────────────────────
function exportClinicalReport() {
  const data = state.results;
  if (!data) return;

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const overall = data.overall;
  const n       = data.nouns;
  const v       = data.verbs;
  const f       = data.functionWords;

  const pct = (num, den) => den ? `${Math.round((num / den) * 100)}%` : '—';

  const wordRows = (items, checkmark) =>
    items.map(w => {
      let label = w.word;
      if (w.isSubstitution && w.foundAs) label += ` (patient said: ${w.foundAs})`;
      return `<span class="report-word">${checkmark} ${label}</span>`;
    }).join('');

  const categorySection = (title, bucket, hasFuncs) => {
    if (!hasFuncs && title === 'Function Words') return '';
    return `
      <div class="report-category">
        <h4>${title}</h4>
        <div class="report-two-col">
          <div class="report-col">
            <div class="report-col-label">Present (${bucket.present.length}/${bucket.total})</div>
            <div class="report-words">
              ${bucket.present.length > 0 ? wordRows(bucket.present, '✓') : '<span class="report-none">None</span>'}
            </div>
          </div>
          <div class="report-col">
            <div class="report-col-label">Absent (${bucket.absent.length}/${bucket.total})</div>
            <div class="report-words">
              ${bucket.absent.length > 0 ? wordRows(bucket.absent, '—') : '<span class="report-none">All present</span>'}
            </div>
          </div>
        </div>
      </div>`;
  };

  const hasFuncs = f.total > 0;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CoreLexicon Clinical Report — ${data.taskName}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 11pt;
      line-height: 1.7;
      color: #1a1a1a;
      background: #fff;
      padding: 40px;
      max-width: 780px;
      margin: 0 auto;
    }
    /* Action buttons */
    .report-actions {
      display: flex;
      gap: 12px;
      margin-bottom: 32px;
      font-family: Arial, sans-serif;
    }
    .report-actions button {
      padding: 10px 20px;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
    }
    .btn-print { background: #1c3557; color: white; }
    .btn-close { background: #eee; color: #333; }
    /* Header */
    .report-title {
      font-size: 22pt;
      font-weight: bold;
      color: #1c3557;
      letter-spacing: -0.5px;
    }
    .report-title .gold { color: #b0913f; }
    .report-subtitle {
      font-size: 13pt;
      color: #555;
      margin-top: 4px;
      margin-bottom: 16px;
    }
    .report-meta {
      font-size: 10pt;
      color: #444;
      margin-bottom: 4px;
    }
    hr { border: none; border-top: 2px solid #c9a84c; margin: 20px 0; }
    hr.thin { border-top-width: 1px; border-color: #ccc; }
    /* Sections */
    h3 {
      font-size: 13pt;
      font-weight: bold;
      color: #1c3557;
      margin-bottom: 10px;
      margin-top: 24px;
      border-bottom: 1px solid #e0d8cc;
      padding-bottom: 4px;
    }
    /* Transcript box */
    .transcript-box {
      background: #f7f5f0;
      border: 1px solid #d8d4c8;
      border-left: 4px solid #c9a84c;
      border-radius: 6px;
      padding: 16px 18px;
      font-family: Georgia, serif;
      font-size: 10.5pt;
      line-height: 1.8;
      color: #1a1a1a;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .transcript-label {
      font-family: Arial, sans-serif;
      font-size: 8.5pt;
      font-weight: bold;
      color: #7a7060;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin-bottom: 8px;
    }
    /* Summary table */
    .summary-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
    }
    .summary-table th {
      font-family: Arial, sans-serif;
      font-size: 9pt;
      text-align: left;
      color: #7a7060;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 6px 10px;
      border-bottom: 1px solid #ddd;
      font-weight: 600;
    }
    .summary-table td {
      padding: 8px 10px;
      border-bottom: 1px solid #eee;
      font-size: 10.5pt;
    }
    .summary-table tr:last-child td { border-bottom: none; }
    .summary-table .row-label { font-weight: bold; color: #1c3557; }
    .summary-table .row-score { font-size: 12pt; font-weight: bold; }
    /* Word analysis */
    h4 {
      font-family: Arial, sans-serif;
      font-size: 10pt;
      font-weight: bold;
      color: #444;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin: 16px 0 8px;
    }
    .report-two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 8px;
    }
    .report-col-label {
      font-family: Arial, sans-serif;
      font-size: 8.5pt;
      color: #888;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 6px;
      font-weight: 600;
    }
    .report-words {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .report-word {
      font-size: 10.5pt;
    }
    .report-none {
      font-size: 10pt;
      color: #aaa;
      font-style: italic;
    }
    .report-category { margin-bottom: 12px; }
    /* Footer */
    .report-footer {
      margin-top: 32px;
      font-family: Arial, sans-serif;
      font-size: 8.5pt;
      color: #999;
      line-height: 1.6;
    }
    /* Print styles */
    @media print {
      @page { margin: 1in; }
      body { padding: 0; max-width: 100%; }
      .report-actions { display: none !important; }
      h3 { font-size: 14pt; }
      .report-title { font-size: 18pt; }
    }
  </style>
</head>
<body>

  <div class="report-actions no-print">
    <button class="btn-print" onclick="window.print()">🖨 Print This Report</button>
    <button class="btn-close" onclick="window.close()">Close</button>
  </div>

  <div class="report-title">
    Core<span class="gold">Lexicon</span>
  </div>
  <div class="report-subtitle">Core Vocabulary Analysis Report</div>
  <div class="report-meta"><strong>Task:</strong> ${data.taskName}</div>
  <div class="report-meta"><strong>Date of Analysis:</strong> ${dateStr}</div>

  <hr />

  <h3>Speech Sample Transcript</h3>
  <div class="transcript-label">Verbatim transcript — reproduced exactly as entered</div>
  <div class="transcript-box">${escapeHtml(state.speechSample)}</div>

  <h3>Core Vocabulary Summary</h3>
  <table class="summary-table">
    <thead>
      <tr>
        <th>Category</th>
        <th>Score</th>
        <th>Percentage</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="row-label">Overall</td>
        <td class="row-score">${overall.present}/${overall.total}</td>
        <td>${pct(overall.present, overall.total)}</td>
      </tr>
      <tr>
        <td class="row-label">Nouns</td>
        <td class="row-score">${n.present.length}/${n.total}</td>
        <td>${pct(n.present.length, n.total)}</td>
      </tr>
      <tr>
        <td class="row-label">Verbs</td>
        <td class="row-score">${v.present.length}/${v.total}</td>
        <td>${pct(v.present.length, v.total)}</td>
      </tr>
      ${hasFuncs ? `<tr>
        <td class="row-label">Function Words</td>
        <td class="row-score">${f.present.length}/${f.total}</td>
        <td>${pct(f.present.length, f.total)}</td>
      </tr>` : ''}
    </tbody>
  </table>

  <h3>Word-by-Word Analysis</h3>
  ${categorySection('Nouns', n, hasFuncs)}
  ${categorySection('Verbs', v, hasFuncs)}
  ${hasFuncs ? categorySection('Function Words', f, hasFuncs) : ''}

  <hr class="thin" />
  <div class="report-footer">
    <strong>Generated by CoreLexicon — Core Vocabulary Analysis Tool</strong><br />
    Date: ${dateStr}<br />
    This report contains no patient identifying information. The speech sample transcript is reproduced verbatim as entered by the clinician.
  </div>

</body>
</html>`;

  const reportWindow = window.open('', '_blank');
  if (!reportWindow) {
    alert('Pop-up blocked. Please allow pop-ups for this site and try again.');
    return;
  }
  reportWindow.document.write(html);
  reportWindow.document.close();
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Scroll compatibility (same fix as ReadWell) ───────────────────────────────
function applyScrollFallback() {
  requestAnimationFrame(() => {
    if (document.documentElement.scrollHeight <= window.innerHeight) return;
    const before = window.scrollY;
    window.scrollBy(0, 1);
    const canScroll = window.scrollY !== before;
    window.scrollBy(0, -1);
    if (!canScroll) {
      document.body.style.overflowY = 'scroll';
      document.documentElement.style.height = 'auto';
    }
  });
}

// ── Boot ───────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (IS_CRIOS) document.body.classList.add('ios-chrome');
  initScreen1();
  initScreen2();
  initScreen3();
  initHomeButton();
  showScreen('screen1');
  applyScrollFallback();
});
