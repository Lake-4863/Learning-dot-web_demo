const PROJECTS_KEY = 'lp_projects';
const CURRENT_PROJECT_KEY = 'lp_current';
const APIKEY_SESSION_KEY = 'anthropic_api_key';

let problems = [];
let currentIndex = 0;

let pyodide = null;
let pyodideLoadPromise = null;

// --- プロジェクト管理 ---

function generateProjectId() {
  return 'proj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
}

function loadProjects() {
  try { return JSON.parse(localStorage.getItem(PROJECTS_KEY) || '[]'); }
  catch { return []; }
}

function saveProjects(projects) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}

function getCurrentProjectId() {
  return localStorage.getItem(CURRENT_PROJECT_KEY) || '';
}

function setCurrentProject(id) {
  localStorage.setItem(CURRENT_PROJECT_KEY, id);
}

function createProject(name, problemList) {
  const id = generateProjectId();
  const projects = loadProjects();
  projects.push({ id, name, createdAt: new Date().toISOString().slice(0, 10) });
  saveProjects(projects);
  localStorage.setItem(`lp_problems_${id}`, JSON.stringify(problemList));
  setCurrentProject(id);
  return id;
}

function deleteProject(id) {
  const projects = loadProjects().filter(p => p.id !== id);
  saveProjects(projects);
  ['problems', 'cleared', 'codes', 'index'].forEach(k => {
    localStorage.removeItem(`lp_${k}_${id}`);
  });
  if (getCurrentProjectId() === id) {
    setCurrentProject(projects.length > 0 ? projects[0].id : '');
  }
}

// --- ストレージ（プロジェクト別） ---

function loadProblems() {
  const id = getCurrentProjectId();
  if (!id) return [];
  try { return JSON.parse(localStorage.getItem(`lp_problems_${id}`) || '[]'); }
  catch { return []; }
}

function loadCleared() {
  const id = getCurrentProjectId();
  if (!id) return new Set();
  try { return new Set(JSON.parse(localStorage.getItem(`lp_cleared_${id}`) || '[]')); }
  catch { return new Set(); }
}

function saveCleared(clearedSet) {
  const id = getCurrentProjectId();
  if (id) localStorage.setItem(`lp_cleared_${id}`, JSON.stringify([...clearedSet]));
}

function loadCodes() {
  const id = getCurrentProjectId();
  if (!id) return {};
  try { return JSON.parse(localStorage.getItem(`lp_codes_${id}`) || '{}'); }
  catch { return {}; }
}

function saveCodes(codes) {
  const id = getCurrentProjectId();
  if (id) localStorage.setItem(`lp_codes_${id}`, JSON.stringify(codes));
}

function saveCurrentCode() {
  if (!problems.length) return;
  const problem = problems[currentIndex];
  const code = document.getElementById('code-editor').value;
  const codes = loadCodes();
  codes[problem.id] = code;
  saveCodes(codes);
}

function loadCurrentIndex() {
  const id = getCurrentProjectId();
  if (!id) return 0;
  try {
    const v = parseInt(localStorage.getItem(`lp_index_${id}`), 10);
    return isNaN(v) ? 0 : v;
  } catch { return 0; }
}

function saveCurrentIndex(index) {
  const id = getCurrentProjectId();
  if (id) localStorage.setItem(`lp_index_${id}`, String(index));
}

// --- Pyodide ---

async function loadPyodideRuntime() {
  if (pyodide) return pyodide;
  if (pyodideLoadPromise) return pyodideLoadPromise;
  pyodideLoadPromise = (async () => {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    pyodide = await globalThis.loadPyodide();
    return pyodide;
  })();
  return pyodideLoadPromise;
}

// --- 言語別UI ---

function applyLanguageUI(lang) {
  const runBtn = document.getElementById('run-btn');
  const manualClearBtn = document.getElementById('manual-clear-btn');
  const htmlPreviewArea = document.getElementById('html-preview-area');
  const resultArea = document.getElementById('result-area');
  const codeSectionLabel = document.getElementById('code-section-label');

  document.getElementById('html-preview').srcdoc = '';

  if (lang === 'python') {
    runBtn.textContent = '実行 (Python)';
    runBtn.classList.remove('hidden');
    manualClearBtn.classList.add('hidden');
    htmlPreviewArea.classList.add('hidden');
    resultArea.classList.remove('hidden');
    codeSectionLabel.textContent = 'コードを書く';
  } else if (lang === 'html') {
    runBtn.textContent = 'プレビュー';
    runBtn.classList.remove('hidden');
    manualClearBtn.classList.remove('hidden');
    htmlPreviewArea.classList.remove('hidden');
    resultArea.classList.add('hidden');
    codeSectionLabel.textContent = 'コードを書く';
  } else if (lang === 'javascript') {
    runBtn.textContent = '実行';
    runBtn.classList.remove('hidden');
    manualClearBtn.classList.add('hidden');
    htmlPreviewArea.classList.add('hidden');
    resultArea.classList.remove('hidden');
    codeSectionLabel.textContent = 'コードを書く';
  } else {
    runBtn.classList.add('hidden');
    manualClearBtn.classList.remove('hidden');
    htmlPreviewArea.classList.add('hidden');
    resultArea.classList.add('hidden');
    codeSectionLabel.textContent = '解答を書く';
  }
}

// --- 問題描画 ---

function renderProblem(problem, index) {
  document.getElementById('problem-category').textContent = problem.category || 'JS';
  document.getElementById('problem-id').textContent = `#${String(index + 1).padStart(3, '0')}`;
  document.getElementById('problem-title').textContent = problem.title;

  const lessonNoteArea = document.getElementById('lesson-note-area');
  const lessonNoteText = document.getElementById('lesson-note-text');
  if (problem.lessonNote) {
    lessonNoteText.textContent = problem.lessonNote;
    lessonNoteArea.classList.remove('hidden');
  } else {
    lessonNoteArea.classList.add('hidden');
  }

  document.getElementById('problem-description').textContent = problem.description;

  const examplesList = document.getElementById('examples-list');
  if (problem.examples && problem.examples.length > 0) {
    examplesList.innerHTML = problem.examples.map(ex => `
      <div class="example">
        <span class="example__label">入力</span>
        <code class="example__code">${escapeHTML(String(ex.input))}</code>
        <span class="example__arrow">→</span>
        <span class="example__label">出力</span>
        <code class="example__code">${escapeHTML(String(ex.output))}</code>
      </div>`).join('');
  } else {
    examplesList.innerHTML = '<p style="color:var(--text-muted);font-size:13px;">入出力例なし</p>';
  }

  const codes = loadCodes();
  document.getElementById('code-editor').value = codes[problem.id] ?? problem.initialCode ?? '';

  const resultEl = document.getElementById('result');
  resultEl.className = 'result result--idle';
  resultEl.textContent = 'コードを実行すると結果が表示されます';

  document.getElementById('hint-text').textContent = problem.hint || '';
  document.getElementById('answer-code').textContent = problem.solution || '';
  document.getElementById('explain-text').textContent = problem.explanation || '';
  document.getElementById('hint-area').classList.add('hidden');
  document.getElementById('answer-area').classList.add('hidden');
  document.getElementById('explain-area').classList.add('hidden');

  // ナビゲーション
  document.getElementById('nav-current').textContent = index + 1;
  document.getElementById('nav-total').textContent = problems.length;
  document.getElementById('nav-prev').disabled = index === 0;
  document.getElementById('nav-next').disabled = index === problems.length - 1;
  document.getElementById('problem-select').value = index;

  // クリアバッジ
  const cleared = loadCleared();
  document.getElementById('clear-badge').classList.toggle('hidden', !cleared.has(problem.id));

  applyLanguageUI((problem.language || 'javascript').toLowerCase());
  updateProgressText();
}

function updateProgressText() {
  const cleared = loadCleared();
  const count = problems.filter(p => cleared.has(p.id)).length;
  document.getElementById('progress-text').textContent = `${count} / ${problems.length} 問クリア`;
}

function buildProblemSelect() {
  const sel = document.getElementById('problem-select');
  sel.innerHTML = problems.map((p, i) => {
    const cleared = loadCleared();
    const mark = cleared.has(p.id) ? '✓ ' : '';
    return `<option value="${i}">${mark}${String(i + 1).padStart(2, '0')}. ${p.title}</option>`;
  }).join('');
}

function renderProjectDropdown() {
  const projects = loadProjects();
  const currentId = getCurrentProjectId();
  const sel = document.getElementById('project-dropdown');
  const delBtn = document.getElementById('delete-project-btn');

  sel.innerHTML = projects.length === 0
    ? '<option value="">プロジェクトなし</option>'
    : projects.map(p =>
        `<option value="${p.id}"${p.id === currentId ? ' selected' : ''}>${escapeHTML(p.name)}</option>`
      ).join('');

  delBtn.disabled = projects.length === 0;
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// --- ナビゲーション ---

function goTo(index) {
  if (index < 0 || index >= problems.length) return;
  saveCurrentCode();
  currentIndex = index;
  saveCurrentIndex(index);
  renderProblem(problems[currentIndex], currentIndex);
}

// --- トグルボタン ---

function setupToggle(btnId, areaId) {
  document.getElementById(btnId).addEventListener('click', () => {
    document.getElementById(areaId).classList.toggle('hidden');
  });
}

// --- 空状態 ---

function showEmptyState() {
  document.getElementById('problem-pane').innerHTML = `
    <div class="empty-state">
      <p class="empty-state__text">プロジェクトがありません</p>
      <a href="create.html" class="btn btn--accent">プロジェクトを作成する</a>
    </div>`;
}

// --- コード実行（Web Worker） ---

const WORKER_CODE = `
  function deepEqual(a, b) {
    if (a === b) return true;
    if (a === null || b === null) return false;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      return a.every((v, i) => deepEqual(v, b[i]));
    }
    if (typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a).sort();
      const kb = Object.keys(b).sort();
      if (ka.join() !== kb.join()) return false;
      return ka.every(k => deepEqual(a[k], b[k]));
    }
    return false;
  }

  self.onmessage = function(e) {
    const { code, testCases } = e.data;
    try {
      const solve = new Function(code + '\\nreturn solve;')();
      const results = testCases.map((tc, i) => {
        try {
          const actual = solve(...tc.args);
          const passed = deepEqual(actual, tc.expected);
          return { index: i, passed, actual, expected: tc.expected };
        } catch(err) {
          return { index: i, passed: false, actual: null, expected: tc.expected, error: err.message };
        }
      });
      self.postMessage({ ok: true, results });
    } catch(err) {
      self.postMessage({ ok: false, error: err.message });
    }
  };
`;

function runCode(code, testCases, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const blob = new Blob([WORKER_CODE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);

    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ok: false, error: 'タイムアウト（2秒）: 無限ループの可能性があります' });
    }, timeoutMs);

    worker.onmessage = (e) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(e.data);
    };

    worker.onerror = (e) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ ok: false, error: e.message });
    };

    worker.postMessage({ code, testCases });
  });
}

function formatValue(v) {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (typeof v === 'string') return `"${v}"`;
  return JSON.stringify(v);
}

function renderResults(data, problem) {
  const resultEl = document.getElementById('result');

  if (!data.ok) {
    resultEl.className = 'result result--error';
    resultEl.textContent = `エラー: ${data.error}`;
    return;
  }

  const total = data.results.length;
  const passed = data.results.filter(r => r.passed).length;
  const allPassed = passed === total;

  const rows = data.results.map((r, i) => {
    const icon = r.passed ? '✅' : '❌';
    const argsStr = r.expected !== undefined
      ? `solve(${problems[currentIndex].testCases[i].args.map(formatValue).join(', ')})`
      : `テスト${i + 1}`;
    if (r.passed) {
      return `${icon} ${escapeHTML(argsStr)} → ${escapeHTML(formatValue(r.actual))}`;
    }
    if (r.error) {
      return `${icon} ${escapeHTML(argsStr)}\n   エラー: ${escapeHTML(r.error)}`;
    }
    return `${icon} ${escapeHTML(argsStr)}\n   期待値: ${escapeHTML(formatValue(r.expected))}\n   実際値: ${escapeHTML(formatValue(r.actual))}`;
  }).join('\n\n');

  if (allPassed) {
    resultEl.className = 'result result--pass';
    resultEl.innerHTML = `✅ 全テスト通過！クリア！（${passed} / ${total}）\n\n${rows}`;

    const cleared = loadCleared();
    cleared.add(problems[currentIndex].id);
    saveCleared(cleared);
    document.getElementById('clear-badge').classList.remove('hidden');
    buildProblemSelect();
    updateProgressText();
  } else {
    resultEl.className = 'result result--fail';
    resultEl.innerHTML = `❌ ${passed} / ${total} テスト通過\n\n${rows}`;
  }
}

async function handleRunJS() {
  const code = document.getElementById('code-editor').value;
  const problem = problems[currentIndex];
  const resultEl = document.getElementById('result');

  if (!code.trim()) {
    resultEl.className = 'result result--idle';
    resultEl.textContent = 'コードを書いてから実行してください';
    return;
  }

  resultEl.className = 'result result--idle';
  resultEl.textContent = '⚙️ 実行中...';
  document.getElementById('run-btn').disabled = true;

  const data = await runCode(code, problem.testCases || []);
  renderResults(data, problem);
  document.getElementById('run-btn').disabled = false;
}

async function handleRunPython() {
  const code = document.getElementById('code-editor').value;
  const problem = problems[currentIndex];
  const resultEl = document.getElementById('result');

  if (!code.trim()) {
    resultEl.className = 'result result--idle';
    resultEl.textContent = 'コードを書いてから実行してください';
    return;
  }

  resultEl.className = 'result result--idle';
  resultEl.textContent = '⚙️ Python 読み込み中...';
  document.getElementById('run-btn').disabled = true;

  try {
    const py = await loadPyodideRuntime();
    resultEl.textContent = '⚙️ 実行中...';

    const testCases = problem.testCases || [];

    if (testCases.length === 0) {
      py.globals.set('_user_code', code);
      const resultJson = await py.runPythonAsync(
`import sys, io, json
_old = sys.stdout
sys.stdout = io.StringIO()
try:
    exec(_user_code)
    _out = sys.stdout.getvalue()
except Exception as _e:
    _out = f"エラー: {_e}"
finally:
    sys.stdout = _old
json.dumps({'output': _out})`
      );
      const parsed = JSON.parse(resultJson);
      resultEl.className = 'result result--idle';
      resultEl.textContent = parsed.output || '(出力なし)';
    } else {
      py.globals.set('_user_code', code);
      py.globals.set('_tc_json', JSON.stringify(testCases));
      const resultJson = await py.runPythonAsync(
`import json, sys, io
sys.stdout = io.StringIO()
test_cases = json.loads(_tc_json)
exec(_user_code, globals())
results = []
for i, tc in enumerate(test_cases):
    try:
        actual = globals()['solve'](*tc['args'])
        try:
            actual_s = json.loads(json.dumps(actual, default=str))
        except Exception:
            actual_s = str(actual)
        passed = actual_s == tc['expected']
        results.append({'index': i, 'passed': bool(passed), 'actual': actual_s, 'expected': tc['expected']})
    except Exception as e:
        results.append({'index': i, 'passed': False, 'error': str(e), 'expected': tc['expected']})
json.dumps(results, ensure_ascii=False)`
      );
      renderResults({ ok: true, results: JSON.parse(resultJson) }, problem);
    }
  } catch (e) {
    const resultEl2 = document.getElementById('result');
    resultEl2.className = 'result result--error';
    resultEl2.textContent = `エラー: ${e.message}`;
  }

  document.getElementById('run-btn').disabled = false;
}

function handleRunHTML() {
  const code = document.getElementById('code-editor').value;
  document.getElementById('html-preview').srcdoc = code;
}

async function handleRun() {
  const lang = (problems[currentIndex].language || 'javascript').toLowerCase();
  if (lang === 'python') {
    await handleRunPython();
  } else if (lang === 'html') {
    handleRunHTML();
  } else {
    await handleRunJS();
  }
}

// --- 右ペイン タブ切り替え ---

function setupRightPaneTabs() {
  const tabs = document.querySelectorAll('.pane-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetId = tab.dataset.target;
      tabs.forEach(t => t.classList.remove('pane-tab--active'));
      tab.classList.add('pane-tab--active');
      document.querySelectorAll('.pane-panel').forEach(panel => {
        panel.classList.toggle('hidden', panel.id !== targetId);
      });
    });
  });
}

// --- 右ペイン 折りたたみ ---

function setupRightPaneToggle() {
  const main = document.querySelector('.main');
  const pane = document.getElementById('right-pane');

  document.getElementById('collapse-pane-btn').addEventListener('click', () => {
    main.classList.add('main--collapsed');
    pane.classList.add('pane--collapsed');
  });

  document.getElementById('expand-pane-btn').addEventListener('click', () => {
    main.classList.remove('main--collapsed');
    pane.classList.remove('pane--collapsed');
  });
}

// --- メモ ---

const MEMO_KEY = 'lp_memo';

function initMemo() {
  const editor = document.getElementById('memo-editor');
  editor.value = localStorage.getItem(MEMO_KEY) || '';

  let memoTimer = null;
  editor.addEventListener('input', () => {
    clearTimeout(memoTimer);
    memoTimer = setTimeout(() => {
      localStorage.setItem(MEMO_KEY, editor.value);
    }, 500);
  });
}

// --- APIキー（チャット用） ---

function getApiKey() {
  return sessionStorage.getItem(APIKEY_SESSION_KEY) || '';
}

function saveApiKey(key) {
  sessionStorage.setItem(APIKEY_SESSION_KEY, key.trim());
}

function initApiKey() {
  const input = document.getElementById('api-key-input');
  const btn = document.getElementById('set-key-btn');

  if (getApiKey()) {
    input.value = '********';
  }

  btn.addEventListener('click', () => {
    const val = input.value.trim();
    if (!val || val === '********') return;
    saveApiKey(val);
    input.value = '********';
  });
}

// --- 初期化 ---

document.addEventListener('DOMContentLoaded', () => {
  // create.html からのステージングデータを処理
  const staged = localStorage.getItem('lp_staging');
  if (staged) {
    localStorage.removeItem('lp_staging');
    try {
      const { name, problemList } = JSON.parse(staged);
      createProject(name, problemList);
    } catch {}
  }

  // カレントプロジェクトが未設定なら先頭を選択
  const allProjects = loadProjects();
  if (allProjects.length > 0 && !getCurrentProjectId()) {
    setCurrentProject(allProjects[0].id);
  }

  problems = loadProblems();
  renderProjectDropdown();

  // プロジェクト切り替え・削除は常にリスナーを張る
  document.getElementById('project-dropdown').addEventListener('change', (e) => {
    if (!e.target.value) return;
    saveCurrentCode();
    setCurrentProject(e.target.value);
    location.reload();
  });

  document.getElementById('delete-project-btn').addEventListener('click', () => {
    const id = getCurrentProjectId();
    const proj = loadProjects().find(p => p.id === id);
    if (!proj || !confirm(`「${proj.name}」を削除しますか？\nこの操作は取り消せません。`)) return;
    deleteProject(id);
    location.reload();
  });

  setupRightPaneTabs();
  setupRightPaneToggle();
  initMemo();

  if (problems.length === 0) {
    showEmptyState();
    initApiKey();
    return;
  }

  buildProblemSelect();
  currentIndex = Math.min(loadCurrentIndex(), problems.length - 1);
  renderProblem(problems[currentIndex], currentIndex);

  document.getElementById('nav-prev').addEventListener('click', () => goTo(currentIndex - 1));
  document.getElementById('nav-next').addEventListener('click', () => goTo(currentIndex + 1));
  document.getElementById('problem-select').addEventListener('change', (e) => {
    goTo(parseInt(e.target.value, 10));
  });

  setupToggle('hint-btn', 'hint-area');
  setupToggle('answer-btn', 'answer-area');
  setupToggle('explain-btn', 'explain-area');

  document.getElementById('run-btn').addEventListener('click', handleRun);

  document.getElementById('manual-clear-btn').addEventListener('click', () => {
    const cleared = loadCleared();
    cleared.add(problems[currentIndex].id);
    saveCleared(cleared);
    document.getElementById('clear-badge').classList.remove('hidden');
    buildProblemSelect();
    updateProgressText();
  });

  let autoSaveTimer = null;
  document.getElementById('code-editor').addEventListener('input', () => {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(saveCurrentCode, 1000);
  });

  initApiKey();
});
