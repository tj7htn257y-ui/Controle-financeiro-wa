
'use strict';

/* Meu Controle Financeiro — versão local independente 12.7
   IndexedDB + AES-GCM + PBKDF2.
   Sem Supabase e sem sincronização em nuvem.
*/

const DB_NAME = 'mcf-db';
const STORE_NAME = 'vault';
const PBKDF2_ITERATIONS = 250000;
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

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

const DEFAULT_PERCENTAGES = {
  'Moradia':30,
  'Alimentação':15,
  'Transporte':10,
  'Saúde':5,
  'Educação':5,
  'Lazer':5,
  'Contas':10,
  'Investimentos':15,
  'Outros':5
};

const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

let cryptoKey = null;
let records = [];
let deletedIds = [];
let goalPercent = 15;
let goalUpdatedAt = 0;

let plan = {
  income: 0,
  percentages: { ...DEFAULT_PERCENTAGES },
  updatedAt: 0
};

let editingId = null;
let writeQueue = Promise.resolve();

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function currentMonth() {
  return today().slice(0,7);
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [y,m,d] = value.split('-').map(Number);
  const dt = new Date(y,m-1,d);
  return dt.getFullYear()===y && dt.getMonth()===m-1 && dt.getDate()===d;
}

function money(value) {
  return Number(value || 0).toLocaleString('pt-BR',{
    style:'currency',
    currency:'BRL'
  });
}

function dateBR(value) {
  return validDate(value) ? value.split('-').reverse().join('/') : '';
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    '"':'&quot;',
    "'":'&#39;'
  }[c]));
}

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')}`;
}

function setStatus(message) {
  if ($('syncStatus')) $('syncStatus').textContent = message;
  if ($('syncInfo')) $('syncInfo').textContent = message;
}

function showMessage(message) {
  if ($('lockMsg')) $('lockMsg').textContent = message;
}

function isByteArray(value, length) {
  return Array.isArray(value) &&
    (length == null || value.length === length) &&
    value.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
}

function effectiveDate(item) {
  if (item.status === 'pending') return item.date;
  return validDate(item.settledAt) ? item.settledAt : item.date;
}

/* INDEXEDDB */

function openDB() {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('Este navegador não oferece armazenamento local.'));
  }

  return new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME,1);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => reject(
      request.error || new Error('Não foi possível abrir o banco local.')
    );

    request.onblocked = () => reject(
      new Error('Feche outras abas do aplicativo e tente novamente.')
    );
  });
}

async function dbGet(name) {
  const db = await openDB();

  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE_NAME,'readonly');
      const req = tx.objectStore(STORE_NAME).get(name);

      req.onsuccess = () => resolve(req.result);

      req.onerror = () => reject(
        req.error || new Error('Falha na leitura local.')
      );

      tx.onabort = () => reject(
        tx.error || new Error('Leitura local cancelada.')
      );
    });
  } finally {
    db.close();
  }
}

async function dbSetMany(values) {
  const db = await openDB();

  try {
    await new Promise((resolve,reject) => {
      const tx = db.transaction(STORE_NAME,'readwrite');
      const store = tx.objectStore(STORE_NAME);

      Object.entries(values).forEach(([name,value]) => {
        store.put(value,name);
      });

      tx.oncomplete = resolve;

      tx.onerror = () => reject(
        tx.error || new Error('Falha ao gravar no aparelho.')
      );

      tx.onabort = () => reject(
        tx.error || new Error('Gravação local cancelada.')
      );
    });
  } finally {
    db.close();
  }
}

/* CRIPTOGRAFIA */

async function deriveKey(password,salt) {
  if (typeof password !== 'string' || !password || !isByteArray(salt,16)) {
    throw new Error('Senha ou salt inválido.');
  }

  if (!crypto.subtle) {
    throw new Error('Criptografia indisponível. Abra o aplicativo pelo endereço HTTPS.');
  }

  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name:'PBKDF2',
      salt:new Uint8Array(salt),
      iterations:PBKDF2_ITERATIONS,
      hash:'SHA-256'
    },
    material,
    {
      name:'AES-GCM',
      length:256
    },
    false,
    ['encrypt','decrypt']
  );
}

async function encryptData(data,key=cryptoKey) {
  if (!key) throw new Error('O aplicativo está bloqueado.');

  const iv = crypto.getRandomValues(new Uint8Array(12));

  const cipher = await crypto.subtle.encrypt(
    {name:'AES-GCM',iv},
    key,
    encoder.encode(JSON.stringify(data))
  );

  return {
    iv:Array.from(iv),
    data:Array.from(new Uint8Array(cipher))
  };
}

async function decryptData(blob,key=cryptoKey) {
  if (!key || !blob || !isByteArray(blob.iv,12) ||
      !isByteArray(blob.data) || blob.data.length < 16) {
    throw new Error('Dados criptografados inválidos.');
  }

  const plain = await crypto.subtle.decrypt(
    {
      name:'AES-GCM',
      iv:new Uint8Array(blob.iv)
    },
    key,
    new Uint8Array(blob.data)
  );

  return JSON.parse(decoder.decode(plain));
}

/* VALIDAÇÃO E NORMALIZAÇÃO */

function normalizeRecords(list) {
  if (!Array.isArray(list) || list.length > 100000) {
    throw new Error('Lista de lançamentos inválida.');
  }

  const seen = new Set();

  return list.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Lançamento inválido.');
    }

    const desc = String(item.desc || '').trim();
    const value = Number(item.value);
    const date = String(item.date || '');
    const type = item.type;
    const status = item.status || (type === 'in' ? 'received' : 'paid');
    const id = String(item.id || randomId());

    if (!desc || desc.length > 300 ||
        !Number.isFinite(value) || value <= 0 ||
        !validDate(date) || !['in','out'].includes(type)) {
      throw new Error('Existe um lançamento com dados inválidos.');
    }

    if (!['pending','paid','received'].includes(status) ||
        (type==='out' && status==='received') ||
        (type==='in' && status==='paid')) {
      throw new Error('Situação incompatível com o lançamento.');
    }

    if (!id || id.length > 100 || seen.has(id)) {
      throw new Error('Identificadores de lançamentos inválidos ou repetidos.');
    }

    seen.add(id);

    const settledAt = status === 'pending'
      ? null
      : (validDate(item.settledAt) ? item.settledAt : date);

    const updatedAt = Number(item.updatedAt || 0);

    if (!Number.isFinite(updatedAt) || updatedAt < 0) {
      throw new Error('Data de atualização inválida.');
    }

    return {
      id,
      desc,
      value,
      type,
      category:String(item.category || 'Outros').slice(0,100),
      date,
      status,
      settledAt,
      updatedAt
    };
  });
}

function normalizePlan(source) {
  source = source && typeof source === 'object' ? source : {};

  const sourcePercentages =
    source.percentages && typeof source.percentages === 'object'
      ? source.percentages
      : {};

  const hasSaved =
    Number(source.updatedAt || 0) > 0 ||
    CATEGORIES.some(c =>
      Object.prototype.hasOwnProperty.call(sourcePercentages,c)
    );

  const percentages = {};

  CATEGORIES.forEach(category => {
    const raw = hasSaved
      ? Number(sourcePercentages[category] ?? 0)
      : DEFAULT_PERCENTAGES[category];

    percentages[category] =
      Number.isFinite(raw) && raw >= 0 && raw <= 100
        ? raw
        : 0;
  });

  const income = Number(source.income || 0);
  const updatedAt = Number(source.updatedAt || 0);

  return {
    income:Number.isFinite(income)&&income>=0?income:0,
    percentages,
    updatedAt:Number.isFinite(updatedAt)&&updatedAt>=0?updatedAt:0
  };
}

function normalizeVault(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Conteúdo do cofre inválido.');
  }

  const records = normalizeRecords(data.records || []);

  const deletedIds = Array.isArray(data.deletedIds)
    ? [...new Set(data.deletedIds.map(String).filter(x=>x && x.length<=100))].slice(-100000)
    : [];

  const goal = Number(data.goal ?? 15);
  const goalUpdatedAt = Number(data.goalUpdatedAt || 0);

  if (!Number.isFinite(goal) || goal < 0 || goal > 100) {
    throw new Error('Meta de economia inválida.');
  }

  if (!Number.isFinite(goalUpdatedAt) || goalUpdatedAt < 0) {
    throw new Error('Data da meta inválida.');
  }

  return {
    records,
    deletedIds,
    goal,
    goalUpdatedAt,
    plan:normalizePlan(data.plan)
  };
}

function vaultSnapshot() {
  return normalizeVault({
    records,
    deletedIds,
    goal:goalPercent,
    goalUpdatedAt,
    plan
  });
}

function applyVault(data) {
  const clean = normalizeVault(data);

  records = clean.records;
  deletedIds = clean.deletedIds;
  goalPercent = clean.goal;
  goalUpdatedAt = clean.goalUpdatedAt;
  plan = clean.plan;
}

async function persist() {
  if (!cryptoKey) {
    throw new Error('Cofre bloqueado. Não foi possível salvar.');
  }

  const snapshot = vaultSnapshot();
  const keyAtRequest = cryptoKey;

  const operation = writeQueue.catch(()=>{}).then(async () => {
    const encrypted = await encryptData(snapshot,keyAtRequest);
    await dbSetMany({data:encrypted});
  });

  writeQueue = operation;
  return operation;
}

/* ACESSO */

async function createVault(password) {
  if (password.length < 8) {
    throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  }

  const existingMeta = await dbGet('meta');
  const existingData = await dbGet('data');

  if (existingMeta || existingData) {
    throw new Error('Já existe um cofre neste aparelho. Entre com sua senha ou restaure um backup.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const newKey = await deriveKey(password,Array.from(salt));

  const initial = normalizeVault({
    records:[],
    deletedIds:[],
    goal:15,
    goalUpdatedAt:Date.now(),
    plan:{}
  });

  const encrypted = await encryptData(initial,newKey);

  await dbSetMany({
    meta:{salt:Array.from(salt)},
    data:encrypted
  });

  cryptoKey = newKey;
  applyVault(initial);
}

async function unlockVault(password) {
  const meta = await dbGet('meta');
  const blob = await dbGet('data');

  if (!meta || !isByteArray(meta.salt,16) || !blob) {
    throw new Error('Não foi encontrado um cofre válido neste aparelho.');
  }

  const candidateKey = await deriveKey(password,meta.salt);

  let decoded;

  try {
    decoded = await decryptData(blob,candidateKey);
  } catch (_) {
    throw new Error('Senha incorreta ou dados locais danificados.');
  }

  applyVault(decoded);
  cryptoKey = candidateKey;
}

async function login() {
  const password = $('pass')?.value || '';

  if (!password) throw new Error('Digite sua senha.');

  await unlockVault(password);

  $('pass').value = '';
  showMessage('');

  setStatus('Acesso liberado. Dados armazenados neste aparelho.');

  openApp();
}

async function signup() {
  const password = $('pass')?.value || '';

  await createVault(password);

  $('pass').value = '';
  showMessage('');

  setStatus('Acesso local criado. Guarde sua senha e faça backups regulares.');

  openApp();
}

function openApp() {
  $('lock')?.classList.add('hidden');
  $('app')?.classList.remove('hidden');

  if ($('cloudLabel')) {
    $('cloudLabel').textContent = 'Modo local · dados neste aparelho';
  }

  if ($('date')) $('date').value = today();
  if ($('expenseMonth')) $('expenseMonth').value = currentMonth();

  render();
}

/* NAVEGAÇÃO */

function showTab(tab) {
  const allowed = ['home','planning','expenses','add','settings'];

  if (!allowed.includes(tab)) return;

  allowed.forEach(name => {
    $(name)?.classList.toggle('hidden',name!==tab);
  });

  document.querySelectorAll('[data-tab]').forEach(button => {
    button.classList.toggle('active',button.dataset.tab===tab);
  });

  if (tab==='planning') renderPlanning();
  if (tab==='expenses') renderExpenses();
}

window.showTab = showTab;

/* RENDERIZAÇÃO */

function statusLabel(item) {
  if (item.type==='in') {
    return item.status==='received'?'Recebido':'A receber';
  }

  return item.status==='paid'?'Pago':'A pagar';
}

function recordHTML(item,actions=true) {
  const toggleText = item.status==='pending'
    ? (item.type==='in'?'Marcar recebido':'Marcar paga')
    : (item.type==='in'?'Voltar para a receber':'Voltar para pendente');

  const settlement =
    item.status!=='pending' &&
    validDate(item.settledAt) &&
    item.settledAt!==item.date
      ? ` · ${item.type==='in'?'Recebido':'Pago'} em ${dateBR(item.settledAt)}`
      : '';

  return `<article class="record">
    <div class="record-main">
      <div class="record-title">${escapeHTML(item.desc)}</div>
      <small>Data: ${dateBR(item.date)}${settlement} · ${escapeHTML(item.category)}</small>
      <span class="status ${item.status==='pending'?'pending':'completed'}">${statusLabel(item)}</span>
    </div>
    <div class="record-side">
      <strong class="amount ${item.type}">${item.type==='in'?'+':'−'} ${money(item.value)}</strong>
      ${actions?`<div class="record-actions">
        <button class="mini secondary" data-action="toggle" data-id="${escapeHTML(item.id)}">${toggleText}</button>
        <button class="mini secondary" data-action="edit" data-id="${escapeHTML(item.id)}">Editar</button>
        <button class="mini danger" data-action="delete" data-id="${escapeHTML(item.id)}">Excluir</button>
      </div>`:''}
    </div>
  </article>`;
}

function monthRecords(reference=currentMonth()) {
  return records.filter(item=>effectiveDate(item).slice(0,7)===reference);
}

function render() {
  if (!$('transactions')) return;

  const list = monthRecords();

  const income = list
    .filter(i=>i.type==='in'&&i.status==='received')
    .reduce((s,i)=>s+i.value,0);

  const expense = list
    .filter(i=>i.type==='out'&&i.status==='paid')
    .reduce((s,i)=>s+i.value,0);

  const pendingIn = list
    .filter(i=>i.type==='in'&&i.status==='pending')
    .reduce((s,i)=>s+i.value,0);

  const pendingOut = list
    .filter(i=>i.type==='out'&&i.status==='pending')
    .reduce((s,i)=>s+i.value,0);

  if ($('monthLabel')) {
    $('monthLabel').textContent =
      new Date().toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  }

  if ($('balance')) $('balance').textContent = money(income-expense);
  if ($('income')) $('income').textContent = money(income);
  if ($('expense')) $('expense').textContent = money(expense);

  if ($('pendingSummary')) {
    $('pendingSummary').textContent =
      `Pendente: ${money(pendingOut)} a pagar · ${money(pendingIn)} a receber`;
  }

  const target = income*goalPercent/100;

  if ($('goalText')) {
    $('goalText').textContent =
      `Meta: ${goalPercent}% da renda recebida (${money(target)}). Saldo realizado: ${money(income-expense)}.`;
  }

  if ($('goalProgress')) {
    $('goalProgress').value =
      target>0?Math.max(0,Math.min(100,(income-expense)/target*100)):0;
  }

  if ($('goalPercent')) $('goalPercent').value = goalPercent;

  const sorted = [...list].sort((a,b)=>
    effectiveDate(b).localeCompare(effectiveDate(a))
  );

  $('transactions').innerHTML = sorted.length
    ? sorted.slice(0,8).map(item=>recordHTML(item,false)).join('')
    : '<p class="muted">Nenhum lançamento neste mês.</p>';

  renderPlanning();
  renderExpenses();
}

/* PLANEJAMENTO FINANCEIRO */

function getPlanIncome() {
  const month = currentMonth();

  return records.reduce((total,item)=>{
    const isIncome = item.type === 'in';
    const isIncludedStatus =
      item.status === 'received' || item.status === 'pending';

    const belongsToMonth =
      validDate(item.date) && item.date.slice(0,7) === month;

    return isIncome && isIncludedStatus && belongsToMonth
      ? total + item.value
      : total;
  },0);
}

/*
  Se houver receitas cadastradas, elas são utilizadas.
  Caso contrário, mantém a renda informada manualmente
  no planejamento.
*/

function renderPlanning() {
  if (!$('planningList')) return;

  const registeredIncome = getPlanIncome();
  const savedIncome = Number(plan.income || 0);

  const income = registeredIncome > 0
    ? registeredIncome
    : savedIncome;

  if ($('planIncome')) {
    $('planIncome').value = income > 0 ? income.toFixed(2) : '';
  }

  const total = CATEGORIES.reduce(
    (s,c)=>s+Number(plan.percentages[c]||0),
    0
  );

  if ($('planPercentTotal')) {
    $('planPercentTotal').textContent =
      `Total distribuído: ${total.toLocaleString('pt-BR',{maximumFractionDigits:2})}%`;

    $('planPercentTotal').classList.toggle(
      'warning-text',
      total>100.0001
    );
  }

  $('planningList').innerHTML = CATEGORIES.map(category=>{
    const percent = Number(plan.percentages[category]||0);
    const budget = income*percent/100;

    const spent = records
      .filter(i=>
        i.type==='out' &&
        i.status==='paid' &&
        i.category===category &&
        effectiveDate(i).slice(0,7)===currentMonth()
      )
      .reduce((s,i)=>s+i.value,0);

    const remaining = budget-spent;

    const progress = budget>0
      ? Math.max(0,Math.min(100,spent/budget*100))
      : 0;

    return `<div class="plan-row">
      <div class="plan-head">
        <strong>${escapeHTML(category)}</strong>
        <span data-plan-budget>${money(budget)}</span>
      </div>

      <div class="plan-inputs">
        <label>
          Percentual (%)
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            inputmode="decimal"
            data-plan-category="${escapeHTML(category)}"
            data-plan-percent
            value="${percent}"
          >
        </label>

        <label>
          Valor previsto (R$)
          <input
            type="number"
            min="0"
            step="0.01"
            inputmode="decimal"
            data-plan-value="${escapeHTML(category)}"
            value="${budget.toFixed(2)}"
          >
        </label>
      </div>

      <div class="muted plan-detail">
        Gasto realizado: ${money(spent)}
        <br>
        Disponível:
        <strong class="${remaining<0?'negative':''}">
          ${money(remaining)}
        </strong>
      </div>

      <progress max="100" value="${progress}"></progress>
    </div>`;
  }).join('');
}

function updatePlanTotal() {
  const fields =
    $('planningList')?.querySelectorAll('[data-plan-percent]') || [];

  const total = Array.from(fields).reduce(
    (s,f)=>s+(Number(f.value)||0),
    0
  );

  if ($('planPercentTotal')) {
    $('planPercentTotal').textContent =
      `Total distribuído: ${total.toLocaleString('pt-BR',{maximumFractionDigits:2})}%`;

    $('planPercentTotal').classList.toggle(
      'warning-text',
      total>100.0001
    );
  }
}

function handlePlanInput(event) {
  const field = event.target;

  if (!(field instanceof HTMLInputElement)) return;

  const income = Number($('planIncome')?.value || 0);

  const category =
    field.dataset.planCategory || field.dataset.planValue;

  if (!category || !CATEGORIES.includes(category)) return;

  const row = field.closest('.plan-row');

  const percentField = row?.querySelector('[data-plan-percent]');
  const valueField = row?.querySelector('[data-plan-value]');
  const budgetLabel = row?.querySelector('[data-plan-budget]');

  if (field.hasAttribute('data-plan-percent')) {
    const percent = Number(field.value||0);

    if (valueField) {
      valueField.value = (income*percent/100).toFixed(2);
    }

    if (budgetLabel) {
      budgetLabel.textContent = money(income*percent/100);
    }
  } else {
    const amount = Number(field.value||0);

    const percent = income>0
      ? amount/income*100
      : 0;

    if (percentField) {
      percentField.value = percent.toFixed(2);
    }

    if (budgetLabel) {
      budgetLabel.textContent = money(amount);
    }
  }

  updatePlanTotal();
}

/*
  NOVA FUNÇÃO:
  Aplicar distribuição sugerida automaticamente.
*/

async function applySuggestedPlan() {
  const rawIncome = $('planIncome')?.value ?? '';
  const income = Number(rawIncome);

  if (
    rawIncome.trim() === '' ||
    !Number.isFinite(income) ||
    income <= 0
  ) {
    alert('Informe uma renda mensal maior que zero antes de aplicar a sugestão.');
    $('planIncome')?.focus();
    return;
  }

  const previous = plan;

  const suggestedPercentages = {
    ...DEFAULT_PERCENTAGES
  };

  const total = CATEGORIES.reduce(
    (sum,category)=>
      sum + Number(suggestedPercentages[category] || 0),
    0
  );

  if (Math.abs(total - 100) > 0.0001) {
    alert('A distribuição sugerida está inconsistente. Confira os percentuais padrão do aplicativo.');
    return;
  }

  plan = {
    income,
    percentages:suggestedPercentages,
    updatedAt:Date.now()
  };

  try {
    await persist();

    renderPlanning();

    setStatus(
      'Distribuição sugerida aplicada e salva. Você pode editar os percentuais e valores.'
    );

    alert(
      'Distribuição sugerida aplicada e salva! Todos os percentuais e valores continuam editáveis.'
    );

  } catch (error) {
    plan = previous;

    renderPlanning();

    alert(
      `Não foi possível aplicar e salvar a distribuição: ${error.message}`
    );
  }
}

/* PESQUISA MENSAL */

function renderExpenses() {
  if (!$('expenseList')) return;

  const selected =
    $('expenseMonth')?.value || currentMonth();

  const query =
    ($('expenseSearch')?.value||'')
      .trim()
      .toLocaleLowerCase('pt-BR');

  const filtered = records
    .filter(item=>
      item.date.slice(0,7)===selected &&
      (
        !query ||
        item.desc.toLocaleLowerCase('pt-BR').includes(query) ||
        item.category.toLocaleLowerCase('pt-BR').includes(query)
      )
    )
    .sort((a,b)=>b.date.localeCompare(a.date));

  const toPay = filtered
    .filter(i=>i.type==='out'&&i.status==='pending')
    .reduce((s,i)=>s+i.value,0);

  const toReceive = filtered
    .filter(i=>i.type==='in'&&i.status==='pending')
    .reduce((s,i)=>s+i.value,0);

  if ($('expenseTotals')) {
    $('expenseTotals').textContent =
      `A pagar: ${money(toPay)} · A receber: ${money(toReceive)}`;
  }

  $('expenseList').innerHTML = filtered.length
    ? filtered.map(item=>recordHTML(item,true)).join('')
    : '<p class="muted">Nenhuma conta encontrada neste mês.</p>';
}

/* FORMULÁRIO */

function resetEntryForm() {
  editingId = null;

  if ($('entryTitle')) $('entryTitle').textContent = 'Novo lançamento';
  if ($('saveBtn')) $('saveBtn').textContent = 'Salvar lançamento';
  if ($('desc')) $('desc').value = '';
  if ($('value')) $('value').value = '';
  if ($('date')) $('date').value = today();
  if ($('type')) $('type').value = 'out';
  if ($('category')) $('category').value = 'Moradia';
  if ($('recordStatus')) $('recordStatus').value = 'pending';
}

function editRecord(id) {
  const item = records.find(i=>i.id===id);

  if (!item) return;

  editingId = id;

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

async function saveRecord() {
  const desc = $('desc').value.trim();
  const value = Number($('value').value);
  const date = $('date').value || today();
  const type = $('type').value;
  const status = $('recordStatus').value;

  if (!desc||desc.length>300) {
    return alert('Informe uma descrição válida, com até 300 caracteres.');
  }

  if (!Number.isFinite(value)||value<=0) {
    return alert('Informe um valor maior que zero.');
  }

  if (!validDate(date)) {
    return alert('Informe uma data válida.');
  }

  if (!['in','out'].includes(type)) {
    return alert('Selecione o tipo do lançamento.');
  }

  if (
    !['pending','paid','received'].includes(status) ||
    (type==='out'&&status==='received') ||
    (type==='in'&&status==='paid')
  ) {
    return alert('A situação não corresponde ao tipo do lançamento.');
  }

  const oldRecords = records;

  const existing = editingId
    ? records.find(i=>i.id===editingId)
    : null;

  const settledAt = status==='pending'
    ? null
    : (
      existing &&
      existing.status!=='pending' &&
      validDate(existing.settledAt)
        ? existing.settledAt
        : today()
    );

  const entry = {
    id:existing?existing.id:randomId(),
    desc,
    value,
    type,
    category:$('category').value||'Outros',
    date,
    status,
    settledAt,
    updatedAt:Date.now()
  };

  records = existing
    ? records.map(i=>i.id===existing.id?entry:i)
    : [...records,entry];

  try {
    await persist();

    resetEntryForm();
    showTab('expenses');

    if ($('expenseMonth')) {
      $('expenseMonth').value = date.slice(0,7);
    }

    render();

    setStatus('Lançamento salvo no aparelho.');

  } catch(error) {
    records = oldRecords;

    alert(`Não foi possível salvar: ${error.message}`);
  }
}

async function handleRecordAction(event) {
  const button = event.target.closest('button[data-action]');

  if (!button) return;

  const id = button.dataset.id;
  const item = records.find(i=>i.id===id);

  if (!item) return;

  if (button.dataset.action==='edit') {
    return editRecord(id);
  }

  if (button.dataset.action==='delete') {
    if (!confirm(`Excluir "${item.desc}"? Esta ação não poderá ser desfeita.`)) {
      return;
    }

    const oldRecords = records;
    const oldDeleted = deletedIds;

    records = records.filter(i=>i.id!==id);

    deletedIds = [
      ...new Set([...deletedIds,id])
    ].slice(-100000);

    try {
      await persist();
      render();
      setStatus('Lançamento excluído.');
    } catch(error) {
      records=oldRecords;
      deletedIds=oldDeleted;

      alert(`Não foi possível excluir: ${error.message}`);
    }

    return;
  }

  if (button.dataset.action==='toggle') {
    const old = {...item};

    item.status = item.status==='pending'
      ? (item.type==='in'?'received':'paid')
      : 'pending';

    item.settledAt =
      item.status==='pending'?null:today();

    item.updatedAt = Date.now();

    try {
      await persist();
      render();
      setStatus('Situação do lançamento atualizada.');
    } catch(error) {
      Object.assign(item,old);

      alert(`Não foi possível atualizar: ${error.message}`);
    }
  }
}

/* BACKUP */

async function buildBackup(password) {
  await writeQueue;

  const meta = await dbGet('meta');
  const blob = await dbGet('data');

  if (!meta || !isByteArray(meta.salt,16) || !blob) {
    throw new Error('Cofre local incompleto.');
  }

  const passwordKey = await deriveKey(password,meta.salt);
  const persisted = await decryptData(blob,passwordKey);
  const clean = normalizeVault(persisted);
  const encrypted = await encryptData(clean,passwordKey);

  return {
    app:'Meu Controle Financeiro',
    version:3,
    createdAt:new Date().toISOString(),
    salt:meta.salt,
    iv:encrypted.iv,
    data:encrypted.data
  };
}

async function shareOrDownloadBackup(backup) {
  const blob = new Blob(
    [JSON.stringify(backup)],
    {type:'application/json'}
  );

  if (blob.size>MAX_BACKUP_BYTES) {
    throw new Error('O backup ultrapassa 10 MiB.');
  }

  const filename =
    `backup-meu-controle-financeiro-${today()}.json`;

  if (
    typeof File!=='undefined' &&
    typeof navigator.share==='function'
  ) {
    const file = new File(
      [blob],
      filename,
      {type:'application/json'}
    );

    let canShare = false;

    try {
      canShare =
        typeof navigator.canShare==='function' &&
        navigator.canShare({files:[file]});
    } catch (_) {}

    if (canShare) {
      try {
        await navigator.share({
          files:[file],
          title:'Backup Meu Controle Financeiro'
        });

        return 'shared';

      } catch(error) {
        if (error.name==='AbortError') return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href=url;
  link.download=filename;
  link.style.display='none';

  document.body.appendChild(link);

  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }

  return 'download';
}

async function exportBackup() {
  if (!cryptoKey) {
    throw new Error('Desbloqueie o aplicativo primeiro.');
  }

  const password = prompt(
    'Confirme sua senha de acesso para criar o backup criptografado:'
  );

  if (!password) return;

  const backup = await buildBackup(password);
  const result = await shareOrDownloadBackup(backup);

  if (result==='cancelled') {
    setStatus('Exportação cancelada. Nenhum salvamento foi confirmado.');
    return;
  }

  if (result==='shared') {
    alert('Compartilhamento concluído. Confira se escolheu Salvar em Arquivos ou outro destino.');
  } else {
    alert('Download iniciado. Verifique se o arquivo foi salvo em Downloads/Arquivos antes de fechar o aplicativo.');
  }
}

function validateBackupShape(backup) {
  if (!backup || typeof backup!=='object') {
    throw new Error('Arquivo de backup inválido.');
  }

  if (backup.app && backup.app!=='Meu Controle Financeiro') {
    throw new Error('Este arquivo não pertence ao Meu Controle Financeiro.');
  }

  if (![1,2,3].includes(Number(backup.version))) {
    throw new Error('Versão de backup não compatível.');
  }
}

async function decodeBackup(backup,password) {
  validateBackupShape(backup);

  let salt, encrypted;

  if (
    isByteArray(backup.salt,16) &&
    isByteArray(backup.iv,12) &&
    isByteArray(backup.data)
  ) {
    salt=backup.salt;
    encrypted={
      iv:backup.iv,
      data:backup.data
    };

  } else if (backup.meta && backup.payload) {
    salt=backup.meta.salt;
    encrypted=backup.payload;

  } else if (backup.payload && backup.payload.salt) {
    salt=backup.payload.salt;
    encrypted=backup.payload;

  } else {
    throw new Error('Estrutura do backup incompleta.');
  }

  if (!isByteArray(salt,16)) {
    throw new Error('Salt do backup inválido.');
  }

  const backupKey = await deriveKey(password,salt);
  const data = await decryptData(encrypted,backupKey);

  return normalizeVault(data);
}

async function importBackup() {
  const file = $('backupFile')?.files?.[0];
  const password = $('backupPass')?.value || '';

  if (!file || !password) {
    return alert('Selecione o arquivo e informe a senha do backup.');
  }

  if (file.size<=0 || file.size>MAX_BACKUP_BYTES) {
    return alert('O arquivo está vazio ou ultrapassa 10 MiB.');
  }

  if (!cryptoKey) {
    return alert('Desbloqueie o cofre atual antes de restaurar.');
  }

  if (!confirm('A restauração substituirá os dados atuais deste aparelho. Deseja continuar?')) {
    return;
  }

  try {
    await writeQueue;

    const raw = await file.text();

    if (encoder.encode(raw).length>MAX_BACKUP_BYTES) {
      throw new Error('Arquivo de backup muito grande.');
    }

    const backup = JSON.parse(raw);
    const imported = await decodeBackup(backup,password);

    const encryptedForCurrent =
      await encryptData(imported,cryptoKey);

    await dbSetMany({
      data:encryptedForCurrent
    });

    applyVault(imported);

    $('backupFile').value='';
    $('backupPass').value='';

    render();
    setStatus('Backup restaurado neste aparelho.');

    alert('Backup restaurado com sucesso. A senha de acesso do aplicativo continua a mesma que já era usada neste aparelho.');

  } catch(error) {
    alert(`Não foi possível restaurar o backup: ${error.message}`);
  }
}

/* SAIR */

async function logout() {
  if (!confirm('Deseja sair e bloquear o aplicativo?')) return;

  try {
    await writeQueue;
  } catch(error) {
    console.error('Falha na última gravação:',error);
  }

  cryptoKey=null;
  records=[];
  deletedIds=[];
  goalPercent=15;
  goalUpdatedAt=0;

  plan={
    income:0,
    percentages:{...DEFAULT_PERCENTAGES},
    updatedAt:0
  };

  editingId=null;

  $('app')?.classList.add('hidden');
  $('lock')?.classList.remove('hidden');

  if ($('pass')) $('pass').value='';

  showMessage(
    'Sessão encerrada. Os dados permanecem criptografados neste aparelho.'
  );

  setStatus('Aplicativo bloqueado.');
}

/* EVENTOS */

function bindEvents() {
  $('loginBtn')?.addEventListener('click',async()=>{
    try {
      showMessage('');
      await login();
    } catch(error) {
      showMessage(`Não foi possível entrar: ${error.message}`);
    }
  });

  $('createBtn')?.addEventListener('click',async()=>{
    try {
      showMessage('');
      await signup();
    } catch(error) {
      showMessage(`Não foi possível criar o acesso: ${error.message}`);
    }
  });

  $('offlineBtn')?.addEventListener('click',async()=>{
    try {
      showMessage('');
      await login();
    } catch(error) {
      showMessage(error.message);
    }
  });

  $('pass')?.addEventListener('keydown',event=>{
    if(event.key==='Enter') {
      event.preventDefault();
      $('loginBtn')?.click();
    }
  });

  $('saveBtn')?.addEventListener('click',saveRecord);

  $('cancelEditBtn')?.addEventListener('click',()=>{
    resetEntryForm();
    showTab('expenses');
  });

  $('type')?.addEventListener('change',()=>{
    if($('type').value==='in') {
      $('category').value='Salário';
    } else if($('category').value==='Salário') {
      $('category').value='Moradia';
    }
  });

  document.querySelectorAll('[data-tab]').forEach(button=>{
    button.addEventListener('click',()=>{
      showTab(button.dataset.tab);
    });
  });

  $('planningList')?.addEventListener('input',handlePlanInput);

  /*
    CORREÇÃO PRINCIPAL:
    O botão agora executa a distribuição automática.
  */

  $('planSuggest')?.addEventListener(
    'click',
    applySuggestedPlan
  );

  /*
    SALVAR PLANEJAMENTO
    Preserva também a renda informada manualmente.
  */

  $('planSave')?.addEventListener('click',async()=>{
    const rawIncome = $('planIncome')?.value ?? '';

    const income = rawIncome.trim() === ''
      ? getPlanIncome()
      : Number(rawIncome);

    if (!Number.isFinite(income) || income < 0) {
      return alert('Informe uma renda mensal válida.');
    }

    const percentages = {};
    let total = 0;

    for (const category of CATEGORIES) {
      const field = $('planningList')?.querySelector(
        `[data-plan-category="${CSS.escape(category)}"]`
      );

      const raw = field?.value ?? '';

      const value = raw.trim() === ''
        ? 0
        : Number(raw);

      if (
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
      ) {
        return alert(
          `Percentual inválido em ${category}. Informe um valor entre 0 e 100.`
        );
      }

      percentages[category] = Number(value.toFixed(2));
      total += value;
    }

    if (total > 100.0001) {
      return alert(
        `A soma das categorias é ${total.toLocaleString('pt-BR',{maximumFractionDigits:2})}%. O total não pode ultrapassar 100%.`
      );
    }

    const previous = plan;

    plan = {
      income,
      percentages,
      updatedAt:Date.now()
    };

    try {
      await persist();

      renderPlanning();

      setStatus('Planejamento financeiro salvo.');

      alert('Planejamento financeiro salvo.');

    } catch (error) {
      plan = previous;

      renderPlanning();

      alert(
        `Não foi possível salvar o planejamento: ${error.message}`
      );
    }
  });

  $('goalSave')?.addEventListener('click',async()=>{
    const raw=$('goalPercent')?.value||'';
    const value=Number(raw);

    if(
      raw.trim()==='' ||
      !Number.isFinite(value) ||
      value<0 ||
      value>100
    ) {
      return alert('Informe um percentual entre 0 e 100.');
    }

    const old=goalPercent;
    const oldTime=goalUpdatedAt;

    goalPercent=value;
    goalUpdatedAt=Date.now();

    try {
      await persist();
      render();
      alert('Meta de economia salva.');
    } catch(error) {
      goalPercent=old;
      goalUpdatedAt=oldTime;
      render();

      alert(`Não foi possível salvar a meta: ${error.message}`);
    }
  });

  $('expenseMonth')?.addEventListener('change',renderExpenses);
  $('expenseSearch')?.addEventListener('input',renderExpenses);

  $('expenseList')?.addEventListener('click',handleRecordAction);
  $('transactions')?.addEventListener('click',handleRecordAction);

  $('exportBtn')?.addEventListener('click',async()=>{
    try {
      await exportBackup();
    } catch(error) {
      alert(`Não foi possível criar o backup: ${error.message}`);
    }
  });

  $('importBtn')?.addEventListener('click',importBackup);

  $('syncBtn')?.addEventListener('click',()=>{
    setStatus(
      'Esta versão funciona localmente e não utiliza Supabase nem sincronização em nuvem. Exporte backups criptografados regularmente.'
    );
  });

  $('logoutBtn')?.addEventListener('click',logout);
  $('homeLogoutBtn')?.addEventListener('click',logout);
}

/* INICIALIZAÇÃO */

async function boot() {
  bindEvents();

  if ($('date')) $('date').value=today();
  if ($('expenseMonth')) $('expenseMonth').value=currentMonth();

  resetEntryForm();

  try {
    const meta=await dbGet('meta');
    const data=await dbGet('data');

    const hasVault=Boolean(meta&&data);

    $('createBtn')?.classList.toggle('hidden',hasVault);
    $('loginBtn')?.classList.toggle('hidden',!hasVault);
    $('offlineBtn')?.classList.toggle('hidden',true);

    $('lock')?.classList.remove('hidden');
    $('app')?.classList.add('hidden');

    setStatus(
      hasVault
        ? 'Cofre encontrado neste aparelho. Digite sua senha.'
        : 'Crie uma senha para começar.'
    );

    if(!window.isSecureContext) {
      showMessage(
        'Abra o aplicativo pelo endereço HTTPS para habilitar a criptografia.'
      );
    }

  } catch(error) {
    showMessage(`Falha ao iniciar: ${error.message}`);
  }
}

/* SERVICE WORKER */

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register(
      './sw.js',
      {updateViaCache:'none'}
    )
    .then(registration=>
      registration.update().catch(()=>{})
    )
    .catch(error=>
      console.warn('[MCF] Service Worker não registrado:',error)
    );
  });
}

window.addEventListener('error',event=>
  console.error('[MCF] Erro JavaScript:',event.error||event.message)
);

window.addEventListener('unhandledrejection',event=>
  console.error('[MCF] Falha assíncrona:',event.reason)
);

document.addEventListener('DOMContentLoaded',boot);
