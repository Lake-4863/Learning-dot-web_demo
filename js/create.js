const APIKEY_SESSION_KEY = 'anthropic_api_key';
const API_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-4-5-20251001';

// --- APIキー管理 ---

function getApiKey() {
  return sessionStorage.getItem(APIKEY_SESSION_KEY) || '';
}

function saveApiKey(key) {
  sessionStorage.setItem(APIKEY_SESSION_KEY, key.trim());
}

// --- Claude API呼び出し ---

async function callClaude(system, userPrompt) {
  const key = getApiKey();
  if (!key) throw new Error('APIキーが設定されていません');

  const res = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      system,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `APIエラー: ${res.status}`);
  }

  const data = await res.json();
  return data.content[0].text;
}

// ClaudeのレスポンスからJSONを抽出（```json ブロック対応）
function extractJSON(text) {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = match ? match[1] : text;
  return JSON.parse(raw.trim());
}

// --- ロードマップ生成 ---

async function generateRoadmap(goal, count) {
  const system = `あなたはJavaScript学習アプリの問題設計AIです。
ユーザーの目標に合わせて、段階的に難易度が上がるJavaScript学習ロードマップを設計します。
必ずJSON形式のみで返してください。`;

  const prompt = `目標: ${goal}
作成する問題数: ${count}

上記の目標を達成するための学習ロードマップを${count}個のマイルストーンで設計してください。
最初は基礎的な内容から始め、最終マイルストーンで目標が達成できるよう段階的に設計してください。

以下のJSON形式のみで返してください（前後の説明文は不要）:
{
  "roadmap": [
    {
      "milestone": "マイルストーン名（短く具体的に）",
      "description": "このステップで何を学ぶか・何を作るかの説明",
      "category": "変数|関数|配列|DOM|イベント|オブジェクト|その他"
    }
  ]
}`;

  const text = await callClaude(system, prompt);
  return extractJSON(text);
}

// --- 問題生成 ---

async function generateProblem(milestone, goal, index) {
  const system = `あなたはJavaScript学習アプリの問題作成AIです。
実際にブラウザで実行・採点できるJavaScript学習問題を作成します。
必ずJSON形式のみで返してください。`;

  const prompt = `最終目標: ${goal}
マイルストーン${index + 1}: ${milestone.milestone}
説明: ${milestone.description}
カテゴリ: ${milestone.category}

このマイルストーンに対するJavaScript学習問題を1問作成してください。

ルール:
- 必ず「solve」という名前の関数を定義する問題にする
- testCasesは「solve関数を引数で呼び出して戻り値を確認」する形式にする
- args は配列（solve に渡す引数リスト）、expected は期待する戻り値
- initialCode には function solve の骨格を書く
- solution には実際に動作する完全な解答を書く
- examples は「solve(引数) → 期待値」の形で書く

以下のJSON形式のみで返してください（前後の説明文は不要）:
{
  "title": "問題タイトル",
  "description": "問題文（何をする関数を書くか明確に。Markdown可）",
  "initialCode": "function solve(/* 引数 */) {\\n  // ここにコードを書く\\n}",
  "examples": [
    { "input": "solve(引数)", "output": "期待する出力の文字列表現" }
  ],
  "testCases": [
    { "args": [引数リスト], "expected": 期待値 }
  ],
  "hint": "ヒントのテキスト",
  "solution": "function solve(/* 引数 */) {\\n  // 完全な解答\\n}",
  "explanation": "解説テキスト（なぜこのコードで動くかの説明）"
}`;

  const text = await callClaude(system, prompt);
  return extractJSON(text);
}

// --- プロジェクトステージング ---

function stageProject(name, problemList) {
  localStorage.setItem('lp_staging', JSON.stringify({ name, problemList }));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// --- UI操作 ---

function setProgress(pct, statusText) {
  document.getElementById('progress-bar').style.width = `${pct}%`;
  document.getElementById('progress-status').textContent = statusText;
}

function renderMilestoneItem(milestone, index, status = 'pending') {
  const icon = { pending: '⏳', active: '⚙️', done: '✅', error: '❌' }[status];
  const cls = status === 'done' ? 'milestone-item--done' : status === 'active' ? 'milestone-item--active' : '';
  return `
    <div class="milestone-item ${cls}" id="milestone-${index}">
      <span class="milestone-item__status">${icon}</span>
      <span class="milestone-item__name">${milestone.milestone}</span>
      <span class="milestone-item__category">${milestone.category}</span>
    </div>`;
}

function updateMilestoneStatus(index, status) {
  const el = document.getElementById(`milestone-${index}`);
  if (!el) return;
  const icon = { pending: '⏳', active: '⚙️', done: '✅', error: '❌' }[status];
  el.querySelector('.milestone-item__status').textContent = icon;
  el.className = `milestone-item${status === 'done' ? ' milestone-item--done' : status === 'active' ? ' milestone-item--active' : ''}`;
}

function renderProblemPreview(problem, index) {
  return `
    <div class="problem-preview">
      <div class="problem-preview__header" onclick="togglePreview(${index})">
        <span class="problem-preview__num">${index + 1}</span>
        <span class="problem-preview__title">${problem.title}</span>
        <span class="problem-preview__category">${problem.category || ''}</span>
        <span class="problem-preview__toggle" id="toggle-${index}">▼ 詳細</span>
      </div>
      <div class="problem-preview__body" id="preview-body-${index}">
        <div>
          <div class="preview-field__label">問題文</div>
          <div class="preview-field__value">${problem.description}</div>
        </div>
        <div>
          <div class="preview-field__label">初期コード</div>
          <pre class="preview-field__code">${escapeHTML(problem.initialCode)}</pre>
        </div>
        <div>
          <div class="preview-field__label">ヒント</div>
          <div class="preview-field__value">${problem.hint}</div>
        </div>
        <div>
          <div class="preview-field__label">解答</div>
          <pre class="preview-field__code">${escapeHTML(problem.solution)}</pre>
        </div>
      </div>
    </div>`;
}

function togglePreview(index) {
  const body = document.getElementById(`preview-body-${index}`);
  const toggle = document.getElementById(`toggle-${index}`);
  body.classList.toggle('open');
  toggle.textContent = body.classList.contains('open') ? '▲ 閉じる' : '▼ 詳細';
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function showSection(id) {
  document.getElementById(id).classList.remove('hidden');
}

function hideSection(id) {
  document.getElementById(id).classList.add('hidden');
}

// --- メイン生成フロー ---

let generatedProblems = [];

async function runGeneration() {
  const goal = document.getElementById('goal-input').value.trim();
  if (!goal) {
    alert('学習目標を入力してください');
    return;
  }
  if (!getApiKey()) {
    alert('APIキーを設定してください');
    return;
  }

  const count = parseInt(document.getElementById('count-slider').value, 10);

  // UI初期化
  generatedProblems = [];
  document.getElementById('milestone-list').innerHTML = '';
  document.getElementById('problem-preview-list').innerHTML = '';
  hideSection('result-section');
  showSection('progress-section');
  document.getElementById('generate-btn').disabled = true;

  try {
    // Step1: ロードマップ生成
    setProgress(5, 'ロードマップを生成しています...');
    const { roadmap } = await generateRoadmap(goal, count);

    // マイルストーン一覧を表示
    document.getElementById('milestone-list').innerHTML =
      roadmap.map((m, i) => renderMilestoneItem(m, i, 'pending')).join('');

    // Step2: 各マイルストーンの問題生成
    for (let i = 0; i < roadmap.length; i++) {
      const pct = 10 + Math.round((i / roadmap.length) * 85);
      setProgress(pct, `問題を生成中 (${i + 1} / ${roadmap.length})...`);
      updateMilestoneStatus(i, 'active');

      try {
        const problem = await generateProblem(roadmap[i], goal, i);
        problem.id = generateId();
        problem.category = roadmap[i].category;
        problem.milestone = roadmap[i].milestone;
        generatedProblems.push(problem);
        updateMilestoneStatus(i, 'done');
      } catch (err) {
        console.error(`問題${i + 1}の生成に失敗:`, err);
        updateMilestoneStatus(i, 'error');
      }
    }

    setProgress(100, '生成完了！');

    // 結果を表示
    document.getElementById('problem-preview-list').innerHTML =
      generatedProblems.map((p, i) => renderProblemPreview(p, i)).join('');
    showSection('result-section');

  } catch (err) {
    alert(`エラーが発生しました: ${err.message}`);
    hideSection('progress-section');
  } finally {
    document.getElementById('generate-btn').disabled = false;
  }
}

function saveAndGo() {
  if (generatedProblems.length === 0) return;
  const name = document.getElementById('save-project-name').value.trim()
    || document.getElementById('goal-input').value.trim().slice(0, 40)
    || '新しいプロジェクト';
  stageProject(name, generatedProblems);
  window.location.href = 'index.html';
}

// --- JSONインポート ---

let importedProblems = null;

function validateImportedProblems(data) {
  if (!Array.isArray(data) || data.length === 0) throw new Error('配列が空です');
  data.forEach((p, i) => {
    if (!p.title) throw new Error(`問題${i + 1}: title がありません`);
    if (p.initialCode == null) throw new Error(`問題${i + 1}: initialCode がありません`);
    if (!Array.isArray(p.testCases)) throw new Error(`問題${i + 1}: testCases が配列ではありません`);
  });
}

function initImport() {
  const fileInput = document.getElementById('import-file');
  const filenameEl = document.getElementById('import-filename');
  const importBtn = document.getElementById('import-btn');
  const errorEl = document.getElementById('import-error');

  const nameRow = document.getElementById('import-name-row');
  const projectNameInput = document.getElementById('import-project-name');

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    filenameEl.textContent = file.name;
    errorEl.classList.add('hidden');
    nameRow.classList.add('hidden');
    importedProblems = null;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        validateImportedProblems(data);
        importedProblems = data.map(p => ({ ...p, id: p.id || generateId() }));
        filenameEl.textContent = `${file.name}（${importedProblems.length}問）`;
        // ファイル名をデフォルトのプロジェクト名に
        projectNameInput.value = file.name.replace(/\.json$/i, '');
        nameRow.classList.remove('hidden');
      } catch (err) {
        errorEl.textContent = `読み込みエラー: ${err.message}`;
        errorEl.classList.remove('hidden');
        filenameEl.textContent = file.name + ' — 無効なJSONです';
      }
    };
    reader.readAsText(file);
  });

  importBtn.addEventListener('click', () => {
    if (!importedProblems) return;
    const name = projectNameInput.value.trim() || 'インポートしたプロジェクト';
    stageProject(name, importedProblems);
    window.location.href = 'index.html';
  });
}

// --- イベント登録 ---

document.addEventListener('DOMContentLoaded', () => {
  initImport();
  // APIキー初期化
  const savedKey = getApiKey();
  if (savedKey) {
    document.getElementById('apikey-input').value = '********';
    document.getElementById('apikey-status').classList.remove('hidden');
  }

  document.getElementById('apikey-btn').addEventListener('click', () => {
    const val = document.getElementById('apikey-input').value.trim();
    if (!val || val === '********') return;
    saveApiKey(val);
    document.getElementById('apikey-input').value = '********';
    document.getElementById('apikey-status').classList.remove('hidden');
  });

  // スライダー
  document.getElementById('count-slider').addEventListener('input', (e) => {
    document.getElementById('count-value').textContent = e.target.value;
  });

  // 生成ボタン
  document.getElementById('generate-btn').addEventListener('click', runGeneration);

  // やり直すボタン
  document.getElementById('regenerate-btn').addEventListener('click', () => {
    hideSection('result-section');
    hideSection('progress-section');
  });

  // 保存ボタン
  document.getElementById('save-btn').addEventListener('click', saveAndGo);
});
