'use strict';

/*
 * MEU CONTROLE FINANCEIRO
 * Versão local independente 12.4
 *
 * Armazenamento: IndexedDB
 * Criptografia: AES-GCM 256 bits
 * Derivação de chave: PBKDF2 SHA-256
 *
 * Correções:
 * - Gravação serializada para evitar sobrescrita.
 * - Integridade do cofre local.
 * - Backup baseado nos dados persistidos.
 * - Restauração atômica.
 * - Compatibilidade com backups v1, v2 e v3.
 * - Melhor suporte ao Safari/iPhone.
 * - Exportação informa cancelamento e início do download sem afirmar salvamento não confirmado.
 * - Preservação de settledAt.
 * - Tratamento reforçado de erros.
 * - Funcionamento independente do Supabase.
 */

const DB = 'mcf-db';
const STORE = 'vault';

const PBKDF2_ITERATIONS = 250000;
const BACKUP_MAX_SIZE = 10 * 1024 * 1024;

const CATEGORIES = [
  'Moradia',
  'Alimentação',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Contas',
  'Investimentos',
  'Outros'
];

const DEFAULT_PLAN_PERCENTAGES = {
  'Moradia': 30,
  'Alimentação': 15,
  'Transporte': 10,
  'Saúde': 5,
  'Educação': 5,
  'Lazer': 5,
  'Contas': 10,
  'Investimentos': 15,
  'Outros': 5
};

const $ = id => document.getElementById(id);

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

let key = null;

let records = [];
let deletedIds = [];

let currentUser = null;
let cloudEnabled = false;

let syncTimer = null;
let syncInProgress = false;
let syncRequested = false;

let localRevision = 0;
let syncedRevision = 0;

/*
 * Fila única de gravação.
 * Evita que duas operações simultâneas
 * sobrescrevam uma à outra.
 */
let writeQueue = Promise.resolve();

let goal = 15;
let goalUpdatedAt = 0;

let plan = {
  income: 0,
  percentages: {},
  updatedAt: 0
};

let sessionGeneration = 0;
let editingRecordId = null;

/* UTILITÁRIOS */

function today() {
  const d = new Date();

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function month() {
  return today().slice(0, 7);
}

function money(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

function setStatus(message) {
  if ($('syncStatus')) {
    $('syncStatus').textContent = message;
  }

  if ($('syncInfo')) {
    $('syncInfo').textContent = message;
  }
}

function showMessage(message) {
  if ($('lockMsg')) {
    $('lockMsg').textContent = message;
  }
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    return false;
  }

  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);

  return date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d;
}

function effectiveDate(item) {
  if (!item) return '';

  if (item.status === 'pending') {
    return item.date;
  }

  if (validDate(item.settledAt)) {
    return item.settledAt;
  }

  return item.date;
}

function validGoal(value) {
  return Number.isFinite(value) &&
    value >= 0 &&
    value <= 100;
}

function randomId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return Date.now().toString(36) + '-' +
    crypto.getRandomValues(new Uint32Array(2)).join('-');
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function validByteArray(value, expectedLength = null) {
  return Array.isArray(value) &&
    (expectedLength === null || value.length === expectedLength) &&
    value.every(
      n => Number.isInteger(n) && n >= 0 && n <= 255
    );
}

function validTimestamp(value) {
  return Number.isFinite(Number(value)) &&
    Number(value) >= 0;
}

/* INDEXEDDB */

function openDB() {
  if (!('indexedDB' in window)) {
    return Promise.reject(
      new Error('Este navegador não oferece suporte ao armazenamento local.')
    );
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE);
      }
    };

    request.onsuccess = () => {
      const database = request.result;

      database.onversionchange = () => {
        database.close();
      };

      resolve(database);
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error('Não foi possível abrir o armazenamento local.')
      );
    };

    request.onblocked = () => {
      reject(
        new Error(
          'O armazenamento está ocupado por outra aba. Feche as outras abas do aplicativo.'
        )
      );
    };
  });
}

async function dbGet(name) {
  const db = await openDB();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(name);

      request.onsuccess = () => resolve(request.result);

      request.onerror = () => {
        reject(
          request.error ||
          new Error('Falha na leitura dos dados locais.')
        );
      };

      tx.onabort = () => {
        reject(
          tx.error ||
          new Error('Leitura local cancelada.')
        );
      };
    });
  } finally {
    db.close();
  }
}

async function dbSetMany(values) {
  const db = await openDB();

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);

      for (const [name, value] of Object.entries(values)) {
        store.put(value, name);
      }

      tx.oncomplete = resolve;

      tx.onerror = () => {
        reject(
          tx.error ||
          new Error('Erro na gravação local.')
        );
      };

      tx.onabort = () => {
        reject(
          tx.error ||
          new Error('Gravação local cancelada.')
        );
      };
    });
  } finally {
    db.close();
  }
}

async function dbDeleteMany(names) {
  const db = await openDB();

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);

      names.forEach(name => store.delete(name));

      tx.oncomplete = resolve;

      tx.onerror = () => reject(
        tx.error || new Error('Falha ao excluir dados locais.')
      );

      tx.onabort = () => reject(
        tx.error || new Error('Exclusão local cancelada.')
      );
    });
  } finally {
    db.close();
  }
}

/* CRIPTOGRAFIA */

async function derive(pass, salt) {
  if (
    typeof pass !== 'string' ||
    !pass ||
    !validByteArray(Array.from(salt || []), 16)
  ) {
    throw new Error('Senha ou chave de proteção inválida.');
  }

  if (!crypto.subtle) {
    throw new Error(
      'A criptografia não está disponível. Abra o aplicativo em HTTPS.'
    );
  }

  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(pass),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    material,
    {
      name: 'AES-GCM',
      length: 256
    },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encrypt(data, encryptionKey = key) {
  if (!encryptionKey) {
    throw new Error('Aplicativo bloqueado.');
  }

  const iv = crypto.getRandomValues(
    new Uint8Array(12)
  );

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv
    },
    encryptionKey,
    enc.encode(JSON.stringify(data))
  );

  return {
    iv: Array.from(iv),
    data: Array.from(new Uint8Array(encrypted))
  };
}

async function decrypt(blob, encryptionKey = key) {
  if (
    !encryptionKey ||
    !blob ||
    typeof blob !== 'object' ||
    !validByteArray(blob.iv, 12) ||
    !validByteArray(blob.data) ||
    blob.data.length < 16
  ) {
    throw new Error('Dados criptografados inválidos.');
  }

  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(blob.iv)
    },
    encryptionKey,
    new Uint8Array(blob.data)
  );

  return JSON.parse(dec.decode(plain));
}

function validateMeta(meta) {
  if (
    !meta ||
    typeof meta !== 'object' ||
    !validByteArray(meta.salt, 16)
  ) {
    throw new Error(
      'Metadados do cofre inválidos ou corrompidos.'
    );
  }

  return true;
}

function validateEncryptedPayload(payload) {
  if (
    !payload ||
    ![1, 2, 3].includes(payload.version) ||
    !validByteArray(payload.salt, 16) ||
    !validByteArray(payload.iv, 12) ||
    !validByteArray(payload.data) ||
    payload.data.length < 16
  ) {
    throw new Error(
      'Formato do backup criptografado inválido.'
    );
  }

  return true;
}

/* NORMALIZAÇÃO */

function normalizeRecords(list) {
  if (!Array.isArray(list) || list.length > 100000) {
    throw new Error('Lista de lançamentos inválida.');
  }

  const ids = new Set();

  return list.map(item => {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item)
    ) {
      throw new Error('Lançamento inválido.');
    }

    const value = Number(item.value);
    const date = String(item.date || '');
    const desc = String(item.desc || '').trim();
    const type = item.type;

    if (
      !desc ||
      desc.length > 300 ||
      !Number.isFinite(value) ||
      value <= 0 ||
      !['in', 'out'].includes(type) ||
      !validDate(date)
    ) {
      throw new Error(
        'Existe um lançamento com dados inválidos.'
      );
    }

    const id = String(item.id || randomId());

    if (id.length > 100 || ids.has(id)) {
      throw new Error(
        'Identificadores inválidos ou repetidos.'
      );
    }

    ids.add(id);

    const status = item.status ||
      (type === 'in' ? 'received' : 'paid');

    if (
      !['pending', 'paid', 'received'].includes(status) ||
      (type === 'out' && status === 'received') ||
      (type === 'in' && status === 'paid')
    ) {
      throw new Error('Situação de lançamento inválida.');
    }

    const settledAt = status === 'pending'
      ? null
      : (
        validDate(item.settledAt)
          ? item.settledAt
          : date
      );

    const updatedAt = Number(item.updatedAt || 0);

    if (!validTimestamp(updatedAt)) {
      throw new Error('Data de atualização inválida.');
    }

    return {
      id,
      desc,
      value,
      type,
      category: String(
        item.category || 'Outros'
      ).slice(0, 100),
      date,
      status,
      settledAt,
      updatedAt
    };
  });
}

function normalizePlan(value) {
  const source = value && typeof value === 'object'
    ? value
    : {};

  const updatedAt = Number(source.updatedAt || 0);
  const sourcePercentages = source.percentages &&
    typeof source.percentages === 'object'
      ? source.percentages
      : {};

  const hasExistingDistribution = CATEGORIES.some(category => {
    const n = Number(sourcePercentages[category] ?? 0);
    return Number.isFinite(n) && n > 0;
  });

  const useDefaults =
    (!Number.isFinite(updatedAt) || updatedAt <= 0) &&
    !hasExistingDistribution;

  const percentages = {};

  for (const category of CATEGORIES) {
    const raw = sourcePercentages[category];
    const n = useDefaults
      ? DEFAULT_PLAN_PERCENTAGES[category]
      : Number(raw ?? 0);

    percentages[category] =
      Number.isFinite(n) && n >= 0 && n <= 100
        ? n
        : 0;
  }

  const income = Number(source.income || 0);

  return {
    income:
      Number.isFinite(income) && income >= 0
        ? income
        : 0,
    percentages,
    updatedAt:
      Number.isFinite(updatedAt) && updatedAt >= 0
        ? updatedAt
        : 0
  };
}

function normalizeDeletedIds(list) {
  if (!Array.isArray(list)) return [];

  return [
    ...new Set(
      list.map(String).filter(
        id => id.length > 0 && id.length <= 100
      )
    )
  ].slice(-100000);
}

function validateVaultData(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data)
  ) {
    throw new Error('Conteúdo do cofre inválido.');
  }
    }

  const normalizedRecords = normalizeRecords(
    data.records || []
  );

  const normalizedDeleted = normalizeDeletedIds(
    data.deletedIds || []
  );

  const normalizedGoal = Number(data.goal ?? 15);

  if (!validGoal(normalizedGoal)) {
    throw new Error('Meta de economia inválida.');
  }

  const normalizedGoalUpdatedAt = Number(
    data.goalUpdatedAt || 0
  );

  if (!validTimestamp(normalizedGoalUpdatedAt)) {
    throw new Error('Data da meta inválida.');
  }

  return {
    records: normalizedRecords,
    deletedIds: normalizedDeleted,
    goal: normalizedGoal,
    goalUpdatedAt: normalizedGoalUpdatedAt,
    plan: normalizePlan(data.plan)
  };
}

function mergeRecords(localList, cloudList, tombstones = []) {
  const deleted = new Set(tombstones);
  const map = new Map();

  for (const item of [...localList, ...cloudList]) {
    if (deleted.has(String(item.id))) continue;

    const previous = map.get(String(item.id));

    if (
      !previous ||
      Number(item.updatedAt || 0) >
        Number(previous.updatedAt || 0)
    ) {
      map.set(String(item.id), item);
    }
  }

  return normalizeRecords([...map.values()]);
}

/* COFRE */

function makeVaultData() {
  return validateVaultData({
    records,
    deletedIds,
    goal,
    goalUpdatedAt,
    plan
  });
}

function applyVaultData(data) {
  const validated = validateVaultData(data);

  /*
   * Só modifica o estado depois de validar
   * integralmente o conteúdo.
   */
  records = validated.records;
  deletedIds = validated.deletedIds;
  goal = validated.goal;
  goalUpdatedAt = validated.goalUpdatedAt;
  plan = validated.plan;
}

async function persistLocal() {
  if (!key) {
    throw new Error(
      'Cofre bloqueado. Não foi possível salvar.'
    );
  }

  /*
   * Captura uma fotografia dos dados no momento
   * da solicitação de gravação.
   */
  const snapshot = makeVaultData();
  const encryptionKey = key;

  const operation = writeQueue
    .catch(() => {})
    .then(async () => {
      const encrypted = await encrypt(
        snapshot,
        encryptionKey
      );

      await dbSetMany({
        data: encrypted
      });

      localRevision++;
    });

  writeQueue = operation;

  return operation;
}

async function persistLocalWithMeta(meta, data) {
  validateMeta(meta);

  const snapshot = validateVaultData(data);
  const encryptionKey = key;

  if (!encryptionKey) {
    throw new Error('Cofre bloqueado.');
  }

  const operation = writeQueue
    .catch(() => {})
    .then(async () => {
      const encrypted = await encrypt(
        snapshot,
        encryptionKey
      );

      /*
       * Metadados e conteúdo são gravados
       * na mesma transação.
       */
      await dbSetMany({
        meta,
        data: encrypted
      });

      localRevision++;
    });

  writeQueue = operation;

  return operation;
}

async function localUnlock(pass) {
  const meta = await dbGet('meta');
  const blob = await dbGet('data');

  validateMeta(meta);

  if (!blob) {
    throw new Error(
      'Cofre local incompleto ou inexistente.'
    );
  }

  const localKey = await derive(
    pass,
    meta.salt
  );

  const data = await decrypt(
    blob,
    localKey
  );

  const validated = validateVaultData(data);

  /*
   * O estado e a chave só são liberados
   * depois de validar e descriptografar tudo.
   */
  applyVaultData(validated);

  key = localKey;

  localRevision = 0;
  syncedRevision = 0;

  return meta;
}

async function createLocalVault(pass, userId = null) {
  if (typeof pass !== 'string' || pass.length < 8) {
    throw new Error(
      'A senha precisa ter pelo menos 8 caracteres.'
    );
  }

  const salt = crypto.getRandomValues(
    new Uint8Array(16)
  );

  const newKey = await derive(pass, salt);

  const newMeta = {
    salt: Array.from(salt),
    userId
  };

  const initialData = validateVaultData({
    records: [],
    deletedIds: [],
    goal: 15,
    goalUpdatedAt: Date.now(),
    plan: {}
  });

  const encrypted = await encrypt(
    initialData,
    newKey
  );

  /*
   * Só altera o estado em memória
   * depois da gravação bem-sucedida.
   */
  await dbSetMany({
    meta: newMeta,
    data: encrypted
  });

  key = newKey;

  applyVaultData(initialData);

  localRevision = 0;
  syncedRevision = 0;
}

/* MODO LOCAL */

async function syncNow() {
  setStatus(
    'Modo local: seus dados estão salvos neste aparelho.'
  );
}

function scheduleSync() {
  // Sincronização em nuvem desativada intencionalmente.
}

/* ABERTURA */

async function openApp() {
  if (!$('lock') || !$('app')) {
    throw new Error(
      'Não foi possível localizar os elementos principais do aplicativo.'
    );
  }

  $('lock').classList.add('hidden');
  $('app').classList.remove('hidden');

  if ($('cloudLabel')) {
    $('cloudLabel').textContent =
      'Modo local · dados neste aparelho';
  }

  if ($('date')) $('date').value = today();

  if ($('expenseMonth')) {
    $('expenseMonth').value = month();
  }

  render();
}

/* LOGIN */

async function login() {
  const pass = $('pass')?.value || '';

  if (!pass) {
    throw new Error('Digite sua senha de proteção.');
  }

  await localUnlock(pass);

  sessionGeneration++;

  currentUser = null;
  cloudEnabled = false;

  clearTimeout(syncTimer);

  $('pass').value = '';

  setStatus(
    'Acesso local liberado. Seus dados estão neste aparelho.'
  );

  await openApp();
}

async function signup() {
  const pass = $('pass')?.value || '';

  if (pass.length < 8) {
    throw new Error(
      'Crie uma senha com pelo menos 8 caracteres.'
    );
  }

  const meta = await dbGet('meta');
  const blob = await dbGet('data');

  if (meta || blob) {
    throw new Error(
      'Já existe um cofre neste aparelho. Use Entrar ou restaure um backup.'
    );
  }

  await createLocalVault(pass);

  sessionGeneration++;

  currentUser = null;
  cloudEnabled = false;

  $('pass').value = '';

  setStatus(
    'Acesso local criado. Guarde sua senha e faça backups regulares.'
  );

  await openApp();
}

async function offlineLogin() {
  return login();
}

/* NAVEGAÇÃO */

function showTab(tab) {
  [
    'home',
    'planning',
    'expenses',
    'add',
    'settings'
  ].forEach(name => {
    const element = $(name);

    if (element) {
      element.classList.toggle(
        'hidden',
        name !== tab
      );
    }
  });

  document.querySelectorAll('[data-tab]')
    .forEach(button => {
      button.classList.toggle(
        'active',
        button.dataset.tab === tab
      );
    });

  if (tab === 'planning') renderPlanning();
  if (tab === 'expenses') renderExpenses();
}

window.showTab = showTab;

/* SEGURANÇA HTML */

function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function statusLabel(item) {
  if (item.type === 'in') {
    return item.status === 'received'
      ? 'Recebido'
      : 'A receber';
  }

  return item.status === 'paid'
    ? 'Pago'
    : 'A pagar';
}

function statusClass(item) {
  return item.status === 'pending'
    ? 'pending'
    : 'completed';
}

function formatDate(date) {
  if (!validDate(date)) return '';

  return date.split('-').reverse().join('/');
}

function recordHtml(item, actions = true) {
  const sign = item.type === 'in' ? '+' : '−';

  const toggleLabel = item.status === 'pending'
    ? (
      item.type === 'in'
        ? 'Marcar recebido'
        : 'Marcar paga'
    )
    : (
      item.type === 'in'
        ? 'Voltar para a receber'
        : 'Voltar para pendente'
    );

  const dateDescription = item.status === 'pending'
    ? `Vencimento: ${formatDate(item.date)}`
    : (
      `Lançamento: ${formatDate(item.date)}` +
      (
        effectiveDate(item) !== item.date
          ? ` · ${item.type === 'in' ? 'Recebido em' : 'Pago em'}: ${formatDate(effectiveDate(item))}`
          : ''
      )
    );

  return `
    <article class="record">
      <div class="record-main">

        <div class="record-title">
          ${esc(item.desc)}
        </div>

        <small>
          ${dateDescription}
          · ${esc(item.category)}
        </small>

        <span class="status ${statusClass(item)}">
          ${statusLabel(item)}
        </span>

      </div>

      <div class="record-side">

        <strong class="amount ${item.type}">
          ${sign} ${money(item.value)}
        </strong>

        ${actions ? `
          <div class="record-actions">

            <button class="mini secondary"
              data-action="toggle"
              data-id="${esc(item.id)}">
              ${toggleLabel}
            </button>

            <button class="mini secondary"
              data-action="edit"
              data-id="${esc(item.id)}">
              Editar
            </button>

            <button class="mini danger"
              data-action="delete"
              data-id="${esc(item.id)}">
              Excluir
            </button>

          </div>
        ` : ''}

      </div>
    </article>
  `;
}

/* PAINEL PRINCIPAL */

function render() {
  if (!$('transactions')) return;

  const currentMonth = month();

  const monthly = records.filter(
    item =>
      effectiveDate(item).slice(0, 7) === currentMonth
  );

  const income = monthly
    .filter(
      item =>
        item.type === 'in' &&
        item.status === 'received'
    )
    .reduce((s, i) => s + i.value, 0);

  const expense = monthly
    .filter(
      item =>
        item.type === 'out' &&
        item.status === 'paid'
    )
    .reduce((s, i) => s + i.value, 0);

  const pendingIn = monthly
    .filter(
      item =>
        item.type === 'in' &&
        item.status === 'pending'
    )
    .reduce((s, i) => s + i.value, 0);

  const pendingOut = monthly
    .filter(
      item =>
        item.type === 'out' &&
        item.status === 'pending'
    )
    .reduce((s, i) => s + i.value, 0);

  const saved = income - expense;
  const target = income * goal / 100;

  if ($('monthLabel')) {
    $('monthLabel').textContent =
      new Date().toLocaleDateString(
        'pt-BR',
        {
          month: 'long',
          year: 'numeric'
        }
      );
  }

  if ($('balance')) {
    $('balance').textContent = money(saved);
  }

  if ($('income')) {
    $('income').textContent = money(income);
  }

  if ($('expense')) {
    $('expense').textContent = money(expense);
  }

  if ($('pendingSummary')) {
    $('pendingSummary').textContent =
      `Pendente: ${money(pendingOut)} a pagar · ` +
      `${money(pendingIn)} a receber`;
  }

  if ($('goalText')) {
    $('goalText').textContent =
      `Meta de economia: ${goal}% da renda recebida ` +
      `(${money(target)}). Saldo realizado: ${money(saved)}.`;
  }

  if ($('goalProgress')) {
    $('goalProgress').value = target > 0
      ? Math.max(
        0,
        Math.min(100, saved / target * 100)
      )
      : 0;
  }

  if ($('goalPercent')) {
    $('goalPercent').value = goal;
  }

  const sorted = [...monthly].sort(
    (a, b) =>
      effectiveDate(b).localeCompare(effectiveDate(a))
  );

  $('transactions').innerHTML = sorted.length
    ? sorted.slice(0, 8)
      .map(item => recordHtml(item, false))
      .join('')
    : '<p class="muted">Nenhum lançamento neste mês.</p>';

  renderPlanning();
  renderExpenses();
}

/* PLANEJAMENTO */
);

/* BACKUP */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30000);
}

async function exportBackup() {
  if (!key) {
    throw new Error(
      'Desbloqueie o aplicativo antes de criar um backup.'
    );
  }

  /*
   * Aguarda todas as gravações pendentes.
   */
  await writeQueue;

  /*
   * Lê o conteúdo realmente persistido,
   * em vez de confiar apenas na memória.
   */
  const meta = await dbGet('meta');
  const encryptedData = await dbGet('data');

  validateMeta(meta);

  if (!encryptedData) {
    throw new Error(
      'Não há dados salvos para criar o backup.'
    );
  }

  const data = await decrypt(
    encryptedData,
    key
  );

  const validated = validateVaultData(data);

  const backup = {
    app: 'Meu Controle Financeiro',
    version: 3,
    createdAt: new Date().toISOString(),
    meta: {
      salt: meta.salt,
      userId: meta.userId || null
    },
    payload: await encrypt(validated)
  };

  const blob = new Blob(
    [JSON.stringify(backup)],
    {
      type: 'application/json'
    }
  );

  if (blob.size > BACKUP_MAX_SIZE) {
    throw new Error(
      'O backup ultrapassou o tamanho máximo permitido.'
    );
  }

  const filename =
    `meu-controle-financeiro-backup-${today()}.json`;

  downloadBlob(blob, filename);

  alert(
    'O arquivo de backup foi preparado para download. ' +
    'No iPhone, confira os Downloads ou escolha “Salvar em Arquivos” no menu de compartilhamento.'
  );
}

$('backupBtn').onclick = async () => {
  try {
    await exportBackup();

  } catch (error) {
    alert(
      'Não foi possível criar o backup: ' +
      (error.message || 'erro desconhecido.')
    );
  }
};

/* RESTAURAÇÃO */

async function parseBackupFile(file) {
  if (!file) {
    throw new Error('Nenhum arquivo foi selecionado.');
  }

  if (file.size > BACKUP_MAX_SIZE) {
    throw new Error(
      'O arquivo é maior que o limite permitido.'
    );
  }

  const text = await file.text();

  let backup;

  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error(
      'O arquivo selecionado não contém um backup válido.'
    );
  }

  if (
    !backup ||
    typeof backup !== 'object' ||
    backup.app !== 'Meu Controle Financeiro'
  ) {
    throw new Error(
      'Este arquivo não pertence ao Meu Controle Financeiro.'
    );
  }

  if (![1, 2, 3].includes(Number(backup.version))) {
    throw new Error(
      'A versão deste backup não é compatível.'
    );
  }

  return backup;
}

async function restoreBackup(file, pass) {
  if (!pass || pass.length < 8) {
    throw new Error(
      'Informe a senha utilizada para proteger o backup.'
    );
  }

  const backup = await parseBackupFile(file);

  let restoredData;
  let restoredMeta;

  if (backup.version === 1) {
    if (
      !backup.meta ||
      !backup.payload
    ) {
      throw new Error(
        'Estrutura do backup antigo inválida.'
      );
    }

    validateMeta(backup.meta);

    const backupKey = await derive(
      pass,
      backup.meta.salt
    );

    restoredData = await decrypt(
      backup.payload,
      backupKey
    );

    restoredMeta = {
      salt: backup.meta.salt,
      userId: backup.meta.userId || null
    };

  } else {
    validateEncryptedPayload(backup.payload);

    const backupKey = await derive(
      pass,
      backup.payload.salt
    );

    restoredData = await decrypt(
      {
        iv: backup.payload.iv,
        data: backup.payload.data
      },
      backupKey
    );

    restoredMeta = {
      salt: backup.payload.salt,
      userId: backup.meta?.userId || null
    };
  }

  const validatedData = validateVaultData(
    restoredData
  );

  const restoredKey = await derive(
    pass,
    restoredMeta.salt
  );

  /*
   * Criptografa antes de alterar o cofre atual.
   * Se houver erro, os dados existentes permanecem.
   */
  const encrypted = await encrypt(
    validatedData,
    restoredKey
  );

  await dbSetMany({
    meta: restoredMeta,
    data: encrypted
  });

  key = restoredKey;

  applyVaultData(validatedData);

  localRevision = 0;
  syncedRevision = 0;

  sessionGeneration++;

  currentUser = null;
  cloudEnabled = false;

  clearTimeout(syncTimer);

  await openApp();
}

$('restoreBtn').onclick = () => {
  $('restoreFile').click();
};

$('restoreFile').onchange = async event => {
  const file = event.target.files?.[0];

  if (!file) return;

  const pass = prompt(
    'Digite a senha usada para proteger este backup:'
  );

  if (!pass) {
    event.target.value = '';
    return;
  }

  if (!confirm(
    'A restauração substituirá os dados atuais deste aparelho. Deseja continuar?'
  )) {
    event.target.value = '';
    return;
  }

  try {
    await restoreBackup(file, pass);

    alert(
      'Backup restaurado com sucesso.'
    );

  } catch (error) {
    alert(
      'Não foi possível restaurar o backup: ' +
      (error.message || 'erro desconhecido.')
    );

  } finally {
    event.target.value = '';
  }
};

/* SAIR */

async function logout() {
  if (!confirm(
    'Deseja sair e bloquear o aplicativo?'
  )) return;

  /*
   * Aguarda a fila de gravação antes de bloquear.
   */
  try {
    await writeQueue;
  } catch (error) {
    alert(
      'A última gravação apresentou um erro: ' +
      error.message +
      '\nO aplicativo será bloqueado mesmo assim.'
    );
  }

  sessionGeneration++;

  clearTimeout(syncTimer);

  key = null;

  records = [];
  deletedIds = [];

  currentUser = null;
  cloudEnabled = false;

  goal = 15;
  goalUpdatedAt = 0;

  plan = normalizePlan({});

  editingRecordId = null;

  if ($('pass')) $('pass').value = '';

  if ($('app')) $('app').classList.add('hidden');
  if ($('lock')) $('lock').classList.remove('hidden');

  setStatus(
    'Aplicativo bloqueado. Os dados permanecem salvos neste aparelho.'
  );

  showMessage('');
}

if ($('logoutBtn')) {
  $('logoutBtn').addEventListener(
    'click',
    logout
  );
}

/* CANCELAR EDIÇÃO */

if ($('cancelEditBtn')) {
  $('cancelEditBtn').addEventListener(
    'click',
    () => {
      resetEntryForm();
      showTab('home');
    }
  );
}

/* ATUALIZAÇÃO DA INTERFACE */

document.querySelectorAll('[data-tab]')
  .forEach(button => {
    button.addEventListener('click', () => {
      showTab(button.dataset.tab);
    });
  });

if ($('type')) {
  $('type').addEventListener('change', () => {
    const type = $('type').value;

    if (type === 'in') {
      $('category').value = 'Salário';
    } else if ($('category').value === 'Salário') {
      $('category').value = 'Moradia';
    }
  });
}

/* SERVICE WORKER */

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  if (location.protocol !== 'https:' &&
      location.hostname !== 'localhost') {
    return;
  }

  try {
    await navigator.serviceWorker.register('./sw.js');

  } catch (error) {
    console.warn(
      'Não foi possível registrar o Service Worker:',
      error
    );
  }
}

/* INICIALIZAÇÃO */

async function boot() {
  await registerServiceWorker();

  const meta = await dbGet('meta');
  const blob = await dbGet('data');

  const hasVault = Boolean(meta && blob);

  if ($('createBtn')) {
    $('createBtn').classList.toggle(
      'hidden',
      hasVault
    );
  }

  if ($('loginBtn')) {
    $('loginBtn').classList.toggle(
      'hidden',
      !hasVault
    );
  }

  if ($('offlineBtn')) {
    $('offlineBtn').classList.toggle(
      'hidden',
      !hasVault
    );
  }

  if ($('lock')) $('lock').classList.remove('hidden');
  if ($('app')) $('app').classList.add('hidden');

  if (hasVault) {
    setStatus(
      'Cofre encontrado neste aparelho. Digite sua senha para entrar.'
    );
  } else {
    setStatus(
      'Crie sua senha para começar a usar o aplicativo.'
    );
  }
}

boot().catch(error => {
  console.error('Falha na inicialização:', error);

  showMessage(
    'Não foi possível iniciar o aplicativo: ' +
    (error.message || 'erro desconhecido.')
  );
});

/* TRATAMENTO GLOBAL DE ERROS */

window.addEventListener('unhandledrejection', event => {
  console.error(
    'Erro assíncrono não tratado:',
    event.reason
  );
});

window.addEventListener('error', event => {
  console.error(
    'Erro de execução:',
    event.error || event.message
  );
});
function getMonthlyReceivedIncome(referenceMonth = month()) {
  return records
    .filter(item =>
      item.type === 'in' &&
      item.status === 'received' &&
      effectiveDate(item).slice(0, 7) === referenceMonth
    )
    .reduce((total, item) => total + Number(item.value || 0), 0);
}

function renderPlanning() {
  if (!$('planningList')) return;

  const referenceMonth = month();
  const monthRecords = records.filter(
    item => effectiveDate(item).slice(0, 7) === referenceMonth
  );

  const plannedIncome = getMonthlyReceivedIncome(referenceMonth);
  plan.income = plannedIncome;

  if ($('planIncome')) {
    $('planIncome').value = plannedIncome > 0
      ? plannedIncome.toFixed(2)
      : '';
    $('planIncome').readOnly = true;
    $('planIncome').title =
      'Calculada automaticamente pelas receitas recebidas neste mês.';
  }

  const totalPercent = CATEGORIES.reduce(
    (total, category) =>
      total + Number(plan.percentages[category] || 0),
    0
  );

  if ($('planPercentTotal')) {
    $('planPercentTotal').textContent =
      `Total distribuído: ${totalPercent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
    $('planPercentTotal').classList.toggle(
      'warning-text',
      totalPercent > 100.0001
    );
  }

  $('planningList').innerHTML = CATEGORIES.map(category => {
    const percent = Number(plan.percentages[category] || 0);
    const budget = plannedIncome * percent / 100;

    const spent = monthRecords
      .filter(item =>
        item.type === 'out' &&
        item.category === category &&
        item.status === 'paid'
      )
      .reduce((total, item) => total + item.value, 0);

    const remaining = budget - spent;

    return `
      <div class="plan-row" data-plan-row="${esc(category)}">
        <div class="plan-head">
          <strong>${esc(category)}</strong>
          <span data-plan-budget>${money(budget)}</span>
        </div>

        <div class="plan-inputs">
          <label>Percentual (%)
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              inputmode="decimal"
              data-plan-category="${esc(category)}"
              data-plan-percent
              value="${percent}">
          </label>

          <label>Valor previsto (R$)
            <input
              type="number"
              min="0"
              step="0.01"
              inputmode="decimal"
              data-plan-value="${esc(category)}"
              value="${budget.toFixed(2)}"
              ${plannedIncome <= 0 ? 'disabled' : ''}>
          </label>
        </div>

        <div class="muted plan-detail">
          Gasto realizado: ${money(spent)}<br>
          Disponível: <strong class="${remaining < 0 ? 'negative' : ''}">${money(remaining)}</strong>
        </div>

        <progress max="100" value="${budget > 0 ? Math.min(100, spent / budget * 100) : 0}"></progress>
      </div>
    `;
  }).join('');
}

function updatePlanningTotal() {
  const fields = $('planningList')?.querySelectorAll('[data-plan-percent]') || [];
  const total = Array.from(fields).reduce((sum, field) => {
    const value = field.value.trim() === '' ? 0 : Number(field.value);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

  if ($('planPercentTotal')) {
    $('planPercentTotal').textContent =
      `Total distribuído: ${total.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
    $('planPercentTotal').classList.toggle(
      'warning-text',
      total > 100.0001
    );
  }
}

function handlePlanningInput(event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement)) return;

  const income = getMonthlyReceivedIncome();

  if (field.hasAttribute('data-plan-percent')) {
    const category = field.dataset.planCategory;
    const raw = field.value.trim();
    const percent = raw === '' ? 0 : Number(raw);
    const valueField = $('planningList').querySelector(
      `[data-plan-value="${CSS.escape(category)}"]`
    );
    const budgetLabel = field.closest('.plan-row')?.querySelector('[data-plan-budget]');

    if (valueField && Number.isFinite(percent)) {
      const amount = income * percent / 100;
      valueField.value = amount.toFixed(2);
      if (budgetLabel) budgetLabel.textContent = money(amount);
    }
  } else if (field.hasAttribute('data-plan-value')) {
    const category = field.dataset.planValue;
    const raw = field.value.trim();
    const amount = raw === '' ? 0 : Number(raw);
    const percentField = $('planningList').querySelector(
      `[data-plan-category="${CSS.escape(category)}"]`
    );
    const budgetLabel = field.closest('.plan-row')?.querySelector('[data-plan-budget]');

    if (percentField && Number.isFinite(amount) && income > 0) {
      const percent = amount / income * 100;
      percentField.value = percent.toFixed(2);
      if (budgetLabel) budgetLabel.textContent = money(amount);
    }
  }

  updatePlanningTotal();
}

/* PESQUISA MENSAL */

function renderExpenses() {
  if (!$('expenseList')) return;

  const selectedMonth =
    $('expenseMonth')?.value || month();

  const list = records
    .filter(
      item =>
        item.date.slice(0, 7) === selectedMonth
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date)
    );

  const query = (
    $('expenseSearch')?.value || ''
  ).trim().toLocaleLowerCase('pt-BR');

  const filtered = list.filter(item =>
    !query ||
    item.desc.toLocaleLowerCase('pt-BR').includes(query) ||
    item.category.toLocaleLowerCase('pt-BR').includes(query)
  );

  const toPay = filtered
    .filter(
      i => i.type === 'out' && i.status === 'pending'
    )
    .reduce((s, i) => s + i.value, 0);

  const toReceive = filtered
    .filter(
      i => i.type === 'in' && i.status === 'pending'
    )
    .reduce((s, i) => s + i.value, 0);

  if ($('expenseTotals')) {
    $('expenseTotals').textContent =
      `A pagar: ${money(toPay)} · ` +
      `A receber: ${money(toReceive)}`;
  }

  $('expenseList').innerHTML = filtered.length
    ? filtered.map(item => recordHtml(item, true)).join('')
    : '<p class="muted">Nenhuma conta encontrada neste mês.</p>';
}

/* FORMULÁRIO */

function resetEntryForm() {
  editingRecordId = null;

  if ($('entryTitle')) {
    $('entryTitle').textContent = 'Novo lançamento';
  }

  if ($('saveBtn')) {
    $('saveBtn').textContent = 'Salvar lançamento';
  }

  if ($('desc')) $('desc').value = '';
  if ($('value')) $('value').value = '';
  if ($('date')) $('date').value = today();
  if ($('type')) $('type').value = 'out';
  if ($('category')) $('category').value = 'Moradia';

  if ($('recordStatus')) {
    $('recordStatus').value = 'pending';
  }
}

function editRecord(id) {
  const item = records.find(
    record => record.id === id
  );

  if (!item) return;

  editingRecordId = id;

  $('entryTitle').textContent = 'Editar lançamento';
  $('saveBtn').textContent = 'Salvar alterações';

  $('desc').value = item.desc;
  $('value').value = item.value;
  $('date').value = item.date;
  $('type').value = item.type;
  $('category').value = item.category;
  $('recordStatus').value = item.status;

  showTab('add');
}

/* AÇÕES DOS LANÇAMENTOS */

async function handleRecordAction(event) {
  const button = event.target.closest(
    'button[data-action]'
  );

  if (!button) return;

  const id = button.dataset.id;

  const item = records.find(
    record => record.id === id
  );

  if (!item) return;

  if (button.dataset.action === 'edit') {
    editRecord(id);
    return;
  }

  if (button.dataset.action === 'delete') {
    if (!confirm(
      `Excluir "${item.desc}"? Esta ação não poderá ser desfeita.`
    )) return;

    const oldRecords = records;
    const oldDeletedIds = deletedIds;

    records = records.filter(
      record => record.id !== id
    );

    deletedIds = normalizeDeletedIds([
      ...deletedIds,
      id
    ]);

    try {
      await persistLocal();

      scheduleSync();
      render();

    } catch (error) {
      records = oldRecords;
      deletedIds = oldDeletedIds;

      alert(
        'Não foi possível excluir: ' + error.message
      );
    }

    return;
  }

  if (button.dataset.action === 'toggle') {
    const oldStatus = item.status;
    const oldUpdatedAt = item.updatedAt;
    const oldSettledAt = item.settledAt;

    item.status = item.status === 'pending'
      ? (
        item.type === 'in'
          ? 'received'
          : 'paid'
      )
      : 'pending';

    item.settledAt = item.status === 'pending'
      ? null
      : today();

    item.updatedAt = Date.now();

    try {
      await persistLocal();

      scheduleSync();
      render();

    } catch (error) {
      item.status = oldStatus;
      item.updatedAt = oldUpdatedAt;
      item.settledAt = oldSettledAt;

      alert(
        'Não foi possível atualizar: ' + error.message
      );
    }
  }
}

/* ACESSO */

$('loginBtn').onclick = async () => {
  try {
    showMessage('');
    await login();

  } catch (error) {
    showMessage(
      'Não foi possível entrar: ' +
      (error.message || 'verifique seus dados.')
    );
  }
};

$('createBtn').onclick = async () => {
  try {
    showMessage('');
    await signup();

  } catch (error) {
    showMessage(
      'Não foi possível criar a conta: ' +
      (error.message || 'erro desconhecido.')
    );
  }
};

$('offlineBtn').onclick = async () => {
  try {
    showMessage('');
    await offlineLogin();

  } catch (error) {
    showMessage(
      error.message ||
      'Não foi possível abrir os dados locais.'
    );
  }
};

/* SALVAR LANÇAMENTO */

$('saveBtn').onclick = async () => {
  const desc = $('desc').value.trim();
  const value = Number($('value').value);
  const date = $('date').value || today();
  const type = $('type').value;
  const status = $('recordStatus').value;

  if (!desc || desc.length > 300) {
    return alert(
      'Informe uma descrição válida, com até 300 caracteres.'
    );
  }

  if (!Number.isFinite(value) || value <= 0) {
    return alert('Informe um valor válido.');
  }

  if (!validDate(date)) {
    return alert('Informe uma data válida.');
  }

  if (!['in', 'out'].includes(type)) {
    return alert('Selecione o tipo de lançamento.');
  }

  if (!['pending', 'paid', 'received'].includes(status)) {
    return alert('Selecione uma situação válida.');
  }

  if (
    (type === 'out' && status === 'received') ||
    (type === 'in' && status === 'paid')
  ) {
    return alert(
      'A situação não corresponde ao tipo do lançamento.'
    );
  }

  const oldRecords = records;

  const existing = editingRecordId
    ? records.find(i => i.id === editingRecordId)
    : null;

  let settledAt = null;

  if (status !== 'pending') {
    if (
      existing &&
      existing.status !== 'pending'
    ) {
      settledAt = validDate(existing.settledAt)
        ? existing.settledAt
        : existing.date;
    } else {
      settledAt = today();
    }
  }

  const entry = {
    id: existing ? existing.id : randomId(),
    desc,
    value,
    type,
    category: $('category').value || 'Outros',
    date,
    status,
    settledAt,
    updatedAt: Date.now()
  };

  records = existing
    ? records.map(
      i => i.id === existing.id ? entry : i
    )
    : [...records, entry];

  try {
    await persistLocal();

    scheduleSync();

    resetEntryForm();
    showTab('expenses');

    $('expenseMonth').value = date.slice(0, 7);

    render();

  } catch (error) {
    records = oldRecords;

    alert(
      'Não foi possível salvar: ' +
      (error.message || 'erro no armazenamento local.')
    );
  }
};

/* PLANEJAMENTO */

$('planSave').onclick = async () => {
  const income = getMonthlyReceivedIncome();
  const percentages = {};
  let total = 0;

  for (const category of CATEGORIES) {
    const field = $('planningList')?.querySelector(
      `[data-plan-category="${CSS.escape(category)}"]`
    );
    const raw = field?.value ?? '0';
    const value = raw.trim() === '' ? 0 : Number(raw);

    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return alert(`Percentual inválido em ${category}.`);
    }

    percentages[category] = Number(value.toFixed(2));
    total += value;
  }

  if (total > 100.0001) {
    return alert(
      `A soma das porcentagens é ${total.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%. O total não pode ultrapassar 100%.`
    );
  }

  const oldPlan = plan;
  plan = {
    income,
    percentages,
    updatedAt: Date.now()
  };

  try {
    await persistLocal();
    scheduleSync();
    renderPlanning();
    alert('Planejamento financeiro salvo.');
  } catch (error) {
    plan = oldPlan;
    renderPlanning();
    alert('Não foi possível salvar o planejamento: ' + error.message);
  }
};

/* META DE ECONOMIA */

$('goalSave').onclick = async () => {
  const raw = $('goalPercent').value;
  const value = Number(raw);

  if (
    raw.trim() === '' ||
    !validGoal(value)
  ) {
    return alert(
      'Informe um percentual entre 0 e 100.'
    );
  }

  const oldGoal = goal;
  const oldUpdatedAt = goalUpdatedAt;

  goal = value;
  goalUpdatedAt = Date.now();

  try {
    await persistLocal();

    scheduleSync();
    render();

    alert('Meta de economia salva.');

  } catch (error) {
    goal = oldGoal;
    goalUpdatedAt = oldUpdatedAt;

    $('goalPercent').value = goal;

    alert(
      'Não foi possível salvar a meta: ' + error.message
    );
  }
};

/* EVENTOS */

$('planningList').addEventListener('input', handlePlanningInput);

$('expenseMonth').addEventListener(
  'change',
  renderExpenses
);

$('expenseSearch').addEventListener(
  'input',
  renderExpenses
);

$('expenseList').addEventListener(
  'click',
  handleRecordAction
);

$('transactions').addEventListener(
  'click',
  handleRecordAction
);
);

$('cancelEditBtn').onclick = () => {
  resetEntryForm();
  showTab('expenses');
};

/* EXPORTAÇÃO DE BACKUP */

async function downloadBackup(blob, name) {
  if (!(blob instanceof Blob) || blob.size <= 0) {
    throw new Error('O arquivo de backup está vazio ou inválido.');
  }

  /*
   * No iPhone, abre o compartilhamento nativo.
   * O cancelamento é tratado separadamente: não informa
   * que o arquivo foi salvo quando o usuário fecha a janela.
   */
  if (
    typeof File !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    const file = new File(
      [blob],
      name,
      { type: 'application/json' }
    );

    let canShareFile = false;

    try {
      canShareFile =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });
    } catch (error) {
      canShareFile = false;
    }

    if (canShareFile) {
      try {
        await navigator.share({
          files: [file],
          title: 'Backup Meu Controle Financeiro'
        });

        return 'shared';

      } catch (error) {
        if (error && error.name === 'AbortError') {
          return 'cancelled';
        }

        console.warn(
          '[MCF] Compartilhamento indisponível; tentando download:',
          error
        );
      }
    }
  }

  /*
   * Alternativa para navegadores sem compartilhamento.
   * O clique inicia o download, mas o navegador não informa
   * se o usuário concluiu o salvamento do arquivo.
   */
  if (typeof URL.createObjectURL !== 'function') {
    throw new Error('Este navegador não permite gerar o arquivo de backup.');
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  link.style.display = 'none';

  document.body.appendChild(link);

  try {
    link.click();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw new Error('O navegador não conseguiu iniciar o download do backup.');
  } finally {
    link.remove();
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);

  return 'download-started';
}

$('exportBtn').onclick = async () => {
  const password = prompt(
    'Confirme sua senha de proteção para exportar o backup:'
  );

  if (!password) return;

  try {
    if (!key) {
      throw new Error('Desbloqueie o aplicativo primeiro.');
    }

    const meta = await dbGet('meta');
    const localBlob = await dbGet('data');

    validateMeta(meta);

    if (!localBlob) {
      throw new Error('Cofre local incompleto.');
    }

    /*
     * Confere a senha usando a chave derivada
     * dos metadados do cofre.
     */
    const backupKey = await derive(
      password,
      meta.salt
    );

    /*
     * O backup é montado a partir dos dados
     * efetivamente persistidos no IndexedDB.
     */
    const persistedData = await decrypt(
      localBlob,
      backupKey
    );

    const validatedData = validateVaultData(
      persistedData
    );

    /*
     * Formato 3: conteúdo validado,
     * nova criptografia e IV exclusivo.
     */
    const encrypted = await encrypt(
      validatedData,
      backupKey
    );

    const backupText = JSON.stringify({
      version: 3,
      salt: meta.salt,
      iv: encrypted.iv,
      data: encrypted.data
    });

    const blob = new Blob(
      [backupText],
      { type: 'application/json' }
    );

    if (blob.size > BACKUP_MAX_SIZE) {
      throw new Error(
        'O backup ultrapassa o limite de 10 MiB.'
      );
    }

    const exportResult = await downloadBackup(
      blob,
      `backup-meu-financeiro-${today()}.json`
    );

    if (exportResult === 'cancelled') {
      setStatus('Exportação cancelada. Nenhum salvamento foi confirmado.');
      return;
    }

    if (exportResult === 'shared') {
      setStatus(
        'Compartilhamento concluído. Confira se o arquivo foi salvo no destino escolhido.'
      );
      alert(
        'O menu de compartilhamento foi concluído. Verifique se você salvou o arquivo em Arquivos ou no destino escolhido.'
      );
      return;
    }

    setStatus(
      'Download iniciado. Confira se o arquivo apareceu em Arquivos ou Downloads.'
    );
    alert(
      'O download do backup foi iniciado. Verifique se o arquivo foi efetivamente salvo antes de fechar o aplicativo.'
    );

  } catch (error) {
    alert(
      'Não foi possível exportar o backup: ' +
      (error.message || 'verifique sua senha.')
    );
  }
};

/* RESTAURAÇÃO DE BACKUP */

$('importBtn').onclick = async () => {
  const file = $('backupFile')?.files?.[0];
  const password = $('backupPass')?.value || '';

  if (!file || !password) {
    return alert(
      'Escolha o arquivo e informe a senha do backup.'
    );
  }

  if (file.size <= 0 || file.size > BACKUP_MAX_SIZE) {
    return alert(
      'O arquivo está vazio ou ultrapassa 10 MiB.'
    );
  }

  if (!key) {
    return alert(
      'Desbloqueie o cofre atual antes de restaurar.'
    );
  }

  if (!confirm(
    'A restauração substituirá os lançamentos e o planejamento atuais deste aparelho. Deseja continuar?'
  )) {
    return;
  }

  try {
    /*
     * Aguarda qualquer gravação anterior terminar.
     */
    await writeQueue;

    const oldMeta = await dbGet('meta');
    const oldBlob = await dbGet('data');

    validateMeta(oldMeta);

    if (!oldBlob) {
      throw new Error('Cofre local incompleto.');
    }

    /*
     * Lê o arquivo e verifica o formato.
     */
    const text = await file.text();

    if (text.length > BACKUP_MAX_SIZE) {
      throw new Error('Arquivo de backup muito grande.');
    }

    const backup = JSON.parse(text);

    validateEncryptedPayload(backup);

    /*
     * Descriptografa com a senha do backup.
     */
    const backupKey = await derive(
      password,
      backup.salt
    );

    const imported = await decrypt(
      backup,
      backupKey
    );

    /*
     * Valida todos os dados antes de qualquer alteração.
     */
    const importedData = validateVaultData(imported);

    /*
     * Mantém a chave do cofre atual.
     * Isso permite restaurar backups cuja senha
     * seja diferente da senha atual do aplicativo.
     *
     * Os dados importados são recriptografados
     * com a chave local atual.
     */
    const currentKey = key;

    const encryptedForCurrentVault = await encrypt(
      importedData,
      currentKey
    );

    /*
     * Transação atômica:
     * ou grava os dois elementos, ou não grava nenhum.
     *
     * Não há necessidade de apagar o cofre anterior
     * antes de confirmar a gravação.
     */
    await dbSetMany({
      meta: oldMeta,
      data: encryptedForCurrentVault
    });

    /*
     * Atualiza a memória somente após a gravação.
     */
    applyVaultData(importedData);

    localRevision++;

    $('backupFile').value = '';
    $('backupPass').value = '';

    setStatus('Backup restaurado neste aparelho.');

    render();

    alert(
      'Backup restaurado com sucesso.'
    );

  } catch (error) {
    /*
     * Nenhuma alteração em memória ou no IndexedDB
     * é feita antes da confirmação da transação.
     */
    alert(
      'Não foi possível restaurar o backup: ' +
      (error.message || 'verifique o arquivo e a senha.')
    );
  }
};

/* SINCRONIZAÇÃO */

$('syncBtn').onclick = () => {
  setStatus(
    'Esta versão funciona localmente e não utiliza sincronização em nuvem. Exporte backups criptografados regularmente.'
  );
};

/* SAIR E BLOQUEAR */

async function logout() {
  sessionGeneration++;

  clearTimeout(syncTimer);

  syncRequested = false;

  /*
   * Aguarda gravações já iniciadas.
   */
  try {
    await writeQueue;
  } catch (error) {
    console.error(
      'Erro em gravação anterior ao bloqueio:',
      error
    );
  }

  key = null;

  records = [];
  deletedIds = [];

  goal = 15;
  goalUpdatedAt = 0;

  plan = normalizePlan();

  currentUser = null;
  cloudEnabled = false;
  editingRecordId = null;

  $('app').classList.add('hidden');
  $('lock').classList.remove('hidden');

  $('pass').value = '';

  setStatus(
    'Aplicativo bloqueado. Seus dados locais permanecem criptografados.'
  );

  showMessage(
    'Sessão encerrada com segurança.'
  );
}

$('logoutBtn').onclick = logout;
$('homeLogoutBtn').onclick = logout;

/* SERVICE WORKER */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(
      './sw.js',
      {
        updateViaCache: 'none'
      }
    )
    .then(registration => {
      registration.update().catch(error => {
        console.warn(
          'Não foi possível verificar atualização:',
          error
        );
      });
    })
    .catch(error => {
      console.error(
        'Falha no Service Worker:',
        error
      );
    });
  });
}

/* INICIALIZAÇÃO */

(function boot() {
  try {
    if (!window.isSecureContext) {
      showMessage(
        'O aplicativo precisa ser aberto em uma conexão segura HTTPS.'
      );
    }

    if ($('date')) {
      $('date').value = today();
    }

    if ($('expenseMonth')) {
      $('expenseMonth').value = month();
    }

    resetEntryForm();

  } catch (error) {
    console.error(
      'Falha na inicialização:',
      error
    );

    showMessage(
      'O aplicativo encontrou um erro ao iniciar: ' +
      (error.message || 'erro desconhecido.')
    );
  }
})();

/* TRATAMENTO GLOBAL DE ERROS */

window.addEventListener('error', event => {
  console.error(
    'Erro JavaScript:',
    event.error || event.message
  );

  if (
    $('lock') &&
    !$('lock').classList.contains('hidden')
  ) {
    showMessage(
      'O aplicativo encontrou um erro. Atualize a página e tente novamente.'
    );
  }
});

window.addEventListener(
  'unhandledrejection',
  event => {
    console.error(
      'Falha assíncrona:',
      event.reason
    );

    if (
      $('lock') &&
      !$('lock').classList.contains('hidden')
    ) {
      const reason =
        event.reason && event.reason.message
          ? event.reason.message
          : 'Falha inesperada.';

      showMessage(reason);
    }
  }
);
