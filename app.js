'use strict';

/*
 * Meu Controle Financeiro — versão 15.26 (Comprado em só quando a data da compra foi registrada de verdade; lançamento antigo sem essa data não mostra mais a data da última edição; base 15.25 (clique do abatimento ligado na lista de Cartões; base 15.24 (formulário de abatimento dentro do app, sem prompt nativo; base 15.23 (abatimento parcial de fatura de cartão na tela Cartões; base 15.22 (lista mostra comprado em e pago/recebido em junto das outras informações; base 15.21 (Resumo: Pago no mês pelo dia do pagamento, com linha separando contas do mês pagas e contas de outro mês pagas neste mês; base 15.20 (olhinho mostrar/ocultar nos campos de senha; base 15.18 (saudação no topo somente com o aplicativo aberto — "Bem-vindo, [nome]": nome do perfil da conta Supabase (user_metadata/identities) quando existir; senão, campo simples uma vez no topo, salvo só neste aparelho em chave vinculada ao uid da conta (e-mail só como reserva sem uid; modo local usa o uid do cofre vinculado ou chave local própria), sem misturar contas, sem mostrar nome na tela de login e escondendo/limpando a saudação ao sair ou excluir; "Agora não" não pergunta de novo no topo e o nome pode ser informado/alterado em Ajustes; dados, cálculos CDI, sincronização, rodapé completo em todas as telas, exclusão de conta e versão pública genérica preservados; base 15.17 — rodapé completo exato no final de todas as telas do app — login, Resumo, Contas por mês, Cartões, Planejar, Gastos, Lançar, Investimentos, Ajustes — e nas páginas Privacidade/Excluir conta, com links clicáveis; impressão/PDF do resumo somente com o crédito curto do desenvolvedor; base 15.16 — rodapé na primeira página; exclusão de conta com confirmação forte — senha revalidada + digitar EXCLUIR + confirmação — e mensagem final honesta: só afirma que o login foi excluído quando a função delete_my_account do Supabase confirma; sem ela, avisa que dados da nuvem e do aparelho foram apagados e a sessão encerrada, mas o login ainda pode existir até a remoção definitiva pedida por e-mail; cálculos, dados, login e sincronização inalterados; base 15.15 — aba Investir renomeada para Investimentos na barra de abas e no atalho do Resumo, com largura extra para essa aba na navegação inferior; mensagem de sucesso da sincronização enxuta: somente “Sincronização concluída”; demais telas e cálculos iguais à 15.13 — mensagens de cadastro corrigidas conforme a resposta real do Supabase: e-mail já cadastrado orienta entrar, sem mandar aguardar e-mail; cadastro novo aguardando confirmação orienta confirmar e olhar spam; sessão imediata entra direto; demais telas e cálculos iguais à 15.12 — cabeçalho verde limpo, sem linha de saldo previsto em nenhuma aba e com a linha de pendente a pagar/a receber e os quadros Recebido/Pago somente na aba Resumo — e tipo de investimento Cripto: valor investido + preço de compra, quantidade calculada/editável, cotação automática em BRL de fonte pública sem chave com último valor guardado localmente, agrupamento por moeda com preço médio ponderado, sem CDI/apuração/IR de renda fixa; campos novos opcionais no cofre, login/sincronização inalterados; demais telas e cálculos iguais à 15.11 — cartões genéricos/personalizados: nenhum nome de cartão pessoal fixo no código; seletor e totais derivam dos cartões já presentes nos lançamentos da conta + opções genéricas + nome digitado pelo usuário, sem migração e sem renomear dados existentes; demais telas e cálculos iguais à 15.10 — prontidão Play Store: exclusão de conta em Ajustes com confirmação por senha + digitar EXCLUIR, links de privacidade/exclusão; cálculos e demais telas iguais à 15.9 — correção visual da centralização da pesquisa de mês na aba Gastos no iPhone/Safari; base 15.8: aba Gastos com Gasto previsto e Recebimento previsto do mês selecionado, sem as lacunas Recebido/Pago do topo nessa aba; demais abas e cálculos iguais à 15.7 — nome da assistente genérico com preferência local opcional, Glass Mode em todos os botões e destaque azul claro do botão selecionado; Resumo limpo: Contas por mês e Cartões em painéis próprios abertos pelos atalhos, com pesquisa de mês passado/futuro; visual clean verde da 15.5 e lógica igual à 15.4 — CDI BCB SGS 12, apuração sem composição dentro do período, IR regressivo, coerência capital/bruto/IR/líquido, ponte de comandos por voz, Contas por mês, parcelamento, contas fixas, previsto, vencimentos, separação por cartão de crédito, Resumo sem o card da meta de economia, Cartões com pesquisa de mês e cores dos lançamentos: pago em vermelho claro, recebido em azul claro)
 * Supabase Auth + cofre criptografado + IndexedDB + sincronização Realtime.
 *
 * Compatibilidade do cofre:
 * PBKDF2 / SHA-256 / 250.000 iterações
 * AES-GCM 256 bits
 * Salt com 16 bytes
 * Payload { iv: number[], data: number[] }
 *
 * IMPORTANTE:
 * A senha do Supabase também é usada para derivar a chave do cofre.
 * Nunca inserir service_role key neste arquivo.
 */

const DB_NAME = 'mcf-db';
const STORE_NAME = 'vault';
const PBKDF2_ITERATIONS = 250000;
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

const SUPABASE_URL = 'https://ptcusturlingflvfwtyd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_s-ttiYmtSXoXxpOIl30B9A_EakIyqP0';

const CATEGORIES = [
  'Moradia','Alimentação','Transporte','Saúde','Educação',
  'Lazer','Contas','Investimentos','Outros'
];

/* v15.1: separação por cartão de crédito. '' = sem cartão
   (débito, Pix ou dinheiro). Registros antigos, sem o campo card,
   são normalizados para '' — o cofre atual continua compatível.
   v15.11: nenhum nome de cartão pessoal fixo no código (versão
   pública genérica). O nome do cartão é texto livre de até 60
   caracteres guardado no próprio lançamento; as opções do seletor
   e os totais por cartão derivam dos cartões já presentes nos
   lançamentos da conta, mais as opções genéricas abaixo e a opção
   de digitar um nome novo. Assim, contas existentes mantêm seus
   cartões exatamente como estão (sem migração nem renomeação) e
   contas novas só veem opções genéricas. Não há preferência de
   cartões separada no cofre: derivar dos lançamentos evita risco
   de sincronização/mesclagem e de versões antigas apagarem a
   preferência ao salvar. */
const GENERIC_CARDS = ['Cartão 1','Cartão 2'];
const CUSTOM_CARD_VALUE = '__custom_card__';
const MAX_CARD_NAME = 60;
function cardLabel(card){return card?card:'Sem cartão';}
function cleanCardName(card){
  if(typeof card!=='string')return '';
  const name=card.replace(/\s+/g,' ').trim().slice(0,MAX_CARD_NAME);
  return name===CUSTOM_CARD_VALUE?'':name;
}
function normalizeCard(card){return cleanCardName(card);}
/* Cartões conhecidos da conta: os já usados nos lançamentos (na
   ordem em que aparecem) + genéricos ainda não usados. */
function knownCards(){
  const seen=new Set(),list=[];
  const add=card=>{const name=cleanCardName(card);if(name&&!seen.has(name)){seen.add(name);list.push(name);}};
  records.forEach(item=>add(item.card));
  GENERIC_CARDS.forEach(add);
  return list;
}
/* Reconstrói as opções do seletor de cartão preservando a seleção
   atual (ou a informada) e o campo de nome digitado. */
function renderCardOptions(selected){
  const select=$('recordCard');if(!select)return;
  const current=selected===undefined?select.value:selected;
  const cards=knownCards();
  const currentName=cleanCardName(current);
  if(currentName&&!cards.includes(currentName))cards.push(currentName);
  select.innerHTML='';
  const addOption=(value,label)=>{const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.appendChild(opt);};
  addOption('','Sem cartão (débito, Pix ou dinheiro)');
  cards.forEach(card=>addOption(card,card));
  addOption(CUSTOM_CARD_VALUE,'Outro cartão (digitar o nome)…');
  select.value=current===CUSTOM_CARD_VALUE?CUSTOM_CARD_VALUE:currentName;
  syncCustomCardField();
}
function syncCustomCardField(){
  const wrap=$('customCardWrap');if(!wrap)return;
  wrap.classList.toggle('hidden',$('recordCard')?.value!==CUSTOM_CARD_VALUE);
}
/* Cartão escolhido no formulário: opção da lista ou nome digitado. */
function selectedCardFromForm(){
  const value=$('recordCard')?.value||'';
  if(value===CUSTOM_CARD_VALUE)return cleanCardName($('recordCardCustom')?.value||'');
  return cleanCardName(value);
}

const DEFAULT_PERCENTAGES = {
  'Moradia':30,'Alimentação':15,'Transporte':10,'Saúde':5,
  'Educação':5,'Lazer':5,'Contas':10,'Investimentos':15,'Outros':5
};

const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8',{fatal:true});

let supabaseClient = null;
let currentUser = null;
/* v15.18: saudação no topo só com o cofre aberto (appUnlocked).
   currentLocalOwnerId guarda o uid dono do cofre quando ele é
   aberto no modo local, para a saudação usar a mesma conta. */
let appUnlocked = false;
let currentLocalOwnerId = null;
let realtimeChannel = null;
let cryptoKey = null;
let records = [];
let investments = [];
let deletedIds = [];
let goalPercent = 15;
let goalUpdatedAt = 0;
let plan = {income:0,percentages:{...DEFAULT_PERCENTAGES},updatedAt:0};
let editingId = null;
let writeQueue = Promise.resolve();
let remoteRevision = 0;
let applyingRemote = false;
let syncInProgress = false;

function today(){
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function currentMonth(){return today().slice(0,7);}
function validDate(v){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v||'')))return false;
  const [y,m,d]=v.split('-').map(Number);
  const x=new Date(y,m-1,d);
  return x.getFullYear()===y&&x.getMonth()===m-1&&x.getDate()===d;
}
function money(v){
  return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
}
function dateBR(v){return validDate(v)?v.split('-').reverse().join('/'):'';}
function escapeHTML(v){
  return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function randomId(){
  return crypto.randomUUID?crypto.randomUUID():
    `${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')}`;
}
function setStatus(message){
  if($('syncStatus'))$('syncStatus').textContent=message;
  if($('syncInfo'))$('syncInfo').textContent=message;
}
function showMessage(message){if($('lockMsg'))$('lockMsg').textContent=message;}

/* Mensagem correta conforme o resultado real do salvamento. */
function persistenceFeedback(result,subject='Dados'){
  if(!result?.localSaved){
    return `${subject}: não foi possível confirmar o salvamento local.`;
  }
  if(result.cloudSynced){
    return `${subject} salvo no aparelho e sincronizado com a nuvem.`;
  }
  if(result.error){
    return `${subject} salvo neste aparelho, mas a nuvem não foi atualizada. Sincronização pendente: ${result.error}`;
  }
  if(result.syncPending){
    return `${subject} salvo neste aparelho. Sem conexão: sincronização pendente.`;
  }
  return `${subject} salvo somente neste aparelho. Entre na conta para sincronizar.`;
}

function isByteArray(v,n){
  return Array.isArray(v)&&(n==null||v.length===n)&&
    v.every(x=>Number.isInteger(x)&&x>=0&&x<=255);
}
function effectiveDate(item){
  if(item.status==='pending')return item.date;
  return validDate(item.settledAt)?item.settledAt:item.date;
}

/* v15: parcelamento, contas fixas, previsto, vencimentos, backup. */
function addMonthKey(monthStr,n){
  const [y,m]=monthStr.split('-').map(Number);
  const d=new Date(Date.UTC(y,m-1+n,1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
}
function daysInMonth(monthStr){
  const [y,m]=monthStr.split('-').map(Number);
  return new Date(Date.UTC(y,m,0)).getUTCDate();
}
function addMonthsClamped(dateStr,months){
  const [y,m,d]=dateStr.split('-').map(Number);
  const target=new Date(Date.UTC(y,m-1+months,1));
  const ty=target.getUTCFullYear(),tm=target.getUTCMonth()+1;
  const day=Math.min(d,new Date(Date.UTC(ty,tm,0)).getUTCDate());
  return `${ty}-${String(tm).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function splitInstallments(total,n){
  const cents=Math.round(Number(total)*100);
  const base=Math.floor(cents/n),rest=cents-base*n;
  return Array.from({length:n},(_,i)=>(base+(i===n-1?rest:0))/100);
}
function parcelSiblings(item){
  if(!item||!item.groupId)return [];
  return records.filter(r=>r.groupId===item.groupId).sort((a,b)=>a.date.localeCompare(b.date));
}
function parcelInfo(item){
  const s=parcelSiblings(item);
  if(s.length<2)return null;
  const idx=s.findIndex(r=>r.id===item.id);
  return idx<0?null:{index:idx+1,total:s.length,siblings:s};
}
function stripParcelSuffix(desc){return String(desc||'').replace(/ - parcela \d+\/\d+$/,'');}
function investmentMonthProfit(item,monthStr){
  if(!/^\d{4}-\d{2}$/.test(monthStr||''))return 0;
  /* Cripto não tem histórico de cotação no app: a variação desde a
     compra só é atribuída ao mês da compra; nos demais meses o
     relatório mensal não inventa variação. */
  if(item.type==='cripto')return item.date.slice(0,7)===monthStr?investmentSummary(item).profit:0;
  const [year,month]=monthStr.split('-').map(Number);
  const monthStart=`${monthStr}-01`;
  const monthEnd=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  const todayDate=today();
  const periodEnd=todayDate<monthEnd?todayDate:monthEnd;
  if(monthStart>todayDate)return 0;
  const previousDate=new Date(Date.UTC(year,month-1,1)-86400000).toISOString().slice(0,10);
  const before=investmentGross(item,previousDate).gross;
  const after=investmentGross(item,periodEnd).gross;
  const deposits=investmentDeposits(item).filter(m=>m.date>=monthStart&&m.date<=periodEnd).reduce((s,m)=>s+Number(m.value||0),0);
  const withdrawals=investmentWithdrawals(item).filter(m=>m.date>=monthStart&&m.date<=periodEnd).reduce((s,m)=>s+Number(m.value||0),0);
  return after-before-deposits+withdrawals;
}
function irBandNote(item){
  if(item.type==='cripto')return 'Cripto: sem CDI e sem IR de renda fixa neste cálculo; imposto sobre cripto, se houver, é apurado na venda conforme as regras vigentes.';
  if(investmentIsTaxExempt(item))return 'Isento de IR (LCI, LCA ou poupança).';
  const pct=r=>(r*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
  const days=investmentDays(item.date,today());
  const bands=[[180,0.225,0.20],[360,0.20,0.175],[720,0.175,0.15]];
  for(const [limit,rate,next] of bands){
    if(days<=limit){
      const remaining=limit-days+1;
      if(remaining<=60)return `IR atual ${pct(rate)} · muda para ${pct(next)} em ${remaining} dia${remaining===1?'':'s'} (após ${limit} dias de aplicação).`;
      return `IR atual ${pct(rate)} (faixa até ${limit} dias).`;
    }
  }
  return 'IR atual 15% (menor faixa do regressivo).';
}
const BACKUP_KEY='mcf-last-backup';
function lastBackupDaysAgo(){
  try{
    const raw=localStorage.getItem(BACKUP_KEY);
    if(!raw||!validDate(raw))return null;
    return Math.floor((Date.parse(`${today()}T12:00:00Z`)-Date.parse(`${raw}T12:00:00Z`))/86400000);
  }catch(_){return null;}
}
function renderBackupReminder(){
  const days=lastBackupDaysAgo();
  const text=days===null?'Você ainda não exportou um backup neste aparelho. Exporte um em Ajustes → Segurança e backup.':(days>30?`Último backup há ${days} dias. Exporte um backup em Ajustes → Segurança e backup.`:'');
  const r=$('backupReminder');if(r){r.textContent=text;r.classList.toggle('hidden',!text);}
  const n=$('backupNotice');if(n){n.textContent=text;n.classList.toggle('hidden',!text);}
}
let recurringEnsuring=false;
async function ensureRecurringForMonth(targetMonth){
  if(!/^\d{4}-\d{2}$/.test(targetMonth||''))return;
  if(recurringEnsuring)return;
  if(targetMonth>addMonthKey(currentMonth(),1))return;
  const series=new Map();
  records.filter(i=>i.recurring===true).forEach(i=>{
    const key=i.groupId||`legacy:${i.desc}|${i.value}|${i.category}`;
    if(!series.has(key))series.set(key,[]);
    series.get(key).push(i);
  });
  const toAdd=[];
  series.forEach(list=>{
    const groupId=list[0].groupId||randomId();
    list.forEach(i=>{if(!i.groupId)i.groupId=groupId;});
    const sorted=[...list].sort((a,b)=>a.date.localeCompare(b.date));
    const latest=sorted[sorted.length-1];
    const latestMonth=latest.date.slice(0,7);
    if(latestMonth>=targetMonth)return;
    if(addMonthKey(latestMonth,1)!==targetMonth)return;
    if(records.some(i=>i.groupId===groupId&&i.date.slice(0,7)===targetMonth))return;
    if(toAdd.some(i=>i.groupId===groupId))return;
    const day=Math.min(Number(latest.date.slice(8,10)),daysInMonth(targetMonth));
    toAdd.push({id:randomId(),desc:stripParcelSuffix(latest.desc),value:latest.value,type:latest.type,category:latest.category,card:normalizeCard(latest.card),date:`${targetMonth}-${String(day).padStart(2,'0')}`,status:'pending',settledAt:null,updatedAt:Date.now(),groupId,recurring:true});
  });
  if(!toAdd.length)return;
  recurringEnsuring=true;
  const old=records;
  records=[...records,...toAdd];
  try{await persist();render();}catch(e){records=old;}finally{recurringEnsuring=false;}
}
function renderRecurringList(){
  const box=$('recurringList');if(!box)return;
  const series=new Map();
  records.filter(i=>i.recurring===true).forEach(i=>{
    const key=i.groupId||`legacy:${i.desc}|${i.value}|${i.category}`;
    if(!series.has(key))series.set(key,[]);
    series.get(key).push(i);
  });
  if(!series.size){box.innerHTML='<p class="muted">Nenhuma conta fixa mensal. Marque “Conta fixa mensal” ao lançar uma conta para ela se repetir todo mês.</p>';return;}
  box.innerHTML=[...series.values()].map(list=>{
    const latest=[...list].sort((a,b)=>a.date.localeCompare(b.date)).pop();
    const key=latest.groupId||`legacy:${latest.desc}|${latest.value}|${latest.category}`;
    return `<div class="record"><div class="record-main"><div class="record-title">${escapeHTML(stripParcelSuffix(latest.desc))}</div><small>${money(latest.value)} · ${escapeHTML(latest.category)}${latest.card?` · Cartão: ${escapeHTML(latest.card)}`:''} · próxima cópia no mês seguinte</small></div><div class="record-side"><button class="mini secondary" data-recurring-stop="${escapeHTML(key)}" type="button">Parar repetição</button></div></div>`;
  }).join('');
}
async function stopRecurring(key){
  if(!key)return;
  const old=records;
  let changed=false;
  records=records.map(i=>{
    const k=i.groupId||`legacy:${i.desc}|${i.value}|${i.category}`;
    if(i.recurring===true&&k===key){changed=true;return {...i,recurring:false,updatedAt:Date.now()};}
    return i;
  });
  if(!changed)return;
  try{await persist();render();}catch(e){records=old;alert(`Não foi possível parar a repetição: ${e.message}`);}
}
function renderDueSoon(){
  const box=$('dueSoonList');if(!box)return;
  const start=today();
  const end=new Date(Date.parse(`${start}T12:00:00Z`)+7*86400000).toISOString().slice(0,10);
  const due=records.filter(i=>i.status==='pending'&&i.date>=start&&i.date<=end).sort((a,b)=>a.date.localeCompare(b.date));
  box.innerHTML=due.length?due.map(i=>recordHTML(i,false,true)).join(''):'<p class="muted">Nada vencendo nos próximos 7 dias.</p>';
}


/* Carrega a biblioteca oficial Supabase v2. */
function loadSupabaseLibrary(){
  if(window.supabase?.createClient)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const existing=document.querySelector('script[data-supabase-sdk]');
    if(existing){
      existing.addEventListener('load',resolve,{once:true});
      existing.addEventListener('error',()=>reject(new Error('Não foi possível carregar a biblioteca Supabase.')),{once:true});
      return;
    }
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
    script.async=true;
    script.dataset.supabaseSdk='true';
    script.onload=resolve;
    script.onerror=()=>reject(new Error('Falha ao carregar a biblioteca Supabase. Confira sua conexão.'));
    document.head.appendChild(script);
  });
}
async function initSupabase(){
  await loadSupabaseLibrary();
  if(!window.supabase?.createClient)throw new Error('Biblioteca Supabase indisponível.');
  if(!supabaseClient){
    supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
  }
  return supabaseClient;
}

/* IndexedDB */
function openDB(){
  if(!('indexedDB'in window))return Promise.reject(new Error('Este navegador não oferece armazenamento local.'));
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>{
      if(!req.result.objectStoreNames.contains(STORE_NAME))req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
    req.onerror=()=>reject(req.error||new Error('Não foi possível abrir o banco local.'));
    req.onblocked=()=>reject(new Error('Feche outras abas do aplicativo e tente novamente.'));
  });
}
async function dbGet(name){
  const db=await openDB();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readonly');
      const req=tx.objectStore(STORE_NAME).get(name);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error||new Error('Falha na leitura local.'));
      tx.onabort=()=>reject(tx.error||new Error('Leitura local cancelada.'));
    });
  }finally{db.close();}
}
async function dbSetMany(values){
  const db=await openDB();
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite');
      const store=tx.objectStore(STORE_NAME);
      Object.entries(values).forEach(([k,v])=>store.put(v,k));
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error||new Error('Falha ao gravar no aparelho.'));
      tx.onabort=()=>reject(tx.error||new Error('Gravação local cancelada.'));
    });
  }finally{db.close();}
}

async function dbClearAll(){
  const db=await openDB();
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error||new Error('Falha ao apagar os dados locais.'));
      tx.onabort=()=>reject(tx.error||new Error('Apagar dados locais foi cancelado.'));
    });
  }finally{db.close();}
}

/* Criptografia compatível com o cofre local v12.7. */
async function deriveKey(password,salt){
  if(typeof password!=='string'||!password||!isByteArray(salt,16))throw new Error('Senha ou salt inválido.');
  if(!crypto.subtle)throw new Error('Criptografia indisponível. Abra o aplicativo pelo endereço HTTPS.');
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt:new Uint8Array(salt),iterations:PBKDF2_ITERATIONS,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
  );
}
async function encryptData(data,key=cryptoKey){
  if(!key)throw new Error('O aplicativo está bloqueado.');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
  return {iv:Array.from(iv),data:Array.from(new Uint8Array(cipher))};
}
async function decryptData(blob,key=cryptoKey){
  if(!key||!blob||!isByteArray(blob.iv,12)||!isByteArray(blob.data)||blob.data.length<16)
    throw new Error('Dados criptografados inválidos.');
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(blob.iv)},key,new Uint8Array(blob.data));
  return JSON.parse(decoder.decode(plain));
}

/* Normalização e modelo de dados */
function normalizeRecords(list){
  if(!Array.isArray(list)||list.length>100000)throw new Error('Lista de lançamentos inválida.');
  const seen=new Set();
  return list.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('Lançamento inválido.');
    const desc=String(item.desc||'').trim();
    const value=Number(item.value);
    const date=String(item.date||'');
    const type=item.type;
    const status=item.status||(type==='in'?'received':'paid');
    const id=String(item.id||randomId());
    if(!desc||desc.length>300||!Number.isFinite(value)||value<=0||!validDate(date)||!['in','out'].includes(type))
      throw new Error('Existe um lançamento com dados inválidos.');
    if(!['pending','paid','received'].includes(status)||(type==='out'&&status==='received')||(type==='in'&&status==='paid'))
      throw new Error('Situação incompatível com o lançamento.');
    if(!id||id.length>100||seen.has(id))throw new Error('Identificadores inválidos ou repetidos.');
    seen.add(id);
    const settledAt=status==='pending'?null:(validDate(item.settledAt)?item.settledAt:date);
    const updatedAt=Number(item.updatedAt||0);
    if(!Number.isFinite(updatedAt)||updatedAt<0)throw new Error('Data de atualização inválida.');
    return {id,desc,value,type,category:String(item.category||'Outros').slice(0,100),card:normalizeCard(item.card),date,status,settledAt,updatedAt,purchaseDate:validDate(item.purchaseDate)?item.purchaseDate:undefined,groupId:typeof item.groupId==='string'&&item.groupId?item.groupId.slice(0,100):undefined,recurring:item.recurring===true,abatimento:item.abatimento===true?true:undefined,faturaMonth:validMonthKey(item.faturaMonth)?item.faturaMonth:undefined};
  });
}
function normalizePlan(source){
  source=source&&typeof source==='object'?source:{};
  const p=source.percentages&&typeof source.percentages==='object'?source.percentages:{};
  const hasSaved=Number(source.updatedAt||0)>0||CATEGORIES.some(c=>Object.prototype.hasOwnProperty.call(p,c));
  const percentages={};
  CATEGORIES.forEach(c=>{
    const n=hasSaved?Number(p[c]??0):DEFAULT_PERCENTAGES[c];
    percentages[c]=Number.isFinite(n)&&n>=0&&n<=100?n:0;
  });
  const income=Number(source.income||0),updatedAt=Number(source.updatedAt||0);
  return {income:Number.isFinite(income)&&income>=0?income:0,percentages,updatedAt:Number.isFinite(updatedAt)&&updatedAt>=0?updatedAt:0};
}
function normalizeInvestments(list){
  if(!Array.isArray(list)||list.length>10000)throw new Error('Lista de investimentos inválida.');
  const ids=new Set();
  return list.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('Investimento inválido.');
    const id=String(item.id||randomId()),name=String(item.name||'').trim();
    const amount=Number(item.amount),rate=Number(item.rate),date=String(item.date||'');
    const type=String(item.type||'cdb'),mode=String(item.mode||'fixed'),period=String(item.period||'annual');
    if(!id||ids.has(id)||!name||name.length>120||!Number.isFinite(amount)||amount<=0||!validDate(date)||!Number.isFinite(rate)||rate<0||rate>10000)throw new Error('Há um investimento com dados inválidos.');
    if(!['cdb','lci','lca','tesouro','poupanca','cripto','outro'].includes(type)||!['fixed','principal','cdi','cripto'].includes(mode)||!['daily','weekly','monthly','annual'].includes(period))throw new Error('Tipo ou periodicidade de investimento inválido.');
    /* v15.12: campos de cripto são opcionais e só existem no tipo
       cripto; investimentos antigos não têm o campo e continuam
       exatamente como estavam (sem migração). */
    let crypto=null;
    if(type==='cripto'){
      const c=item.crypto&&typeof item.crypto==='object'&&!Array.isArray(item.crypto)?item.crypto:{};
      const symbol=String(c.symbol||'').trim().toUpperCase();
      const quantity=Number(c.quantity),buyPrice=Number(c.buyPrice);
      if(!/^[A-Z0-9]{2,10}$/.test(symbol)||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(buyPrice)||buyPrice<=0)throw new Error('Investimento em cripto com dados inválidos.');
      crypto={symbol,quantity,buyPrice,broker:String(c.broker||'').trim().slice(0,60)};
    }
    const maturity=item.maturity&&validDate(item.maturity)?item.maturity:null;
    const movements=Array.isArray(item.movements)?item.movements.map(m=>{
      const mid=String(m.id||randomId()),kind=String(m.kind||''),value=Number(m.value),md=String(m.date||'');
      if(!['deposit','withdrawal'].includes(kind)||!Number.isFinite(value)||value<=0||!validDate(md))throw new Error('Movimentação de investimento inválida.');
      return {id:mid,kind,value,date:md,note:String(m.note||'').slice(0,200)};
    }):[];
    ids.add(id);
    return {id,name,amount,type,mode,rate,period,date,maturity,active:item.active!==false,movements,...(crypto?{crypto}:{}),updatedAt:Number(item.updatedAt||Date.now())};
  });
}
function normalizeVault(data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Conteúdo do cofre inválido.');
  const goal=Number(data.goal??15),goalUpdatedAt=Number(data.goalUpdatedAt||0);
  if(!Number.isFinite(goal)||goal<0||goal>100||!Number.isFinite(goalUpdatedAt)||goalUpdatedAt<0)throw new Error('Meta de economia inválida.');
  return {records:normalizeRecords(data.records||[]),investments:normalizeInvestments(data.investments||[]),deletedIds:Array.isArray(data.deletedIds)?[...new Set(data.deletedIds.map(String).filter(x=>x&&x.length<=100))].slice(-100000):[],goal,goalUpdatedAt,plan:normalizePlan(data.plan)};
}
function vaultSnapshot(){return normalizeVault({records,investments,deletedIds,goal:goalPercent,goalUpdatedAt,plan});}
function applyVault(data){const v=normalizeVault(data);records=v.records;investments=v.investments;deletedIds=v.deletedIds;goalPercent=v.goal;goalUpdatedAt=v.goalUpdatedAt;plan=v.plan;}
function mergeVaults(local,remote){
  const a=normalizeVault(local),b=normalizeVault(remote),deleted=new Set([...a.deletedIds,...b.deletedIds]);
  const mergeList=(left,right)=>{const map=new Map();[...left,...right].forEach(item=>{if(deleted.has(item.id))return;const old=map.get(item.id);if(!old||Number(item.updatedAt||0)>=Number(old.updatedAt||0))map.set(item.id,item);});return [...map.values()];};
  const goalSource=a.goalUpdatedAt>b.goalUpdatedAt?a:b,planSource=a.plan.updatedAt>b.plan.updatedAt?a:b;
  return normalizeVault({records:mergeList(a.records,b.records).sort((x,y)=>x.date.localeCompare(y.date)),investments:mergeList(a.investments,b.investments),deletedIds:[...deleted].slice(-100000),goal:goalSource.goal,goalUpdatedAt:goalSource.goalUpdatedAt,plan:planSource.plan});
}

/* Supabase */
async function cloudGet(){
  if(!currentUser)throw new Error('Nenhuma conta autenticada.');
  const {data,error}=await supabaseClient.from('financial_vaults')
    .select('user_id,salt,encrypted_data,schema_version,revision,updated_at')
    .eq('user_id',currentUser.id).maybeSingle();
  if(error)throw error;
  return data;
}
async function cloudInsert(salt,encrypted){
  const row={user_id:currentUser.id,salt,encrypted_data:encrypted,schema_version:1,revision:1,updated_at:new Date().toISOString()};
  const {data,error}=await supabaseClient.from('financial_vaults').insert(row)
    .select('revision').single();
  if(error)throw error;
  remoteRevision=Number(data.revision||1);
}
async function cloudUpdate(salt,encrypted){
  for(let attempt=0;attempt<4;attempt++){
    const expected=remoteRevision;
    const next=expected+1;
    const {data,error}=await supabaseClient.from('financial_vaults')
      .update({salt,encrypted_data:encrypted,schema_version:1,revision:next,updated_at:new Date().toISOString()})
      .eq('user_id',currentUser.id).eq('revision',expected)
      .select('revision').maybeSingle();
    if(error)throw error;
    if(data){remoteRevision=Number(data.revision);return;}
    throw new Error('Outro aparelho atualizou o cofre ao mesmo tempo. Sincronize novamente para mesclar as alterações.');
  }
  throw new Error('Outro aparelho está atualizando os dados. Toque em Sincronizar agora e tente novamente.');
}
async function cloudWrite(snapshot,options={}){
  if(!currentUser)throw new Error('Entre na conta antes de sincronizar.');
  const localMeta=await dbGet('meta');
  const salt=localMeta?.salt;
  if(!isByteArray(salt,16))throw new Error('Salt local inválido.');
  if(localMeta?.ownerId&&localMeta.ownerId!==currentUser.id)throw new Error('O cofre local pertence a outra conta. Sincronização bloqueada para proteger seus dados.');
  const existing=await cloudGet();
  if(!existing){
    const encrypted=await encryptData(snapshot,cryptoKey);
    await cloudInsert(salt,encrypted);
    return;
  }
  if(JSON.stringify(existing.salt)!==JSON.stringify(salt))
    throw new Error('A chave criptográfica da nuvem é diferente. Saia e entre novamente para revalidar a senha.');
  remoteRevision=Number(existing.revision||1);
  if(options.replaceCloud){
    const replacement=normalizeVault(snapshot);
    const encrypted=await encryptData(replacement,cryptoKey);
    await cloudUpdate(salt,encrypted);
    applyVault(replacement);
    await dbSetMany({data:encrypted});
    return;
  }
  const remoteData=normalizeVault(await decryptData(existing.encrypted_data,cryptoKey));
  const merged=mergeVaults(snapshot,remoteData);
  const encrypted=await encryptData(merged,cryptoKey);
  await cloudUpdate(salt,encrypted);
  applyVault(merged);
  await dbSetMany({data:encrypted});
}

/*
 * Salvamento:
 * 1. Grava primeiro no IndexedDB.
 * 2. Tenta enviar ao Supabase quando há conta e internet.
 * 3. Não informa sucesso na nuvem se o envio falhar.
 * 4. Erros no armazenamento local continuam sendo propagados.
 */
async function saveLocalAndCloud(options={}){
  if(!cryptoKey)throw new Error('Cofre bloqueado.');

  const operation=writeQueue.catch(()=>{}).then(async()=>{
    /* Captura o estado somente quando esta gravação chega à vez na fila. */
    const snapshot=vaultSnapshot();
    const encrypted=await encryptData(snapshot,cryptoKey);
    await dbSetMany({data:encrypted});

    const result={
      localSaved:true,
      cloudSynced:false,
      syncPending:false,
      error:null
    };

    if(currentUser&&navigator.onLine&&!applyingRemote){
      try{
        await cloudWrite(snapshot,{replaceCloud:Boolean(options.replaceCloud)});
        result.cloudSynced=true;
        setStatus(persistenceFeedback(result));
      }catch(error){
        result.error=error?.message||'Falha desconhecida ao sincronizar.';
        result.syncPending=true;
        setStatus(persistenceFeedback(result));
      }
    }else if(currentUser){
      result.syncPending=true;
      setStatus(persistenceFeedback(result));
    }else{
      setStatus(persistenceFeedback(result));
    }

    return result;
  });

  writeQueue=operation;
  return operation;
}
async function persist(options={}){return saveLocalAndCloud(options);}

async function localVaultInfo(){
  const meta=await dbGet('meta'),blob=await dbGet('data');
  return {
    meta,blob,
    ownerId:typeof meta?.ownerId==='string'&&meta.ownerId?meta.ownerId:null,
    hasAnyData:Boolean(meta||blob),
    exists:Boolean(meta&&isByteArray(meta.salt,16)&&blob)
  };
}

/*
 * O IndexedDB deste PWA é compartilhado pelo mesmo navegador. Sem esta
 * verificação, entrar com outra conta poderia mesclar dados financeiros
 * locais do usuário anterior com o cofre da nova conta.
 */
function verifyLocalVaultOwner(local,userId){
  if(!local?.exists)return;
  if(local.ownerId&&local.ownerId!==userId){
    throw new Error('Este aparelho contém um cofre vinculado a outra conta. Saia e entre com a conta original ou exporte um backup antes de trocar de conta. Os dados locais foram preservados.');
  }
  if(!local.ownerId){
    const accepted=confirm(`Foi encontrado um cofre local antigo sem identificação de conta.\n\nVocê confirma que estes dados pertencem à conta que está acessando agora? Se não tiver certeza, cancele para evitar misturar dados de pessoas diferentes.`);
    if(!accepted)throw new Error('Acesso cancelado para proteger os dados locais.');
  }
}
async function saveLocalVault(salt,encrypted,ownerId=currentUser?.id||null){
  const meta={salt};
  if(ownerId)meta.ownerId=ownerId;
  await dbSetMany({meta,data:encrypted});
}

/* v15.13: classifica a resposta do signUp do Supabase.
   - 'session': conta pronta, já entra (confirmação desligada).
   - 'already': e-mail já cadastrado e confirmado. Com a confirmação de
     e-mail ligada, o Supabase NÃO devolve erro nem envia e-mail: devolve
     um usuário disfarçado, sem sessão e com identities vazia (proteção
     anti-enumeração). Mandar aguardar e-mail aqui é o erro corrigido.
   - 'confirm': cadastro novo (ou conta ainda não confirmada, caso em que
     o Supabase reenvia a confirmação) aguardando o link do e-mail.
     identities ausente não é o mesmo que vazia: só a lista vazia
     explícita indica e-mail já cadastrado. */
function signupOutcome(data){
  if(data?.session)return 'session';
  const identities=data?.user?.identities;
  if(Array.isArray(identities)&&identities.length===0)return 'already';
  if(data?.user)return 'confirm';
  return 'unknown';
}
const MSG_EMAIL_JA_CADASTRADO='Este e-mail já tem conta. Toque em Entrar na minha conta com sua senha.';
/* Traduz erros do Supabase Auth para pt-BR curto, sem detalhe técnico. */
function friendlyAuthError(error,context='criar'){
  const code=String(error?.code||'').toLowerCase();
  const msg=String(error?.message||error||'').toLowerCase();
  if(code==='user_already_exists'||code==='email_exists'||msg.includes('already registered')||msg.includes('already exists'))return MSG_EMAIL_JA_CADASTRADO;
  if(code==='email_not_confirmed'||msg.includes('email not confirmed'))return 'Confirme seu e-mail antes de entrar: abra o link de confirmação recebido e tente de novo. Se não encontrar, olhe o spam/lixo eletrônico.';
  if(code==='invalid_credentials'||msg.includes('invalid login credentials'))return 'E-mail ou senha incorretos. Confira e tente de novo.';
  if(code.includes('rate_limit')||msg.includes('rate limit')||msg.includes('too many'))return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  if(code==='weak_password'||msg.includes('password should')||msg.includes('weak password'))return 'A senha não foi aceita. Use uma senha mais forte, com pelo menos 8 caracteres.';
  if(code.includes('email')&&code.includes('invalid')||msg.includes('invalid email')||msg.includes('unable to validate email'))return 'Informe um e-mail válido.';
  if(code==='signup_disabled'||msg.includes('signups not allowed'))return 'O cadastro de novas contas está indisponível no momento.';
  if(msg.includes('fetch')||msg.includes('network')||msg.includes('failed to load'))return 'Sem conexão com o servidor. Confira sua internet e tente de novo.';
  return context==='entrar'
    ? 'Não foi possível entrar agora. Confira os dados e tente de novo.'
    : 'Não foi possível criar a conta agora. Confira os dados e tente de novo.';
}

/* Login / cadastro / migração */
async function createAccount(){
  const email=$('email')?.value.trim()||'';
  const password=$('pass')?.value||'';
  if(!email||!email.includes('@'))throw new Error('Informe um e-mail válido.');
  if(password.length<8)throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  await initSupabase();

  const local=await localVaultInfo();
  if(!local.exists&&local.hasAnyData)throw new Error('O cofre local está incompleto. Não vou sobrescrever os dados existentes. Faça um backup ou verifique o armazenamento antes de continuar.');
  let localData=null;
  if(local.exists){
    const localKey=await deriveKey(password,local.meta.salt);
    try{localData=normalizeVault(await decryptData(local.blob,localKey));}
    catch(_){throw new Error('Já existe um cofre local com outra senha. Entre com a senha antiga e faça backup antes de criar a conta.');}
  }

  const {data,error}=await supabaseClient.auth.signUp({email,password});
  if(error){
    const friendly=friendlyAuthError(error,'criar');
    if(friendly===MSG_EMAIL_JA_CADASTRADO){showMessage(friendly);return;}
    throw new Error(friendly);
  }
  const outcome=signupOutcome(data);
  if(outcome==='already'){showMessage(MSG_EMAIL_JA_CADASTRADO);return;}
  if(outcome==='confirm'){
    showMessage('Cadastro iniciado, mas a conta ainda não está ativa. Enviamos um e-mail de confirmação: abra o link recebido para ativar a conta e depois entre com o mesmo e-mail e senha. Se não encontrar, olhe o spam/lixo eletrônico. Seus dados locais permanecem neste aparelho.');
    return;
  }
  if(outcome!=='session'||!data.user)throw new Error('Não foi possível concluir o cadastro agora. Tente entrar com seu e-mail e senha ou tente de novo em alguns minutos.');
  showMessage('Conta criada. Entrando...');
  currentUser=data.user;
  try{
    verifyLocalVaultOwner(local,currentUser?.id);
    await initializeCloudVault(password,localData,local);
    await finishLogin();
  }catch(error){
    currentUser=null;cryptoKey=null;appUnlocked=false;currentLocalOwnerId=null;hideWelcome();
    try{await supabaseClient.auth.signOut();}catch(_){}
    throw error;
  }
}
async function offlineLogin(){
  const password=$('pass')?.value||'';
  if(!password)throw new Error('Digite a senha do cofre local.');
  const local=await localVaultInfo();
  if(!local.exists&&local.hasAnyData)throw new Error('O cofre local está incompleto. Não vou sobrescrever os dados existentes.');
  let key,decoded;
  if(local.exists){
    key=await deriveKey(password,local.meta.salt);
    try{decoded=normalizeVault(await decryptData(local.blob,key));}
    catch(_){throw new Error('Senha incorreta ou cofre local danificado.');}
  }else{
    if(password.length<8)throw new Error('Para criar um novo cofre, use uma senha com pelo menos 8 caracteres.');
    const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)));
    key=await deriveKey(password,salt);
    decoded=normalizeVault({records:[],deletedIds:[],goal:15,goalUpdatedAt:Date.now(),plan:{}});
    const encrypted=await encryptData(decoded,key);
    await saveLocalVault(salt,encrypted);
  }
  currentUser=null;currentLocalOwnerId=local.ownerId||null;cryptoKey=key;applyVault(decoded);
  $('pass').value='';showMessage('');openApp();
  setStatus(local.exists?'Modo local: alterações ficam neste aparelho até entrar novamente na conta com internet.':'Cofre local criado e protegido por senha. Os dados ficam somente neste aparelho até você entrar em uma conta.');
}
async function login(){
  const email=$('email')?.value.trim()||'';
  const password=$('pass')?.value||'';
  if(!email||!password)throw new Error('Informe e-mail e senha.');
  await initSupabase();
  const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
  if(error)throw new Error(friendlyAuthError(error,'entrar'));
  const local=await localVaultInfo();
  currentUser=data.user;
  try{
    if(!local.exists&&local.hasAnyData)throw new Error('O cofre local está incompleto. Não vou sobrescrever os dados existentes. Faça um backup ou verifique o armazenamento antes de continuar.');
    verifyLocalVaultOwner(local,currentUser?.id);
    let localData=null;
    if(local.exists){
      const localKey=await deriveKey(password,local.meta.salt);
      try{localData=normalizeVault(await decryptData(local.blob,localKey));}
      catch(_){throw new Error('A senha não abriu o cofre local deste aparelho. Seus dados locais não foram apagados.');}
    }
    await initializeCloudVault(password,localData,local);
    await finishLogin();
  }catch(error){
    currentUser=null;cryptoKey=null;appUnlocked=false;currentLocalOwnerId=null;hideWelcome();
    try{await supabaseClient.auth.signOut();}catch(_){}
    throw error;
  }
}
async function initializeCloudVault(password,localData,localInfo){
  const cloud=await cloudGet();
  if(!cloud){
    const salt=localInfo?.exists?localInfo.meta.salt:Array.from(crypto.getRandomValues(new Uint8Array(16)));
    const key=await deriveKey(password,salt);
    const initial=localData||normalizeVault({records:[],deletedIds:[],goal:15,goalUpdatedAt:Date.now(),plan:{}});
    const encrypted=await encryptData(initial,key);
    cryptoKey=key;applyVault(initial);
    await saveLocalVault(salt,encrypted);
    await cloudInsert(salt,encrypted);
    return;
  }
  if(!isByteArray(cloud.salt,16)||!cloud.encrypted_data)throw new Error('Registro da nuvem inválido. Não alterei os dados locais.');
  const cloudKey=await deriveKey(password,cloud.salt);
  let cloudData;
  try{cloudData=normalizeVault(await decryptData(cloud.encrypted_data,cloudKey));}
  catch(_){throw new Error('Não foi possível abrir o cofre da nuvem com esta senha. Os dados locais foram preservados.');}
  remoteRevision=Number(cloud.revision||1);
  let finalData=cloudData;
  if(localData){
    finalData=mergeVaults(localData,cloudData);
    cryptoKey=cloudKey;applyVault(finalData);
    const encrypted=await encryptData(finalData,cloudKey);
    await saveLocalVault(cloud.salt,encrypted);
    if(JSON.stringify(finalData)!==JSON.stringify(cloudData))await cloudUpdate(cloud.salt,encrypted);
  }else{
    cryptoKey=cloudKey;applyVault(cloudData);
    await saveLocalVault(cloud.salt,cloud.encrypted_data);
  }
}
async function finishLogin(){
  $('pass').value='';
  showMessage('');
  await subscribeRealtime();
  if($('email'))$('email').value=currentUser?.email||'';
  currentLocalOwnerId=null;
  /* A saudação só é resolvida com o cofre aberto; a migração do
     nome local usa a identidade da conta já autenticada. */
  appUnlocked=true;
  migrateLocalWelcomeNameToAccount();
  openApp();
  setStatus('Conta conectada. Cofre carregado e sincronizado.');
}

/* Realtime: observa criação e atualização do cofre. */
async function subscribeRealtime(){
  if(!currentUser||!supabaseClient)return;
  if(realtimeChannel){
    await supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel=null;
  }

  const handleChange=()=>{
    if(!syncInProgress){
      syncFromCloud().catch(error=>{
        setStatus(`Aviso de sincronização: ${error.message}`);
      });
    }
  };

  realtimeChannel=supabaseClient
    .channel(`financial-vault-${currentUser.id}`)
    .on('postgres_changes',{
      event:'INSERT',
      schema:'public',
      table:'financial_vaults',
      filter:`user_id=eq.${currentUser.id}`
    },handleChange)
    .on('postgres_changes',{
      event:'UPDATE',
      schema:'public',
      table:'financial_vaults',
      filter:`user_id=eq.${currentUser.id}`
    },handleChange)
    .subscribe();
}
async function syncFromCloud(){
  if(!currentUser||!cryptoKey||syncInProgress||!navigator.onLine)return;
  syncInProgress=true;
  try{
    await writeQueue.catch(()=>{});
    const cloud=await cloudGet();
    if(!cloud)throw new Error('Cofre não encontrado na nuvem.');
    const localMeta=await dbGet('meta');
    let remoteData;
    if(localMeta&&JSON.stringify(localMeta.salt)===JSON.stringify(cloud.salt)){
      remoteData=normalizeVault(await decryptData(cloud.encrypted_data,cryptoKey));
    }else{
      throw new Error('A versão da chave na nuvem mudou. Saia e entre novamente para atualizar com segurança.');
    }
    const merged=mergeVaults(vaultSnapshot(),remoteData);
    remoteRevision=Number(cloud.revision||1);
    applyingRemote=true;
    applyVault(merged);
    const encrypted=await encryptData(merged,cryptoKey);
    await saveLocalVault(cloud.salt,encrypted);
    if(JSON.stringify(merged)!==JSON.stringify(remoteData))await cloudUpdate(cloud.salt,encrypted);
    render();
    setStatus('Sincronização concluída');
  }finally{
    applyingRemote=false;
    syncInProgress=false;
  }
}
async function syncNow(){
  if(!currentUser)throw new Error('Entre na sua conta para sincronizar.');
  if(!navigator.onLine)throw new Error('O aparelho está sem conexão com a internet.');
  await syncFromCloud();
}

/* v15.18: saudação "Bem-vindo, [nome]" no topo, somente com o
   aplicativo aberto na conta/cofre.
   - Prioridade: nome salvo no perfil da conta Supabase
     (user_metadata ou identity_data das identities), se existir.
   - Sem nome no perfil: campo simples uma vez no topo; o nome
     informado fica salvo só neste aparelho (localStorage), em
     chave vinculada ao uid da conta (e-mail somente como reserva
     se não houver uid). Contas diferentes têm chaves diferentes:
     o nome de uma conta nunca aparece em outra.
   - Modo somente neste aparelho: se o cofre local já é vinculado
     a uma conta, usa o uid dessa conta (mesmo nome do login);
     cofre puramente local usa uma chave local própria.
   - Sem login/cofre aberto, nada é mostrado: a saudação e os
     campos de nome são escondidos e limpos ao sair, ao excluir
     a conta e na abertura do aplicativo (tela de login).
   - "Agora não" grava a dispensa na mesma chave da conta para
     não perguntar de novo no topo; em Ajustes dá para informar,
     alterar ou remover o nome local quando quiser.
   O nome não vai para o cofre, não sincroniza e não altera
   dados, cálculos nem a sincronização. */
const WELCOME_NAME_PREFIX='mcf-welcome-name:';
const WELCOME_DISMISSED_PREFIX='mcf-welcome-name-dismissed:';
const WELCOME_LOCAL_IDENTITY='local-vault';
const MAX_WELCOME_NAME=60;
function cleanWelcomeName(value){
  if(typeof value!=='string')return '';
  return value.replace(/\s+/g,' ').trim().slice(0,MAX_WELCOME_NAME);
}
function welcomeIdentity(){
  if(!appUnlocked)return null;
  if(currentUser?.id)return `uid:${currentUser.id}`;
  if(typeof currentUser?.email==='string'&&currentUser.email.trim())
    return `email:${currentUser.email.trim().toLowerCase()}`;
  if(currentLocalOwnerId)return `uid:${currentLocalOwnerId}`;
  return WELCOME_LOCAL_IDENTITY;
}
function welcomeStorageKey(prefix,identity=welcomeIdentity()){
  return identity?prefix+encodeURIComponent(identity):null;
}
function supabaseProfileName(){
  if(!currentUser)return '';
  const sources=[currentUser.user_metadata];
  if(Array.isArray(currentUser.identities))
    currentUser.identities.forEach(identity=>sources.push(identity?.identity_data));
  for(const source of sources){
    if(!source||typeof source!=='object')continue;
    const fullFromParts=[source.first_name,source.last_name]
      .map(part=>cleanWelcomeName(part)).filter(Boolean).join(' ');
    const candidates=[source.full_name,source.name,source.display_name,fullFromParts,source.first_name];
    for(const candidate of candidates){
      const name=cleanWelcomeName(candidate);
      if(name)return name;
    }
  }
  return '';
}
function localWelcomeName(){
  const key=welcomeStorageKey(WELCOME_NAME_PREFIX);
  if(!key)return '';
  try{return cleanWelcomeName(localStorage.getItem(key));}catch(_){return '';}
}
function welcomeNameDismissed(){
  const key=welcomeStorageKey(WELCOME_DISMISSED_PREFIX);
  if(!key)return false;
  try{return localStorage.getItem(key)==='1';}catch(_){return false;}
}
function hideWelcome(){
  const label=$('welcomeLabel');
  if(label){label.textContent='';label.classList.add('hidden');}
  $('welcomeNameForm')?.classList.add('hidden');
  if($('welcomeNameInput'))$('welcomeNameInput').value='';
  if($('welcomeNameMsg'))$('welcomeNameMsg').textContent='';
  const profileInput=$('profileNameInput');
  if(profileInput){profileInput.value='';profileInput.disabled=false;}
  if($('profileNameSaveBtn'))$('profileNameSaveBtn').disabled=false;
  if($('profileNameMsg'))$('profileNameMsg').textContent='';
}
function renderWelcome(){
  if(!welcomeIdentity()){hideWelcome();return;}
  const accountName=supabaseProfileName();
  const name=accountName||localWelcomeName();
  const label=$('welcomeLabel');
  if(label){
    label.textContent=name?`Bem-vindo, ${name}`:'Bem-vindo';
    label.classList.remove('hidden');
  }
  const showForm=!name&&!welcomeNameDismissed();
  $('welcomeNameForm')?.classList.toggle('hidden',!showForm);
  if(!showForm&&$('welcomeNameInput'))$('welcomeNameInput').value='';
  const profileInput=$('profileNameInput');
  if(profileInput&&document.activeElement!==profileInput)profileInput.value=name;
  if(profileInput)profileInput.disabled=Boolean(accountName);
  if($('profileNameSaveBtn'))$('profileNameSaveBtn').disabled=Boolean(accountName);
  const note=$('profileNameNote');
  if(note)note.textContent=accountName
    ? 'Este nome veio do perfil da sua conta e aparece no topo somente com o aplicativo aberto. Para alterá-lo, mude o nome no perfil da conta.'
    : 'Informe seu nome para aparecer no topo como “Bem-vindo, [nome]” somente com o aplicativo aberto na sua conta. O nome fica salvo neste aparelho, vinculado à sua conta, e some da tela ao sair. Deixe vazio e salve para remover o nome deste aparelho.';
}
function saveWelcomeName(name){
  const nameKey=welcomeStorageKey(WELCOME_NAME_PREFIX);
  const dismissedKey=welcomeStorageKey(WELCOME_DISMISSED_PREFIX);
  if(!nameKey||!dismissedKey)throw new Error('Entre na sua conta para salvar o nome.');
  if(name){
    localStorage.setItem(nameKey,name);
    localStorage.removeItem(dismissedKey);
  }else{
    localStorage.removeItem(nameKey);
    localStorage.setItem(dismissedKey,'1');
  }
}
function saveWelcomeNameFromTop(){
  const name=cleanWelcomeName($('welcomeNameInput')?.value||'');
  const msg=$('welcomeNameMsg');
  if(!name){
    if(msg)msg.textContent='Informe seu nome para salvar, ou toque em Agora não.';
    $('welcomeNameInput')?.focus();
    return;
  }
  try{saveWelcomeName(name);}
  catch(_){
    if(msg)msg.textContent='Não foi possível salvar o nome neste aparelho.';
    return;
  }
  renderWelcome();
}
function skipWelcomeName(){
  try{saveWelcomeName('');}catch(_){}
  renderWelcome();
}
function saveProfileName(){
  const msg=$('profileNameMsg');
  if(supabaseProfileName()){
    if(msg)msg.textContent='O nome exibido vem do perfil da sua conta.';
    return;
  }
  const name=cleanWelcomeName($('profileNameInput')?.value||'');
  try{saveWelcomeName(name);}
  catch(_){
    if(msg)msg.textContent='Não foi possível salvar o nome neste aparelho.';
    return;
  }
  renderWelcome();
  if(msg)msg.textContent=name
    ? `Pronto: o topo agora mostra “Bem-vindo, ${name}”.`
    : 'Pronto: nome removido deste aparelho.';
}
/* Cofre puramente local que vira conta (ou entra numa conta com a
   confirmação de posse do cofre): o nome local acompanha a conta
   uma única vez, para não perguntar de novo nem deixar o nome
   órfão para um futuro cofre local de outra pessoa. */
function migrateLocalWelcomeNameToAccount(){
  const identity=welcomeIdentity();
  if(!identity||identity===WELCOME_LOCAL_IDENTITY)return;
  try{
    const localNameKey=welcomeStorageKey(WELCOME_NAME_PREFIX,WELCOME_LOCAL_IDENTITY);
    const localDismissedKey=welcomeStorageKey(WELCOME_DISMISSED_PREFIX,WELCOME_LOCAL_IDENTITY);
    const localName=cleanWelcomeName(localStorage.getItem(localNameKey));
    const localDismissed=localStorage.getItem(localDismissedKey)==='1';
    if(!supabaseProfileName()&&!localWelcomeName()&&!welcomeNameDismissed()){
      if(localName)saveWelcomeName(localName);
      else if(localDismissed)saveWelcomeName('');
    }
    localStorage.removeItem(localNameKey);
    localStorage.removeItem(localDismissedKey);
  }catch(_){}
}
function forgetWelcomeName(){
  const keys=[
    welcomeStorageKey(WELCOME_NAME_PREFIX),
    welcomeStorageKey(WELCOME_DISMISSED_PREFIX),
    welcomeStorageKey(WELCOME_NAME_PREFIX,WELCOME_LOCAL_IDENTITY),
    welcomeStorageKey(WELCOME_DISMISSED_PREFIX,WELCOME_LOCAL_IDENTITY)
  ];
  try{keys.forEach(key=>{if(key)localStorage.removeItem(key);});}catch(_){}
}

/* UI: navegação e relatórios */
function openApp(){
  appUnlocked=true;
  $('lock')?.classList.add('hidden');$('app')?.classList.remove('hidden');
  renderWelcome();
  if($('cloudLabel'))$('cloudLabel').textContent=currentUser?'Conta protegida · Supabase conectado':'Modo local · alterações neste aparelho';
  if($('date'))$('date').value=today();
  if($('expenseMonth'))$('expenseMonth').value=currentMonth();
  if($('cardsMonth'))$('cardsMonth').value=currentMonth();
  if($('contasMonth'))$('contasMonth').value=currentMonth();
  if($('investmentReportMonth'))$('investmentReportMonth').value=currentMonth();
  render();
}
function showTab(tab){
  /* v15.6: contasMes e cartoes são painéis internos abertos pelos
     atalhos do Resumo; a barra inferior continua marcando Resumo. */
  const allowed=['home','planning','expenses','add','investments','settings','contasMes','cartoes'];
  if(!allowed.includes(tab))return;
  allowed.forEach(n=>$(n)?.classList.toggle('hidden',n!==tab));
  /* v15.12: a linha de pendente a pagar/a receber e os quadros
     Recebido/Pago do cabeçalho aparecem somente na aba Resumo
     (classe home-mode + CSS header .stats/#pendingSummary);
     nas demais abas somem. Não há linha de saldo previsto em
     nenhuma aba. */
  $('heroHeader')?.classList.toggle('home-mode',tab==='home');
  const navTab=(tab==='contasMes'||tab==='cartoes')?'home':tab;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab||(b.closest&&b.closest('nav')&&b.dataset.tab===navTab)));
  if(tab==='contasMes')renderHomePayments();
  if(tab==='cartoes')renderCardsMonth();
  if(tab==='planning')renderPlanning();
  if(tab==='expenses')renderExpenses();
  if(tab==='add')renderRecurringList();
  if(tab==='investments')renderInvestments();
  if(tab==='investments')renderInvestments();
}
window.showTab=showTab;
function statusLabel(i){return i.type==='in'?(i.status==='received'?'Recebido':'A receber'):(i.status==='paid'?'Pago':'A pagar');}
function recordHTML(item,actions=true,home=false){
  const toggleText=item.status==='pending'?(item.type==='in'?'Marcar recebido':'Marcar paga'):(item.type==='in'?'Voltar para a receber':'Voltar para pendente');
  const settlement=item.status!=='pending'&&validDate(item.settledAt)?` · ${item.type==='in'?'Recebido':'Pago'} em ${dateBR(item.settledAt)}`:'';
  const boughtRaw=validDate(item.purchaseDate)?item.purchaseDate:null;
  const bought=boughtRaw&&item.type==='out'?` · Comprado em ${dateBR(boughtRaw)}`:'';
  const parcel=parcelInfo(item);
  const parcelText=parcel?` · <span class="parcel-tag">Parcela ${parcel.index} de ${parcel.total}</span>`:'';
  const cardText=item.card?` · <span class="card-tag">Cartão: ${escapeHTML(item.card)}</span>`:'';
  const groupBtns=parcel?`<button class="mini secondary" data-action="edit-group" data-id="${escapeHTML(item.id)}">Editar grupo</button><button class="mini danger" data-action="delete-group" data-id="${escapeHTML(item.id)}">Excluir grupo</button>`:'';
  const homeBtns=item.abatimento?`<div class="record-actions"><button class="mini danger" data-action="delete" data-id="${escapeHTML(item.id)}">Excluir abatimento</button></div>`:`<div class="record-actions"><button class="mini secondary" data-action="toggle" data-id="${escapeHTML(item.id)}">${toggleText}</button></div>`;
  const fullBtns=item.abatimento?homeBtns:`<div class="record-actions"><button class="mini secondary" data-action="toggle" data-id="${escapeHTML(item.id)}">${toggleText}</button><button class="mini secondary" data-action="edit" data-id="${escapeHTML(item.id)}">Editar</button><button class="mini danger" data-action="delete" data-id="${escapeHTML(item.id)}">Excluir</button>${groupBtns}</div>`;
  const stateClass=item.type==='out'&&item.status==='paid'?' record-paid':(item.type==='in'&&item.status==='received'?' record-received':'');
  return `<article class="record${stateClass}"><div class="record-main"><div class="record-title">${escapeHTML(item.desc)}</div><small>${item.abatimento?`Abatimento da fatura de ${monthLabelBR(item.faturaMonth||item.date.slice(0,7))}`:`Vence: ${dateBR(item.date)}${bought}`}${settlement}${parcelText} · ${escapeHTML(item.category)}${cardText}</small><span class="status ${item.status==='pending'?'pending':'completed'}">${statusLabel(item)}</span></div><div class="record-side"><strong class="amount ${item.type}">${item.type==='in'?'+':'−'} ${money(item.value)}</strong>${home?homeBtns:(actions?fullBtns:'')}</div></article>`;
}
function monthRecords(ref=currentMonth()){return records.filter(i=>effectiveDate(i).slice(0,7)===ref);}
let homePaymentFilter='pending';

/* v15.1: totais por cartão, pelo mês de vencimento (data do
   lançamento). v15.3: o mês é o escolhido na pesquisa de
   painel "Cartões" (padrão: mês atual), então a soma dos
   cartões bate com o total do mês escolhido; no mesmo mês,
   bate também com "Falta pagar" e "Pago" de Contas por mês. */
function validMonthKey(v){
  if(!/^\d{4}-\d{2}$/.test(String(v||'')))return false;
  const m=Number(String(v).slice(5,7));
  return m>=1&&m<=12;
}
function monthLabelBR(month){
  const [y,m]=month.split('-').map(Number);
  return new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
}
function cardTotalsForMonth(month){
  const expenses=records.filter(i=>i.type==='out'&&i.date.slice(0,7)===month);
  /* v15.11: uma linha para "Sem cartão" + cada cartão conhecido da
     conta (dos lançamentos + genéricos), sem nomes fixos no código. */
  return ['',...knownCards()].map(card=>{
    const items=expenses.filter(i=>normalizeCard(i.card)===card&&!i.abatimento);
    const abat=records.filter(i=>i.abatimento&&i.faturaMonth===month&&normalizeCard(i.card)===card).reduce((s,i)=>s+i.value,0);
    return {
      card,
      pending:Math.max(0,items.filter(i=>i.status==='pending').reduce((s,i)=>s+i.value,0)-abat),
      paid:items.filter(i=>i.status==='paid').reduce((s,i)=>s+i.value,0)+abat,
      abatimento:abat,
      count:items.length
    };
  });
}
function renderCardsMonth(){
  const box=$('cardsMonthList');if(!box)return;
  const input=$('cardsMonth');
  const month=validMonthKey(input?.value)?input.value:currentMonth();
  if(input&&!input.value)input.value=month;
  if($('cardsMonthLabel'))$('cardsMonthLabel').textContent=`Mostrando ${monthLabelBR(month)}, pelo mês de vencimento.`;
  const rows=cardTotalsForMonth(month);
  const totalPending=rows.reduce((s,r)=>s+r.pending,0);
  const totalPaid=rows.reduce((s,r)=>s+r.paid,0);
  const totalCount=rows.reduce((s,r)=>s+r.count,0);
  box.innerHTML=rows.map(r=>`<div class="record"><div class="record-main"><div class="record-title">${escapeHTML(cardLabel(r.card))}</div><small>${r.count} lançamento${r.count===1?'':'s'} no mês${r.abatimento?` · abatimento parcial: ${money(r.abatimento)}`:''}</small>${r.card?`<div class="record-actions"><button class="mini secondary" data-action="abatimento" data-card="${escapeHTML(r.card)}" data-month="${month}">Abater pagamento parcial</button></div><div class="abatimento-form" hidden><label>Valor pago (R$)<input type="text" inputmode="decimal" data-abat-valor placeholder="0,00"></label><label>Data do pagamento<input type="date" data-abat-data value="${today()}"></label><div class="record-actions"><button class="mini" data-action="abatimento-confirmar" data-card="${escapeHTML(r.card)}" data-month="${month}">Confirmar abatimento</button><button class="mini secondary" data-action="abatimento-cancelar">Cancelar</button></div></div>`:''}</div><div class="record-side"><div class="card-totals"><span>A pagar: <strong>${money(r.pending)}</strong></span><span>Pago: <strong>${money(r.paid)}</strong></span></div></div></div>`).join('')
    +`<div class="record card-total-row"><div class="record-main"><div class="record-title">Total do mês</div><small>${totalCount} lançamento${totalCount===1?'':'s'} no mês</small></div><div class="record-side"><div class="card-totals"><span>A pagar: <strong>${money(totalPending)}</strong></span><span>Pago: <strong>${money(totalPaid)}</strong></span></div></div></div>`;
}
function renderHomePayments(){
  /* v15.6: o mês vem da pesquisa do painel Contas por mês
     (padrão: mês atual), pelo mês de vencimento. */
  const input=$('contasMonth');
  const month=validMonthKey(input?.value)?input.value:currentMonth();
  if(input&&!input.value)input.value=month;
  if($('contasMonthLabel'))$('contasMonthLabel').textContent=`Mostrando ${monthLabelBR(month)}, pelo mês de vencimento.`;
  const expenses=records.filter(i=>i.type==='out'&&i.date.slice(0,7)===month&&!i.abatimento);
  const abatimentos=records.filter(i=>i.abatimento&&i.faturaMonth===month);
  const abatTotal=abatimentos.reduce((s,i)=>s+i.value,0);
  const pending=expenses.filter(i=>i.status==='pending');
  const paid=[...expenses.filter(i=>i.status==='paid'),...abatimentos];
  const sum=items=>items.reduce((total,item)=>total+item.value,0);
  if($('homePendingValue'))$('homePendingValue').textContent=money(Math.max(0,sum(pending)-abatTotal));
  if($('homePaidValue'))$('homePaidValue').textContent=money(sum(paid));
  $('homePendingBtn')?.classList.toggle('active',homePaymentFilter==='pending');
  $('homePaidBtn')?.classList.toggle('active',homePaymentFilter==='paid');
  renderCardsMonth();
  const selected=homePaymentFilter==='pending'?pending:paid;
  const sorted=[...selected].sort((a,b)=>b.date.localeCompare(a.date));
  if($('homePaymentList')){
    $('homePaymentList').innerHTML=sorted.length
      ?sorted.map(item=>recordHTML(item,false,true)).join('')
      :`<p class="muted">${homePaymentFilter==='pending'?'Não há contas pendentes neste mês.':'Nenhuma conta paga neste mês.'}</p>`;
  }
}

function render(){
  if(!$('balance'))return;
  const list=monthRecords();
  const income=list.filter(i=>i.type==='in'&&i.status==='received').reduce((s,i)=>s+i.value,0);
  const expense=list.filter(i=>i.type==='out'&&i.status==='paid').reduce((s,i)=>s+i.value,0);
  const pendingIn=list.filter(i=>i.type==='in'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  const pendingOut=list.filter(i=>i.type==='out'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  if($('monthLabel'))$('monthLabel').textContent=new Date().toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  if($('balance'))$('balance').textContent=money(income-expense);
  if($('income'))$('income').textContent=money(income);
  if($('expense'))$('expense').textContent=money(expense);
  /* v15.12: pendente a pagar/a receber no cabeçalho, visível só
     na aba Resumo (classe home-mode no showTab). Sem linha de
     saldo previsto em nenhuma aba. */
  if($('pendingSummary'))$('pendingSummary').textContent=`Pendente: ${money(pendingOut)} a pagar · ${money(pendingIn)} a receber`;
  const dueMonthPaid=records.filter(i=>i.type==='out'&&i.status==='paid'&&effectiveDate(i).slice(0,7)===currentMonth()&&(i.abatimento?i.faturaMonth===currentMonth():i.date.slice(0,7)===currentMonth())).reduce((s,i)=>s+i.value,0);
  const otherMonthPaid=expense-dueMonthPaid;
  if($('paidBreakdown'))$('paidBreakdown').textContent=otherMonthPaid>0.004?`Contas deste mês pagas: ${money(dueMonthPaid)} · contas de outro mês pagas neste mês: ${money(otherMonthPaid)}`:`Contas deste mês pagas: ${money(dueMonthPaid)}`;
  /* v15.2: o card da meta saiu do Resumo; os elementos goalText/
     goalProgress/goalRing não existem mais no HTML e os acessos
     abaixo são protegidos. O dado da meta continua no cofre e a
     configuração continua na aba Planejar (goalPercent). */
  const target=income*goalPercent/100;
  if($('goalText'))$('goalText').textContent=`Meta: ${goalPercent}% da renda recebida (${money(target)}). Saldo realizado: ${money(income-expense)}.`;
  const goalPct=target>0?Math.max(0,Math.min(100,(income-expense)/target*100)):0;
  if($('goalProgress'))$('goalProgress').value=goalPct;
  if($('goalRing'))$('goalRing').style.setProperty('--p',`${goalPct}%`);
  if($('goalRingText'))$('goalRingText').textContent=`${Math.round(goalPct)}%`;
  if($('goalPercent'))$('goalPercent').value=goalPercent;
  renderCardOptions();
  renderHomePayments();
  renderDueSoon();
  renderBackupReminder();
  renderRecurringList();
  ensureRecurringForMonth(currentMonth());
  renderPlanning();renderExpenses();renderInvestments();
}
function getPlanIncome(){
  return records.filter(i=>i.type==='in'&&(i.status==='received'||i.status==='pending')&&i.date.slice(0,7)===currentMonth()).reduce((s,i)=>s+i.value,0);
}
function renderPlanning(){
  if(!$('planningList'))return;
  const registered=getPlanIncome(),income=registered>0?registered:Number(plan.income||0);
  if($('planIncome'))$('planIncome').value=income>0?income.toFixed(2):'';
  const total=CATEGORIES.reduce((s,c)=>s+Number(plan.percentages[c]||0),0);
  if($('planPercentTotal')){$('planPercentTotal').textContent=`Total distribuído: ${total.toLocaleString('pt-BR',{maximumFractionDigits:2})}%`;$('planPercentTotal').classList.toggle('warning-text',total>100.0001);}
  $('planningList').innerHTML=CATEGORIES.map(category=>{
    const percent=Number(plan.percentages[category]||0),budget=income*percent/100;
    const spent=records.filter(i=>i.type==='out'&&i.status==='paid'&&i.category===category&&effectiveDate(i).slice(0,7)===currentMonth()).reduce((s,i)=>s+i.value,0);
    const remaining=budget-spent,progress=budget>0?Math.max(0,Math.min(100,spent/budget*100)):0;
    return `<div class="plan-row"><div class="plan-head"><strong>${escapeHTML(category)}</strong><span data-plan-budget>${money(budget)}</span></div><div class="plan-inputs"><label>Percentual (%)<input type="number" min="0" max="100" step="0.01" inputmode="decimal" data-plan-category="${escapeHTML(category)}" data-plan-percent value="${percent}"></label><label>Valor previsto (R$)<input type="number" min="0" step="0.01" inputmode="decimal" data-plan-value="${escapeHTML(category)}" value="${budget.toFixed(2)}"></label></div><div class="muted plan-detail">Gasto realizado: ${money(spent)}<br>Disponível: <strong class="${remaining<0?'negative':''}">${money(remaining)}</strong></div><progress max="100" value="${progress}"></progress></div>`;
  }).join('');
}
function updatePlanTotal(){
  const fields=$('planningList')?.querySelectorAll('[data-plan-percent]')||[];
  const total=Array.from(fields).reduce((s,f)=>s+(Number(f.value)||0),0);
  if($('planPercentTotal')){$('planPercentTotal').textContent=`Total distribuído: ${total.toLocaleString('pt-BR',{maximumFractionDigits:2})}%`;$('planPercentTotal').classList.toggle('warning-text',total>100.0001);}
}
function handlePlanInput(event){
  const field=event.target;if(!(field instanceof HTMLInputElement))return;
  const income=Number($('planIncome')?.value||0);
  const category=field.dataset.planCategory||field.dataset.planValue;
  if(!category||!CATEGORIES.includes(category))return;
  const row=field.closest('.plan-row'),pf=row?.querySelector('[data-plan-percent]'),vf=row?.querySelector('[data-plan-value]'),label=row?.querySelector('[data-plan-budget]');
  if(field.hasAttribute('data-plan-percent')){const p=Number(field.value||0);if(vf)vf.value=(income*p/100).toFixed(2);if(label)label.textContent=money(income*p/100);}
  else{const amount=Number(field.value||0),p=income>0?amount/income*100:0;if(pf)pf.value=p.toFixed(2);if(label)label.textContent=money(amount);}
  updatePlanTotal();
}
function renderExpenses(){
  if(!$('expenseList'))return;
  const selected=$('expenseMonth')?.value||currentMonth(),query=($('expenseSearch')?.value||'').trim().toLocaleLowerCase('pt-BR');
  const catFilter=$('expenseCategory')?.value||'',statusFilter=$('expenseStatus')?.value||'';
  /* v15.3: sem filtro por cartão na aba Gastos — cada gasto continua
     discriminado com o cartão na linha de detalhes, e o total por
     cartão/mês fica na pesquisa de "Cartões do mês" do Resumo. A
     pesquisa por texto continua encontrando pelo nome do cartão. */
  const filtered=records.filter(i=>(i.abatimento?i.faturaMonth===selected:i.date.slice(0,7)===selected)&&(!query||i.desc.toLocaleLowerCase('pt-BR').includes(query)||i.category.toLocaleLowerCase('pt-BR').includes(query)||(i.card||'').toLocaleLowerCase('pt-BR').includes(query))&&(!catFilter||i.category===catFilter)&&(!statusFilter||i.status===statusFilter)).sort((a,b)=>{
    const aPaid=a.type==='out'&&a.status==='paid'?1:0;
    const bPaid=b.type==='out'&&b.status==='paid'?1:0;
    return aPaid-bPaid||b.date.localeCompare(a.date);
  });
  const toPay=filtered.filter(i=>i.type==='out'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  const toReceive=filtered.filter(i=>i.type==='in'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  const paidFiltered=filtered.filter(i=>i.type==='out'&&i.status==='paid').reduce((s,i)=>s+i.value,0);
  const receivedFiltered=filtered.filter(i=>i.type==='in'&&i.status==='received').reduce((s,i)=>s+i.value,0);
  /* v15.8: totais previstos do mês selecionado na aba Gastos,
     somando tudo que já está registrado naquele mês (pela data
     do lançamento, igual à lista): gasto previsto = pago + a
     pagar; recebimento previsto = recebido + a receber. Não
     dependem da pesquisa por texto/categoria/situação. */
  const monthItems=records.filter(i=>i.date.slice(0,7)===selected);
  const gastoPrevisto=monthItems.filter(i=>i.type==='out').reduce((sum,i)=>sum+i.value,0);
  const recebimentoPrevisto=monthItems.filter(i=>i.type==='in').reduce((sum,i)=>sum+i.value,0);
  if($('expensePrevistoOut'))$('expensePrevistoOut').textContent=money(gastoPrevisto);
  if($('expensePrevistoIn'))$('expensePrevistoIn').textContent=money(recebimentoPrevisto);
  if($('expenseTotals'))$('expenseTotals').textContent=`${filtered.length} lançamento${filtered.length===1?'':'s'} · A pagar: ${money(toPay)} · Pago: ${money(paidFiltered)} · A receber: ${money(toReceive)} · Recebido: ${money(receivedFiltered)}`;
  $('expenseList').innerHTML=filtered.length?filtered.map(i=>recordHTML(i,true)).join(''):'<p class="muted">Nenhuma conta encontrada neste mês.</p>';
  ensureRecurringForMonth(selected);
  renderRecurringList();
}

/* Lançamentos */
function resetEntryForm(){
  editingId=null;
  if($('entryTitle'))$('entryTitle').textContent='Novo lançamento';
  if($('saveBtn'))$('saveBtn').textContent='Salvar lançamento';
  if($('desc'))$('desc').value='';
  if($('value'))$('value').value='';
  if($('date'))$('date').value=today();
  if($('type'))$('type').value='out';
  if($('category'))$('category').value='Moradia';
  if($('recordCardCustom'))$('recordCardCustom').value='';
  renderCardOptions('');
  if($('recordStatus'))$('recordStatus').value='pending';
  if($('installments'))$('installments').value='1';
  if($('recurringCheckbox'))$('recurringCheckbox').checked=false;
}
function editRecord(id){
  const item=records.find(i=>i.id===id);if(!item)return;
  editingId=id;
  $('entryTitle').textContent='Editar lançamento';$('saveBtn').textContent='Salvar alterações';
  $('desc').value=item.desc;$('value').value=item.value;$('date').value=item.date;
  $('type').value=item.type;$('category').value=item.category;$('recordStatus').value=item.status;
  if($('recordCardCustom'))$('recordCardCustom').value='';
  renderCardOptions(normalizeCard(item.card));
  if($('installments'))$('installments').value='1';
  if($('recurringCheckbox'))$('recurringCheckbox').checked=item.recurring===true;
  showTab('add');
}
async function saveRecord(){
  const desc=$('desc').value.trim(),value=Number($('value').value),date=$('date').value||today(),type=$('type').value,status=$('recordStatus').value;
  if(!desc||desc.length>300)return alert('Informe uma descrição válida, com até 300 caracteres.');
  if(!Number.isFinite(value)||value<=0)return alert('Informe um valor maior que zero.');
  if(!validDate(date))return alert('Informe uma data válida.');
  if(!['in','out'].includes(type))return alert('Selecione o tipo do lançamento.');
  if(!['pending','paid','received'].includes(status)||(type==='out'&&status==='received')||(type==='in'&&status==='paid'))return alert('A situação não corresponde ao tipo do lançamento.');
  const installmentsRaw=Number($('installments')?.value||1);
  const installments=editingId?1:(Number.isInteger(installmentsRaw)&&installmentsRaw>=1&&installmentsRaw<=60?installmentsRaw:1);
  const recurring=Boolean($('recurringCheckbox')?.checked);
  const category=$('category').value||'Outros';
  const card=selectedCardFromForm();
  if($('recordCard')?.value===CUSTOM_CARD_VALUE&&!card)return alert('Digite o nome do cartão (até 60 caracteres) ou escolha uma opção da lista.');
  const old=records,existing=editingId?records.find(i=>i.id===editingId):null;
  if(existing){
    const settledAt=status==='pending'?null:(existing.status!=='pending'&&validDate(existing.settledAt)?existing.settledAt:today());
    const entry={id:existing.id,desc,value,type,category,card,date,status,settledAt,updatedAt:Date.now(),purchaseDate:existing.purchaseDate,groupId:existing.groupId,recurring};
    records=records.map(i=>i.id===existing.id?entry:i);
  }else if(installments>1){
    const groupId=randomId();
    const parts=splitInstallments(value,installments);
    const entries=parts.map((part,i)=>({id:randomId(),desc:`${desc} - parcela ${i+1}/${installments}`,value:part,type,category,card,date:addMonthsClamped(date,i),status:'pending',settledAt:null,updatedAt:Date.now(),groupId,recurring:false}));
    records=[...records,...entries];
  }else{
    const settledAt=status==='pending'?null:today();
    const entry={id:randomId(),desc,value,type,category,card,date,status,settledAt,updatedAt:Date.now(),purchaseDate:today(),groupId:recurring?randomId():undefined,recurring};
    records=[...records,entry];
  }
  try{
    await persist();
    resetEntryForm();
    if($('expenseMonth'))$('expenseMonth').value=date.slice(0,7);
    showTab('expenses');render();
  }catch(e){
    records=old;
    alert(`Não foi possível salvar: ${e.message}`);
  }
}
async function handleRecordAction(event){
  const button=event.target.closest('button[data-action]');if(!button)return;
  if(button.dataset.action==='abatimento'){
    const form=button.closest('.record')?.querySelector('.abatimento-form');
    if(form){form.hidden=!form.hidden;if(!form.hidden)form.querySelector('[data-abat-valor]')?.focus();}
    return;
  }
  if(button.dataset.action==='abatimento-cancelar'){
    const form=button.closest('.abatimento-form');if(form)form.hidden=true;
    return;
  }
  if(button.dataset.action==='abatimento-confirmar'){
    const card=button.dataset.card,month=button.dataset.month;
    const form=button.closest('.abatimento-form');
    const raw=form?.querySelector('[data-abat-valor]')?.value||'';
    const value=Number(String(raw).replace(/\./g,'').replace(',','.'));
    if(!Number.isFinite(value)||value<=0)return alert('Informe um valor maior que zero.');
    const dateRaw=form?.querySelector('[data-abat-data]')?.value||'';
    if(!validDate(dateRaw))return alert('Informe a data do pagamento.');
    const old=records;
    records=[...records,{id:randomId(),desc:`Abatimento fatura ${card}`,value,type:'out',category:'Contas',card,date:dateRaw,status:'paid',settledAt:dateRaw,updatedAt:Date.now(),abatimento:true,faturaMonth:month}];
    try{await persist();render();alert(`Abatimento de ${money(value)} lançado na fatura ${cardLabel(card)} de ${monthLabelBR(month)}.`);}
    catch(e){records=old;alert(`Não foi possível lançar o abatimento: ${e.message}`);}
    return;
  }
  const id=button.dataset.id,item=records.find(i=>i.id===id);if(!item)return;
  if(button.dataset.action==='edit')return editRecord(id);
  if(button.dataset.action==='delete-group'){
    const info=parcelInfo(item);if(!info)return;
    if(!confirm(`Excluir as ${info.total} parcelas de "${stripParcelSuffix(item.desc)}"? Esta ação não poderá ser desfeita.`))return;
    const old=records,oldDeleted=deletedIds;
    const ids=new Set(info.siblings.map(s=>s.id));
    records=records.filter(i=>!ids.has(i.id));deletedIds=[...new Set([...deletedIds,...ids])].slice(-100000);
    try{await persist();render();}
    catch(e){records=old;deletedIds=oldDeleted;alert(`Não foi possível excluir: ${e.message}`);}
    return;
  }
  if(button.dataset.action==='edit-group'){
    const info=parcelInfo(item);if(!info)return;
    const base=prompt('Nova descrição do grupo de parcelas:',stripParcelSuffix(item.desc));
    if(base===null||!base.trim())return;
    const totalRaw=prompt('Novo valor total do grupo (R$) — deixe igual para só renomear:',String(info.siblings.reduce((s,s2)=>s+s2.value,0).toFixed(2)));
    const old=records;
    let values=null;
    if(totalRaw!==null&&totalRaw.trim()!==''){
      const total=Number(totalRaw.replace(',','.'));
      if(!Number.isFinite(total)||total<=0)return alert('Informe um valor total maior que zero.');
      values=splitInstallments(total,info.total);
    }
    records=records.map(r=>{
      const pos=info.siblings.findIndex(s=>s.id===r.id);if(pos<0)return r;
      return {...r,desc:`${base.trim()} - parcela ${pos+1}/${info.total}`,value:values?values[pos]:r.value,updatedAt:Date.now()};
    });
    try{await persist();render();}
    catch(e){records=old;alert(`Não foi possível editar o grupo: ${e.message}`);}
    return;
  }
  if(button.dataset.action==='delete'){
    if(!confirm(`Excluir "${item.desc}"? Esta ação não poderá ser desfeita.`))return;
    const old=records,oldDeleted=deletedIds;
    records=records.filter(i=>i.id!==id);deletedIds=[...new Set([...deletedIds,id])].slice(-100000);
    try{await persist();render();}
    catch(e){records=old;deletedIds=oldDeleted;alert(`Não foi possível excluir: ${e.message}`);}
    return;
  }
  if(button.dataset.action==='toggle'){
    const old={...item};item.status=item.status==='pending'?(item.type==='in'?'received':'paid'):'pending';
    item.settledAt=item.status==='pending'?null:today();item.updatedAt=Date.now();
    try{await persist();render();}
    catch(e){Object.assign(item,old);alert(`Não foi possível atualizar: ${e.message}`);}
  }
}

/* Investimentos — carteira, aportes, resgates e rendimentos estimados. */
let editingInvestmentId=null;
let investmentRatesCache={};
function investmentDeposits(item){return [{kind:'deposit',value:item.amount,date:item.date},...(item.movements||[]).filter(m=>m.kind==='deposit')].sort((a,b)=>a.date.localeCompare(b.date));}
function investmentWithdrawals(item){return (item.movements||[]).filter(m=>m.kind==='withdrawal').sort((a,b)=>a.date.localeCompare(b.date));}
function investmentPrincipal(item){return investmentDeposits(item).reduce((s,m)=>s+m.value,0)-investmentWithdrawals(item).reduce((s,m)=>s+m.value,0);}
function investmentDays(a,b){
  if(!validDate(a)||!validDate(b)||b<=a)return 0;
  return Math.floor((Date.parse(`${b}T12:00:00Z`)-Date.parse(`${a}T12:00:00Z`))/86400000);
}
function irRate(days){
  if(days<=180)return 0.225;
  if(days<=360)return 0.20;
  if(days<=720)return 0.175;
  return 0.15;
}
function investmentIsTaxExempt(item){
  /* Somente LCI, LCA e poupança são tratadas como isentas nesta regra. */
  return ['lci','lca','poupanca'].includes(String(item.type||'').toLowerCase());
}
function investmentValuationDate(item,asOf=today()){
  const requested=validDate(asOf)?asOf:today();
  /* Antes da data da aplicação, o saldo histórico deve ser zero.
     Retornar item.date aqui fazia o relatório mensal contar o aporte
     como saldo existente no dia anterior à aplicação. */
  if(requested<item.date)return requested;
  return item.maturity&&item.maturity<requested?item.maturity:requested;
}
async function loadInvestmentCDI(){
  const start=investments.filter(x=>x.mode==='cdi').map(x=>x.date).filter(validDate).sort()[0];
  if(!start)return;
  const todayKey=today();
  const loadKey=`${start}:${todayKey}`;
  /* Evita repetição infinita de consultas após uma falha. A nova tentativa
     ocorre por ação explícita do usuário ou quando a conexão voltar. */
  if(investmentRatesCache.loadedFor===loadKey||
     investmentRatesCache.loadingFor===loadKey||
     investmentRatesCache.failedFor===loadKey)return;
  investmentRatesCache.loadingFor=loadKey;
  try{
    const parseISO=(value)=>{
      const [y,m,d]=value.split('-').map(Number);
      return new Date(Date.UTC(y,m-1,d));
    };
    const formatBCB=(date)=>`${String(date.getUTCDate()).padStart(2,'0')}/${String(date.getUTCMonth()+1).padStart(2,'0')}/${date.getUTCFullYear()}`;
    const from=parseISO(start),to=parseISO(todayKey);
    if(!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||from>to)throw new Error('Período de consulta CDI inválido.');
    const fetched={};
    /* A API SGS limita cada consulta diária a no máximo dez anos.
       Dividimos em janelas inferiores a esse limite para preservar históricos longos. */
    let cursor=new Date(from);
    while(cursor<=to){
      const chunkEnd=new Date(cursor);
      chunkEnd.setUTCFullYear(chunkEnd.getUTCFullYear()+9);
      chunkEnd.setUTCDate(chunkEnd.getUTCDate()-1);
      if(chunkEnd>to)chunkEnd.setTime(to.getTime());
      const url=`https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${encodeURIComponent(formatBCB(cursor))}&dataFinal=${encodeURIComponent(formatBCB(chunkEnd))}`;
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok)throw new Error(`Consulta CDI indisponível (HTTP ${response.status}) no período ${formatBCB(cursor)} a ${formatBCB(chunkEnd)}.`);
      const data=await response.json();
      if(!Array.isArray(data))throw new Error('A série CDI retornou um formato inesperado.');
      for(const row of data){
        const [rd,rm,ry]=String(row.data||'').split('/');
        const key=`${ry}-${rm}-${rd}`;
        const raw=String(row.valor??'').trim().replace(',','.');
        const rate=Number(raw);
        if(validDate(key)&&raw!==''&&Number.isFinite(rate)&&rate>=0)fetched[key]=rate;
      }
      cursor=new Date(chunkEnd);
      cursor.setUTCDate(cursor.getUTCDate()+1);
    }
    const keys=Object.keys(fetched).sort();
    if(!keys.length)throw new Error('O Banco Central não retornou observações CDI para o período solicitado.');
    for(const key of Object.keys(investmentRatesCache))if(/^\d{4}-\d{2}-\d{2}$/.test(key))delete investmentRatesCache[key];
    Object.assign(investmentRatesCache,fetched);
    investmentRatesCache.latest=fetched[keys[keys.length-1]];
    investmentRatesCache.loadedFor=loadKey;
    investmentRatesCache.lastError=null;
    delete investmentRatesCache.failedFor;
  }catch(error){
    /* Não marca a consulta como concluída: uma tentativa posterior poderá repetir. */
    investmentRatesCache.lastError=error?.message||'Falha ao consultar CDI.';
    investmentRatesCache.failedFor=loadKey;
    console.warn('[MCF] Não foi possível atualizar a série CDI do Banco Central:',error);
  }finally{
    if(investmentRatesCache.loadingFor===loadKey)delete investmentRatesCache.loadingFor;
  }
}
async function retryInvestmentCDI(){
  delete investmentRatesCache.failedFor;
  investmentRatesCache.lastError=null;
  const button=$('investmentCdiRetry');
  if(button){button.disabled=true;button.textContent='Atualizando CDI...';}
  try{
    await loadInvestmentCDI();
  }finally{
    if(button){button.disabled=false;button.textContent='Tentar atualizar CDI';}
    renderInvestments();
  }
}
function investmentPeriodEnd(startDate,period,anchorDay=null,anchorMonth=null){
  if(!validDate(startDate))return startDate;
  const [year,month,day]=startDate.split('-').map(Number);
  const targetDay=Number.isInteger(anchorDay)?anchorDay:day;
  const targetMonth=Number.isInteger(anchorMonth)?anchorMonth:month;
  const date=new Date(Date.UTC(year,month-1,day));
  if(period==='daily')date.setUTCDate(date.getUTCDate()+1);
  else if(period==='weekly')date.setUTCDate(date.getUTCDate()+7);
  else if(period==='monthly'){
    const nextMonth=date.getUTCMonth()+1;
    date.setUTCDate(1);
    date.setUTCMonth(nextMonth);
    const lastDay=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    date.setUTCDate(Math.min(targetDay,lastDay));
  }else if(period==='annual'){
    date.setUTCFullYear(date.getUTCFullYear()+1);
    date.setUTCMonth(targetMonth-1);
    const lastDay=new Date(Date.UTC(date.getUTCFullYear(),targetMonth,0)).getUTCDate();
    date.setUTCDate(Math.min(targetDay,lastDay));
  }else date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
function investmentPeriodDailyRate(item,cdiDailyPercent,periodStart,periodEnd){
  /* Taxa diária de ACRÉSCIMO sobre o capital já capitalizado (lot.value),
     nunca sobre o rendimento ainda não capitalizado do período corrente.
     É essa regra que faz a apuração (diária/semanal/mensal/anual) mudar o
     bruto: dentro do período o rendimento acumula de forma linear sobre a
     base capitalizada; só ao fim do período ele é incorporado ao capital
     e passa a render no período seguinte. */
  if(item.mode==='cdi'){
    if(!Number.isFinite(cdiDailyPercent)||cdiDailyPercent<0)return 0;
    /* BCB SGS 12: a taxa CDI diária é informada em percentual, por dia
       útil, já publicada. O contrato de 120% do CDI remunera 1,20 vezes
       a taxa diária publicada (não uma potência do fator diário).
       Dias sem taxa publicada (fim de semana/feriado) rendem zero aqui:
       nenhuma taxa é inventada. */
    const multiplier=Number(item.rate||0)/100;
    if(!Number.isFinite(multiplier)||multiplier<0)return 0;
    return (cdiDailyPercent*multiplier)/100;
  }
  /* Modo fixo/principal: a taxa do usuário é efetiva para o período
     selecionado e é apropriada de forma linear (pro-rata) dentro dele:
     taxa_do_período × dias_corridos / dias_totais_do_período.
     Ao fim do período o rendimento total é exatamente a taxa informada,
     sem composição diária dentro do período. */
  const periodRate=Number(item.rate||0)/100;
  const days=investmentDays(periodStart,periodEnd);
  if(!Number.isFinite(periodRate)||periodRate<0||days<=0)return 0;
  return periodRate/days;
}
function investmentLotsAtDate(item,asOf=today()){
  const valuationDate=investmentValuationDate(item,asOf);
  const events=[
    ...investmentDeposits(item).map(x=>({...x,kind:'deposit'})),
    ...investmentWithdrawals(item).map(x=>({...x,kind:'withdrawal'}))
  ].filter(x=>x.date<=valuationDate).sort((a,b)=>a.date.localeCompare(b.date));
  const lots=[];
  let cursor=0,realizedTax=0;
  const days=investmentDays(item.date,valuationDate);

  for(let day=0;day<=days;day++){
    const dt=new Date(`${item.date}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate()+day);
    const key=dt.toISOString().slice(0,10);

    /* Aportes e resgates são processados na própria data do evento. */
    while(cursor<events.length&&events[cursor].date===key){
      const event=events[cursor++];
      if(event.kind==='deposit'){
        const [anchorYear,anchorMonth,anchorDay]=event.date.split('-').map(Number);
        const next=investmentPeriodEnd(event.date,item.period,anchorDay,anchorMonth);
        lots.push({
          principal:event.value,
          value:event.value,
          periodValue:event.value,
          periodAccrued:0,
          date:event.date,
          periodStart:event.date,
          periodAnchorDay:anchorDay,
          periodAnchorMonth:anchorMonth,
          nextCapitalizationDate:next
        });
        continue;
      }

      let remaining=event.value;
      for(const lot of lots){
        if(remaining<=0.0000001)break;
        /* Um resgate encerra o período em curso e inclui o rendimento
           acumulado até a véspera do resgate no saldo resgatável. */
        lot.value=Number(lot.periodValue??lot.value);
        lot.periodValue=lot.value;
        lot.periodAccrued=0;
        lot.periodStart=event.date;
        const [eventYear,eventMonth,eventDay]=event.date.split('-').map(Number);
        lot.periodAnchorDay=eventDay;
        lot.periodAnchorMonth=eventMonth;
        lot.nextCapitalizationDate=investmentPeriodEnd(event.date,item.period,eventDay,eventMonth);
        const available=Math.max(0,lot.value);
        const take=Math.min(available,remaining);
        if(take<=0)continue;
        const ratio=available>0?take/available:0;
        const principalTaken=lot.principal*ratio;
        const gainTaken=Math.max(0,take-principalTaken);
        if(!investmentIsTaxExempt(item)){
          realizedTax+=gainTaken*irRate(investmentDays(lot.date,event.date));
        }
        lot.value-=take;
        lot.periodValue=lot.value;
        lot.periodAccrued=0;
        lot.principal-=principalTaken;
        remaining-=take;
      }
      if(remaining>0.01){
        throw new Error(`O resgate de ${money(event.value)} em ${dateBR(event.date)} supera o saldo disponível nessa data.`);
      }
    }

    /* A data de avaliação é inclusiva para capitalizações que vencem hoje,
       mas não acrescenta rendimento de um dia que ainda não terminou. */
    for(const lot of lots){
      if(lot.value<=0)continue;
      /* while (e não if): garante que todos os períodos vencidos até hoje
         sejam capitalizados, mesmo que mais de um tenha vencido. */
      let capGuard=0;
      while(key>=lot.nextCapitalizationDate&&capGuard++<10000){
        const nextStart=lot.nextCapitalizationDate;
        lot.value=Number(lot.periodValue??lot.value);
        lot.periodValue=lot.value;
        lot.periodAccrued=0;
        lot.periodStart=nextStart;
        const nextEnd=investmentPeriodEnd(
          lot.periodStart,item.period,lot.periodAnchorDay,lot.periodAnchorMonth
        );
        if(!validDate(nextEnd)||nextEnd<=lot.periodStart)break;
        lot.nextCapitalizationDate=nextEnd;
      }
    }
    if(key===valuationDate)break;

    const cdiRate=item.mode==='cdi'?investmentRatesCache[key]:undefined;
    for(const lot of lots){
      if(lot.value<=0)continue;
      const dailyRate=investmentPeriodDailyRate(
        item,cdiRate,lot.periodStart,lot.nextCapitalizationDate
      );
      if(dailyRate<=0)continue;
      /* CORREÇÃO (BCB SGS 12 + apuração): o rendimento do dia é calculado
         SOBRE O CAPITAL JÁ CAPITALIZADO (lot.value), e SOMADO ao rendimento
         acumulado do período corrente — nunca composto sobre esse rendimento
         ainda não capitalizado. Antes era periodValue *= (1+dailyRate), o
         que compunha diariamente dentro do período e fazia a apuração
         (diária/mensal/anual) dar sempre o mesmo bruto.
         - CDI: periodAccrued += value × taxa_CDI_do_dia × % do CDI.
           A soma das taxas do BCB no período, aplicada à base
           capitalizada, é o rendimento do período (B3 Caderno de Fórmulas:
           fator acumulado = produto dos fatores diários; com apuração
           diária o produto é aplicado dia a dia; com apuração mais longa
           a soma diária sobre a base capitalizada é a apropriação do
           período, capitalizada só no vencimento do período).
         - Fixo: periodAccrued += value × taxa_do_período / dias_do_período
           (pro-rata linear; ao fim do período, exatamente a taxa).
         periodValue (bruto do lote) = value (capitalizado) + periodAccrued.
         A data da aplicação conta (a taxa do dia da aplicação é aplicada,
         pois o loop só para na data da avaliação); a data da avaliação não
         conta (o break acima impede aplicar a taxa desse dia). */
      lot.periodAccrued=Number(lot.periodAccrued||0)+Number(lot.value)*dailyRate;
      lot.periodValue=Number(lot.value)+Number(lot.periodAccrued);
    }
  }

  return {
    lots:lots.filter(l=>l.value>0.000001||Number(l.periodValue||0)>0.000001),
    realizedTax
  };
}
function investmentGross(item,asOf=today()){
  if(item.type==='cripto'){
    /* Cripto: valor atual = quantidade x cotação automática em BRL
       (último preço conhecido; sem cotação, usa o preço de compra,
       nunca zera). Sem CDI, sem apuração e sem IR de renda fixa:
       profit pode ser negativo e net = gross. Assim os totais da
       carteira seguem coerentes: líquido = aplicado + rendimento
       bruto - IR (o IR continua só da renda fixa). */
    const capital=Number(item.amount)||0;
    const quantity=Number(item.crypto?.quantity)||0;
    const quote=cryptoQuoteFor(item.crypto?.symbol);
    const price=quote?quote.price:(Number(item.crypto?.buyPrice)||0);
    const beforePurchase=validDate(asOf)&&asOf<item.date;
    const gross=beforePurchase?0:quantity*price;
    const cap=beforePurchase?0:capital;
    const profit=gross-cap;
    return {gross,capital:cap,capitalized:gross,baseCapitalizada:gross,profit,balance:gross,
      tax:0,realizedTax:0,netProfit:profit,net:gross,
      cryptoPrice:price,cryptoQuoteAt:quote?quote.at:null,cryptoQuoteStale:!quote};
  }
  const valuationDate=investmentValuationDate(item,asOf);
  const state=investmentLotsAtDate(item,valuationDate);
  const lots=state.lots;
  /* Coerência entre as quatro informações exibidas (versão 14.8):
     - Capital aplicado (capital) = principal ainda aplicado.
     - Capital bruto capitalizado (capitalized) = capital + rendimento bruto.
     - Rendimento bruto acumulado (profit) = capitalized - capital.
     - Líquido (net) = capitalized - IR estimado; rendimento líquido
       (netProfit) = profit - IR estimado.
     Por isso capitalized É o gross, nunca a base interna de cálculo.
     A base interna (baseCapitalizada = soma de lot.value) só serve para
     calcular o rendimento do período corrente — ela só incorpora o
     rendimento na data de apuração — e NÃO é exibida como capitalizado,
     porque exibi-la quebrava as identidades acima: capital + profit
     não batia com o capitalizado, e capitalizado - IR não batia com o
     líquido. periodValue = value (base) + periodAccrued. */
  const gross=lots.reduce((sum,lot)=>sum+Number(lot.periodValue??lot.value),0);
  const capital=lots.reduce((sum,lot)=>sum+lot.principal,0);
  const baseCapitalizada=lots.reduce((sum,lot)=>sum+lot.value,0);
  const capitalized=gross;
  const profit=Math.max(0,gross-capital);

  /*
   * IR estimado da carteira incide somente sobre o lucro ainda aplicado.
   * O imposto de resgates anteriores (realizedTax) é histórico e não pode ser
   * somado novamente ao imposto do saldo remanescente.
   * Cada aporte usa sua própria data para a alíquota regressiva.
   */
  let tax=0;
  if(!investmentIsTaxExempt(item)){
    for(const lot of lots){
      const lotGross=Number(lot.periodValue??lot.value);
      const gain=Math.max(0,lotGross-lot.principal);
      tax+=gain*irRate(investmentDays(lot.date,valuationDate));
    }
  }
  return {
    gross,capital,capitalized,baseCapitalizada,profit,balance:gross,
    tax,realizedTax:state.realizedTax||0,
    netProfit:profit-tax,net:gross-tax
  };
}
function investmentTax(item,profit,asOf=today()){
  /* Mantém a assinatura usada pela interface; devolve o IR estimado real da carteira. */
  return investmentGross(item,asOf).tax;
}
function investmentSummary(item){return investmentGross(item);}

/* ===== Cripto (v15.12) — cotação automática em BRL =====
   Fonte primária: Coinbase (preço spot SIGLA-BRL, sem chave, CORS
   aberto). Reserva: CoinGecko para siglas conhecidas. O último
   preço de cada moeda fica guardado só neste aparelho
   (localStorage), fora do cofre: cotação não é dado da conta e
   não sincroniza. Sem internet/falha, usa o último preço
   conhecido e avisa; nunca zera o investimento. */
const CRYPTO_QUOTES_KEY='mcf-crypto-quotes';
const CRYPTO_COINGECKO_IDS={BTC:'bitcoin',ETH:'ethereum',SOL:'solana',XRP:'ripple',ADA:'cardano',DOGE:'dogecoin',LTC:'litecoin',USDC:'usd-coin',USDT:'tether',BNB:'binancecoin',DOT:'polkadot',MATIC:'matic-network',LINK:'chainlink',AVAX:'avalanche-2',SHIB:'shibainu',TRX:'tron',NEAR:'near',ATOM:'cosmos',UNI:'uniswap',XLM:'stellar'};
const CRYPTO_NAMES={BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana',XRP:'XRP',ADA:'Cardano',DOGE:'Dogecoin',LTC:'Litecoin',USDC:'USD Coin',USDT:'Tether',BNB:'BNB',DOT:'Polkadot',LINK:'Chainlink',AVAX:'Avalanche'};
let cryptoQuotesCache=null;
let cryptoQuotesState={loading:false,lastError:null,lastAttemptAt:0};
function cryptoQuotesLoad(){
  if(cryptoQuotesCache)return cryptoQuotesCache;
  cryptoQuotesCache={};
  try{
    const raw=JSON.parse(localStorage.getItem(CRYPTO_QUOTES_KEY)||'{}');
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
      for(const [symbol,q] of Object.entries(raw)){
        const price=Number(q?.price),at=Number(q?.at);
        if(/^[A-Z0-9]{2,10}$/.test(symbol)&&Number.isFinite(price)&&price>0&&Number.isFinite(at)&&at>0)cryptoQuotesCache[symbol]={price,at};
      }
    }
  }catch(_){cryptoQuotesCache={};}
  return cryptoQuotesCache;
}
function cryptoQuotesSave(){
  try{localStorage.setItem(CRYPTO_QUOTES_KEY,JSON.stringify(cryptoQuotesLoad()));}catch(_){}
}
function cryptoQuoteFor(symbol){
  if(!symbol)return null;
  return cryptoQuotesLoad()[String(symbol).toUpperCase()]||null;
}
function cryptoSymbolsInUse(){
  return [...new Set(investments.filter(x=>x.type==='cripto'&&x.crypto?.symbol).map(x=>x.crypto.symbol))];
}
async function fetchCryptoQuoteCoinbase(symbol){
  const response=await fetch(`https://api.coinbase.com/v2/prices/${encodeURIComponent(symbol)}-BRL/spot`,{cache:'no-store'});
  if(!response.ok)throw new Error(`Coinbase HTTP ${response.status}`);
  const data=await response.json();
  const price=Number(data?.data?.amount);
  if(!Number.isFinite(price)||price<=0)throw new Error('Coinbase sem preço válido.');
  return price;
}
async function fetchCryptoQuotesCoinGecko(symbols){
  const ids=symbols.map(sym=>CRYPTO_COINGECKO_IDS[sym]).filter(Boolean);
  if(!ids.length)return {};
  const response=await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(','))}&vs_currencies=brl`,{cache:'no-store'});
  if(!response.ok)throw new Error(`CoinGecko HTTP ${response.status}`);
  const data=await response.json();
  const out={};
  for(const sym of symbols){
    const id=CRYPTO_COINGECKO_IDS[sym];
    const price=Number(id?data?.[id]?.brl:NaN);
    if(Number.isFinite(price)&&price>0)out[sym]=price;
  }
  return out;
}
async function loadCryptoQuotes(force=false){
  const symbols=cryptoSymbolsInUse();
  if(!symbols.length||cryptoQuotesState.loading)return;
  const now=Date.now();
  const fresh=symbols.every(sym=>{const q=cryptoQuoteFor(sym);return q&&now-q.at<60000;});
  if(!force&&fresh)return;
  if(!force&&now-cryptoQuotesState.lastAttemptAt<30000)return;
  cryptoQuotesState.loading=true;
  cryptoQuotesState.lastAttemptAt=now;
  const missing=[];
  try{
    for(const symbol of symbols){
      try{
        const price=await fetchCryptoQuoteCoinbase(symbol);
        cryptoQuotesLoad()[symbol]={price,at:Date.now()};
      }catch(_){missing.push(symbol);}
    }
    if(missing.length){
      try{
        const fallback=await fetchCryptoQuotesCoinGecko(missing);
        for(const [symbol,price] of Object.entries(fallback))cryptoQuotesLoad()[symbol]={price,at:Date.now()};
      }catch(_){/* mantém último preço conhecido */}
    }
    cryptoQuotesSave();
    const stillMissing=symbols.filter(sym=>{const q=cryptoQuoteFor(sym);return !q||Date.now()-q.at>=60000;});
    cryptoQuotesState.lastError=stillMissing.length?`Sem cotação nova para ${stillMissing.join(', ')}; mostrando o último valor conhecido.` :null;
  }finally{
    cryptoQuotesState.loading=false;
  }
}
async function retryCryptoQuotes(){
  const button=$('investmentCryptoRetry');
  if(button){button.disabled=true;button.textContent='Atualizando cotação...';}
  try{await loadCryptoQuotes(true);}
  finally{
    if(button){button.disabled=false;button.textContent='Atualizar cotação cripto';}
    renderInvestments();
  }
}
function cryptoQtyText(quantity,symbol){
  const q=Number(quantity)||0;
  const text=q.toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:8});
  return `${text} ${symbol||''}`.trim();
}
function cryptoPctText(profit,capital){
  if(!capital)return '—';
  const pct=profit/capital*100;
  return `${pct>=0?'+':''}${pct.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}%`;
}
function investmentMovementHistory(item){return [...investmentDeposits(item).map(m=>({...m,kind:'Aporte'})),...investmentWithdrawals(item).map(m=>({...m,kind:'Resgate'}))].sort((a,b)=>b.date.localeCompare(a.date));}
function renderInvestments(){
  if(!$('investmentList'))return;
  const summaries=investments.map(item=>({item,summary:investmentSummary(item)}));
  const invested=summaries.reduce((s,x)=>s+x.summary.capital,0),gross=summaries.reduce((s,x)=>s+x.summary.gross,0),tax=summaries.reduce((s,x)=>s+x.summary.tax,0),realizedTax=summaries.reduce((s,x)=>s+x.summary.realizedTax,0),net=gross-tax;
  $('investmentTotal')&&( $('investmentTotal').textContent=money(invested));
  $('investmentGross')&&( $('investmentGross').textContent=money(gross-invested));
  $('investmentTax')&&( $('investmentTax').textContent=money(tax));
  $('investmentRealizedTax')&&( $('investmentRealizedTax').textContent=money(realizedTax));
  $('investmentNet')&&( $('investmentNet').textContent=money(net));
  const cryptoGroups=new Map();
  const cards=[];
  for(const entry of summaries){
    if(entry.item.type==='cripto'){
      const symbol=entry.item.crypto.symbol;
      if(!cryptoGroups.has(symbol)){cryptoGroups.set(symbol,[]);cards.push({cryptoSymbol:symbol,entries:cryptoGroups.get(symbol)});}
      cryptoGroups.get(symbol).push(entry);
    }else cards.push({entry});
  }
  const rfCard=({item,summary})=>`<article class="record"><div class="record-main"><div class="record-title">${escapeHTML(item.name)}</div><small>${investmentTypeLabel(item.type)} · ${item.mode==='cdi'?`${item.rate}% do CDI · apuração ${periodLabel(item.period)}`:`${item.rate}% do valor investido · ${periodLabel(item.period)}`} · Aplicado em ${dateBR(item.date)}</small><small>Capital aplicado: ${money(summary.capital)} · Capital bruto capitalizado: ${money(summary.capitalized)} · Rendimento bruto: ${money(summary.profit)}</small><small>IR estimado sobre saldo aplicado: ${money(summary.tax)} · Rendimento líquido: ${money(summary.netProfit)} · IR apurado em resgates: ${money(summary.realizedTax)} · Líquido: ${money(summary.net)}</small><small>Rendimento no mês: ${money(investmentMonthProfit(item,currentMonth()))}${item.maturity?` · Vencimento: ${dateBR(item.maturity)}`:' · Sem vencimento'}</small><small>${escapeHTML(irBandNote(item))}</small><span class="status ${item.active?'completed':'pending'}">${item.active?'Ativo':'Encerrado'}</span></div><div class="record-side"><strong>${money(summary.net)}</strong><div class="record-actions"><button class="mini secondary" data-invest-action="deposit" data-id="${escapeHTML(item.id)}">Novo aporte</button><button class="mini secondary" data-invest-action="withdraw" data-id="${escapeHTML(item.id)}">Resgatar</button><button class="mini secondary" data-invest-action="history" data-id="${escapeHTML(item.id)}">Histórico</button><button class="mini secondary" data-invest-action="edit" data-id="${escapeHTML(item.id)}">Editar</button><button class="mini danger" data-invest-action="delete" data-id="${escapeHTML(item.id)}">Excluir</button></div></div></article>`;
  const cryptoCard=(symbol,entries)=>{
    const quantity=entries.reduce((sum,e)=>sum+(Number(e.item.crypto.quantity)||0),0);
    const capital=entries.reduce((sum,e)=>sum+e.summary.capital,0);
    const gross=entries.reduce((sum,e)=>sum+e.summary.gross,0);
    const profit=gross-capital;
    const avgPrice=quantity>0?capital/quantity:0;
    const quote=cryptoQuoteFor(symbol);
    const currentPrice=quote?quote.price:(entries[0]?.summary.cryptoPrice||0);
    const title=CRYPTO_NAMES[symbol]?`${CRYPTO_NAMES[symbol]} (${symbol})`:symbol;
    const quoteNote=quote
      ?`Cotação atual: ${money(currentPrice)} · atualizada às ${new Date(quote.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}`
      :`Sem cotação automática ainda: mostrando pelo preço de compra (${money(currentPrice)}). Conecte-se à internet e toque em Atualizar cotação cripto.`;
    const purchases=entries.map(({item,summary})=>`<small>Compra em ${dateBR(item.date)}${item.crypto.broker?` · ${escapeHTML(item.crypto.broker)}`:''}: ${money(item.amount)} a ${money(item.crypto.buyPrice)} = ${cryptoQtyText(item.crypto.quantity,symbol)} · valor atual ${money(summary.gross)} <button class="mini secondary" data-invest-action="edit" data-id="${escapeHTML(item.id)}">Editar</button> <button class="mini danger" data-invest-action="delete" data-id="${escapeHTML(item.id)}">Excluir</button></small>`).join('');
    return `<article class="record"><div class="record-main"><div class="record-title">${escapeHTML(title)}</div><small>Cripto · ${cryptoQtyText(quantity,symbol)} · ${entries.length} compra${entries.length===1?'':'s'}</small><small>Valor investido: ${money(capital)} · Preço médio de compra: ${money(avgPrice)}</small><small>${escapeHTML(quoteNote)}</small><small>Resultado: <strong class="${profit>=0?'amount in':'amount out'}">${money(profit)} (${cryptoPctText(profit,capital)})</strong></small>${purchases}<small>${escapeHTML(irBandNote(entries[0].item))}</small><span class="status completed">Ativo</span></div><div class="record-side"><strong>${money(gross)}</strong><div class="record-actions"><button class="mini secondary" data-invest-action="crypto-new" data-symbol="${escapeHTML(symbol)}">Nova compra</button></div></div></article>`;
  };
  $('investmentList').innerHTML=cards.length?cards.map(card=>card.cryptoSymbol?cryptoCard(card.cryptoSymbol,card.entries):rfCard(card.entry)).join(''):'<p class="muted">Nenhum investimento cadastrado.</p>';
  renderInvestmentReports();
  const cdiStatus=$('investmentCdiStatus');
  if(cdiStatus){
    if(investmentRatesCache.lastError&&investments.some(x=>x.mode==='cdi')){
      cdiStatus.textContent=`Não foi possível atualizar o CDI do Banco Central: ${investmentRatesCache.lastError}. O rendimento CDI pode estar incompleto.`;
      cdiStatus.classList.remove('hidden');
      $('investmentCdiRetry')?.classList.remove('hidden');
    }else{
      cdiStatus.textContent='';
      cdiStatus.classList.add('hidden');
      $('investmentCdiRetry')?.classList.add('hidden');
    }
  }
  const cryptoStatus=$('investmentCryptoStatus');
  const hasCrypto=investments.some(x=>x.type==='cripto');
  if(cryptoStatus){
    if(hasCrypto&&cryptoQuotesState.lastError){
      cryptoStatus.textContent=cryptoQuotesState.lastError;
      cryptoStatus.classList.remove('hidden');
    }else{
      cryptoStatus.textContent='';
      cryptoStatus.classList.add('hidden');
    }
  }
  $('investmentCryptoRetry')?.classList.toggle('hidden',!hasCrypto);
  if(hasCrypto){
    const symbols=cryptoSymbolsInUse();
    const stale=symbols.some(sym=>{const q=cryptoQuoteFor(sym);return !q||Date.now()-q.at>=60000;});
    if(stale&&!cryptoQuotesState.loading&&Date.now()-cryptoQuotesState.lastAttemptAt>=30000){
      loadCryptoQuotes().then(()=>renderInvestments());
    }
  }
  const cdiStart=investments.filter(x=>x.mode==='cdi').map(x=>x.date).sort()[0];
  const cdiLoadKey=cdiStart?`${cdiStart}:${today()}`:null;
  if(cdiLoadKey&&investmentRatesCache.loadedFor!==cdiLoadKey&&
     investmentRatesCache.loadingFor!==cdiLoadKey&&
     investmentRatesCache.failedFor!==cdiLoadKey){
    loadInvestmentCDI().then(()=>renderInvestments());
  }
}
function investmentTypeLabel(t){return ({cdb:'CDB',lci:'LCI',lca:'LCA',tesouro:'Tesouro Direto',poupanca:'Poupança',cripto:'Cripto',outro:'Outro'})[t]||'Outro';}
function periodLabel(p){return ({daily:'diária',weekly:'semanal',monthly:'mensal',annual:'anual'})[p]||'não definida';}
function renderInvestmentReports(){
  const box=$('investmentReport');
  if(!box)return;

  const selected=$('investmentReportMonth')?.value||currentMonth();
  if(!/^\d{4}-\d{2}$/.test(selected)){
    box.innerHTML='<p class="muted">Selecione um mês válido.</p>';
    return;
  }

  const [year,month]=selected.split('-').map(Number);
  const monthStart=`${selected}-01`;
  const monthEnd=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  const todayDate=today();
  const periodEnd=todayDate<monthEnd?todayDate:monthEnd;
  const previousDate=new Date(Date.UTC(year,month-1,1)-86400000).toISOString().slice(0,10);

  if(monthStart>todayDate){
    box.innerHTML='<p class="muted">Ainda não há rendimento apurado para este mês.</p>';
    return;
  }

  const rows=[];
  investments.forEach(item=>{
    if(item.date>periodEnd)return;
    /* Rendimento do mês = diferença de saldo, sem aportes e com resgates devolvidos. */
    rows.push({name:item.name,profit:investmentMonthProfit(item,selected)});
  });

  box.innerHTML=rows.length
    ?rows.map(x=>`<div class="record"><div class="record-main">${escapeHTML(x.name)}</div><strong class="${x.profit>=0?'amount in':'amount out'}">${money(x.profit)}</strong></div>`).join('')
    :'<p class="muted">Nenhum investimento com saldo neste mês.</p>';
}
function resetInvestmentForm(){editingInvestmentId=null;['investmentName','investmentAmount','investmentRate','investmentDate','investmentMaturity','investmentCryptoBuyPrice','investmentCryptoQuantity','investmentCryptoBroker'].forEach(id=>{if($(id))$(id).value='';});if($('investmentDate'))$('investmentDate').value=today();if($('investmentType'))$('investmentType').value='cdb';if($('investmentCryptoSymbol'))$('investmentCryptoSymbol').value='BTC';if($('investmentMode'))$('investmentMode').value='';if($('investmentPeriod'))$('investmentPeriod').value='';if($('investmentRate'))$('investmentRate').value='';if($('investmentFormTitle'))$('investmentFormTitle').textContent='Novo investimento';if($('investmentSave'))$('investmentSave').textContent='Cadastrar investimento';toggleInvestmentRateFields();}
function syncCryptoQuantity(){
  const amount=Number($('investmentAmount')?.value),price=Number($('investmentCryptoBuyPrice')?.value);
  const qty=$('investmentCryptoQuantity');
  if(!qty)return;
  if(Number.isFinite(amount)&&amount>0&&Number.isFinite(price)&&price>0){
    const computed=amount/price;
    qty.value=String(computed>=0.00000001?Number(computed.toFixed(8)):Number(computed.toPrecision(8)));
  }
}
function toggleCryptoFields(){
  const isCrypto=$('investmentType')?.value==='cripto';
  $('investmentCryptoFields')?.classList.toggle('hidden',!isCrypto);
  $('investmentRfFields')?.classList.toggle('hidden',isCrypto);
  const name=$('investmentName');
  if(name)name.placeholder=isCrypto?'Ex.: Bitcoin (BTC) — opcional':'Ex.: CDB Banco X';
  if(isCrypto)syncCryptoQuantity();
}
function toggleInvestmentRateFields(){
  toggleCryptoFields();
  const cdi=$('investmentMode')?.value==='cdi';
  const wrap=$('investmentPeriodWrap');
  const period=$('investmentPeriod');
  if($('investmentRateLabel'))$('investmentRateLabel').textContent=cdi
    ?'Percentual do CDI (%)'
    :'Percentual do valor investido (%)';
  if(wrap){wrap.classList.remove('hidden');wrap.style.display='block';}
  if(period){
    period.disabled=false;
    period.removeAttribute('aria-disabled');
  }
  if($('investmentPeriodHelp'))$('investmentPeriodHelp').textContent=cdi
    ?'Informe o percentual do CDI (por exemplo, 105%, 110% ou 120%). O CDI segue a série diária do Banco Central (SGS 12): dentro de cada período o rendimento acumula sobre o capital já capitalizado, sem compor sobre o rendimento do período corrente, e é incorporado ao capital na periodicidade escolhida: diária, semanal, mensal ou anual.'
    :'Informe o percentual sobre o valor investido e escolha a periodicidade correspondente ao seu investimento. A taxa informada vale para cada período e é capitalizada ao final dele.';
}
async function saveCryptoInvestment(){
  const symbol=String($('investmentCryptoSymbol').value||'').trim().toUpperCase();
  const amount=Number($('investmentAmount').value);
  const buyPrice=Number($('investmentCryptoBuyPrice').value);
  let quantity=Number($('investmentCryptoQuantity').value);
  const date=$('investmentDate').value;
  const broker=String($('investmentCryptoBroker').value||'').trim().slice(0,60);
  if(!/^[A-Z0-9]{2,10}$/.test(symbol))return alert('Informe a sigla da moeda (ex.: BTC).');
  if(!Number.isFinite(amount)||amount<=0)return alert('Informe o valor investido, maior que zero.');
  if(!Number.isFinite(buyPrice)||buyPrice<=0)return alert('Informe o preço de compra por unidade, maior que zero.');
  if(!Number.isFinite(quantity)||quantity<=0)quantity=amount/buyPrice;
  if(!validDate(date))return alert('Informe a data da compra corretamente.');
  const typedName=$('investmentName').value.trim();
  const name=typedName||(CRYPTO_NAMES[symbol]?`${CRYPTO_NAMES[symbol]} (${symbol})`:symbol);
  const old=investments,existing=editingInvestmentId?investments.find(x=>x.id===editingInvestmentId):null;
  const item={id:existing?.id||randomId(),name,amount,type:'cripto',mode:'cripto',rate:0,period:'daily',date,maturity:null,active:true,movements:existing?.movements||[],crypto:{symbol,quantity,buyPrice,broker},updatedAt:Date.now()};
  investments=existing?investments.map(x=>x.id===existing.id?item:x):[...investments,item];
  try{
    const result=await persist();resetInvestmentForm();renderInvestments();
    loadCryptoQuotes(true).then(()=>renderInvestments());
    alert(persistenceFeedback(result,'Investimento em cripto'));
  }catch(e){investments=old;alert(`Não foi possível salvar: ${e.message}`);}
}
async function saveInvestment(){
  if($('investmentType').value==='cripto')return saveCryptoInvestment();
  const name=$('investmentName').value.trim(),amount=Number($('investmentAmount').value),rate=Number($('investmentRate').value),date=$('investmentDate').value,type=$('investmentType').value,mode=$('investmentMode').value,period=$('investmentPeriod').value,maturity=$('investmentMaturity').value||null;
  if(!name||!$('investmentRate').value.trim()||!Number.isFinite(amount)||amount<=0||!Number.isFinite(rate)||rate<0||!validDate(date))return alert('Preencha nome, valor, taxa e data corretamente.');
  if(!['cdi','principal'].includes(mode))return alert('Escolha a forma de rendimento: percentual do CDI ou percentual do valor investido.');
  if(!['daily','weekly','monthly','annual'].includes(period))return alert('Escolha a periodicidade do cálculo do lucro: diário, semanal, mensal ou anual.');
  if(maturity&&(!validDate(maturity)||maturity<date))return alert('A data de vencimento deve ser igual ou posterior à aplicação.');
  const old=investments,existing=editingInvestmentId?investments.find(x=>x.id===editingInvestmentId):null;
  const normalizedMode=mode==='fixed'?'principal':mode;
  const item={id:existing?.id||randomId(),name,amount,type,mode:normalizedMode,rate,period,date,maturity,active:true,movements:existing?.movements||[],updatedAt:Date.now()};
  investments=existing?investments.map(x=>x.id===existing.id?item:x):[...investments,item];
  try{const result=await persist();resetInvestmentForm();renderInvestments();alert(persistenceFeedback(result,'Investimento'));}catch(e){investments=old;alert(`Não foi possível salvar: ${e.message}`);}
}
function editInvestment(id){const x=investments.find(i=>i.id===id);if(!x)return;editingInvestmentId=id;$('investmentName').value=x.name;$('investmentAmount').value=x.amount;$('investmentRate').value=x.rate;$('investmentDate').value=x.date;$('investmentMaturity').value=x.maturity||'';$('investmentType').value=x.type;$('investmentMode').value=x.mode==='fixed'?'principal':(x.mode==='cripto'?'':x.mode);$('investmentPeriod').value=['daily','weekly','monthly','annual'].includes(x.period)?x.period:'';if(x.type==='cripto'&&x.crypto){$('investmentCryptoSymbol').value=x.crypto.symbol;$('investmentCryptoBuyPrice').value=x.crypto.buyPrice;$('investmentCryptoQuantity').value=x.crypto.quantity;$('investmentCryptoBroker').value=x.crypto.broker||'';}$('investmentFormTitle').textContent='Editar investimento';$('investmentSave').textContent='Salvar alterações';toggleInvestmentRateFields();$('investmentName').scrollIntoView({behavior:'smooth',block:'center'});}
async function addInvestmentMovement(id,kind){const item=investments.find(x=>x.id===id);if(!item)return;if(item.type==='cripto')return alert('Para cripto, use Nova compra para registrar outra compra da mesma moeda; o app soma quantidade, investido e preço médio.');const raw=prompt(kind==='deposit'?'Valor do novo aporte (R$):':'Valor do resgate (R$):');if(raw===null)return;const value=Number(raw.replace(',','.'));if(!Number.isFinite(value)||value<=0)return alert('Informe um valor maior que zero.');const date=prompt('Data da movimentação (AAAA-MM-DD):',today())||today();if(!validDate(date)||date<item.date||date>today()||(item.maturity&&date>item.maturity))return alert('Informe uma data válida, entre a aplicação e hoje, sem ultrapassar o vencimento.');if(kind==='withdrawal'&&value>investmentSummary(item,date).gross+0.000001)return alert('O resgate não pode superar o saldo bruto disponível na data informada.');const old=investments;const updated={...item,movements:[...(item.movements||[]),{id:randomId(),kind,value,date}],updatedAt:Date.now()};investments=investments.map(x=>x.id===id?updated:x);try{const result=await persist();renderInvestments();alert(persistenceFeedback(result,kind==='deposit'?'Aporte':'Resgate'));}catch(e){investments=old;alert(`Não foi possível registrar: ${e.message}`);}}
function showInvestmentHistory(id){const item=investments.find(x=>x.id===id);if(!item)return;const lines=investmentMovementHistory(item).map(m=>`${m.kind} · ${dateBR(m.date)} · ${money(m.value)}`);alert(`${item.name}\n\n${lines.join('\n')||'Sem movimentações adicionais.'}`);}
async function handleInvestmentAction(event){
  const b=event.target.closest('button[data-invest-action]');
  if(!b)return;
  const id=b.dataset.id,action=b.dataset.investAction;
  if(action==='crypto-new'){
    resetInvestmentForm();
    $('investmentType').value='cripto';
    if(b.dataset.symbol)$('investmentCryptoSymbol').value=b.dataset.symbol;
    toggleInvestmentRateFields();
    $('investmentFormTitle')?.scrollIntoView({behavior:'smooth',block:'center'});
    return;
  }
  const item=investments.find(x=>x.id===id);
  if(!item)return;
  if(action==='edit')return editInvestment(id);
  if(action==='deposit'||action==='withdraw')return addInvestmentMovement(id,action==='deposit'?'deposit':'withdrawal');
  if(action==='history')return showInvestmentHistory(id);
  if(action==='delete'){
    if(!confirm(`Excluir o investimento "${item.name}" e todo o histórico dele?`))return;

    /*
     * Registra um tombstone, assim como a exclusão de lançamentos.
     * Sem isso, mergeVaults poderia recuperar o investimento antigo do Supabase.
     */
    const oldInvestments=investments;
    const oldDeletedIds=deletedIds;
    investments=investments.filter(x=>x.id!==id);
    deletedIds=[...new Set([...deletedIds,id])].slice(-100000);

    try{
      const result=await persist();
      renderInvestments();
      alert(persistenceFeedback(result,'Investimento excluído'));
    }catch(e){
      investments=oldInvestments;
      deletedIds=oldDeletedIds;
      renderInvestments();
      alert(`Não foi possível excluir: ${e.message}`);
    }
  }
}

/* Backup criptografado */
async function buildBackup(password){
  await writeQueue;
  const meta=await dbGet('meta'),blob=await dbGet('data');
  if(!meta||!isByteArray(meta.salt,16)||!blob)throw new Error('Cofre local incompleto.');
  const key=await deriveKey(password,meta.salt),data=normalizeVault(await decryptData(blob,key)),encrypted=await encryptData(data,key);
  return {app:'Meu Controle Financeiro',version:3,createdAt:new Date().toISOString(),salt:meta.salt,iv:encrypted.iv,data:encrypted.data};
}
async function shareOrDownloadBackup(backup){
  const blob=new Blob([JSON.stringify(backup)],{type:'application/json'});
  if(blob.size>MAX_BACKUP_BYTES)throw new Error('O backup ultrapassa 10 MiB.');
  const filename=`backup-meu-controle-financeiro-${today()}.json`;
  if(typeof File!=='undefined'&&typeof navigator.share==='function'){
    const file=new File([blob],filename,{type:'application/json'});
    let can=false;try{can=typeof navigator.canShare==='function'&&navigator.canShare({files:[file]});}catch(_){}
    if(can){try{await navigator.share({files:[file],title:'Backup Meu Controle Financeiro'});return 'shared';}catch(e){if(e.name==='AbortError')return 'cancelled';}}
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);
  try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  return 'download';
}
async function exportBackup(){
  if(!cryptoKey)throw new Error('Desbloqueie o aplicativo primeiro.');
  const password=prompt('Confirme sua senha de acesso para criar o backup criptografado:');if(!password)return;
  const backup=await buildBackup(password),result=await shareOrDownloadBackup(backup);
  if(result==='shared'||result==='download'){try{localStorage.setItem(BACKUP_KEY,today());}catch(_){}}
  if(result==='cancelled')return setStatus('Exportação cancelada.');
  alert(result==='shared'?'Compartilhamento concluído. Confira se escolheu Salvar em Arquivos.':'Download iniciado. Verifique o arquivo em Downloads/Arquivos.');
}
async function decodeBackup(backup,password){
  if(!backup||backup.app&&backup.app!=='Meu Controle Financeiro'||![1,2,3].includes(Number(backup.version)))throw new Error('Arquivo de backup inválido ou incompatível.');
  let salt,encrypted;
  if(isByteArray(backup.salt,16)&&isByteArray(backup.iv,12)&&isByteArray(backup.data)){salt=backup.salt;encrypted={iv:backup.iv,data:backup.data};}
  else if(backup.meta&&backup.payload){salt=backup.meta.salt;encrypted=backup.payload;}
  else if(backup.payload?.salt){salt=backup.payload.salt;encrypted=backup.payload;}
  else throw new Error('Estrutura do backup incompleta.');
  if(!isByteArray(salt,16))throw new Error('Salt do backup inválido.');
  return normalizeVault(await decryptData(encrypted,await deriveKey(password,salt)));
}
async function importBackup(){
  const file=$('backupFile')?.files?.[0],password=$('backupPass')?.value||'';
  if(!file||!password)return alert('Selecione o arquivo e informe a senha do backup.');
  if(file.size<=0||file.size>MAX_BACKUP_BYTES)return alert('Arquivo vazio ou maior que 10 MiB.');
  if(!cryptoKey)return alert('Entre no aplicativo antes de restaurar.');
  if(!confirm('A restauração substituirá os dados atuais. Deseja continuar?'))return;
  try{
    const raw=await file.text();
    if(encoder.encode(raw).length>MAX_BACKUP_BYTES)throw new Error('Arquivo muito grande.');
    const imported=await decodeBackup(JSON.parse(raw),password);
    const encrypted=await encryptData(imported,cryptoKey);
    await dbSetMany({data:encrypted});
    applyVault(imported);
    const result=await persist({replaceCloud:true});
    $('backupFile').value='';
    $('backupPass').value='';
    render();
    alert(persistenceFeedback(result,'Backup restaurado'));
  }catch(e){
    alert(`Não foi possível restaurar: ${e.message}`);
  }
}

/* Distribuição e meta */
/* Comandos por voz — gerenciar por assistente/chat, versão 1 (14.9).
 *
 * Por que não há API remota nem acesso direto da assistente ao cofre:
 * os dados ficam criptografados (AES-GCM, chave PBKDF2 da senha do
 * usuário) no IndexedDB e no Supabase. A assistente NUNCA recebe a
 * senha, a sessão do Supabase, o cofre criptografado ou a chave
 * publicável. O fluxo é: 1) o usuário copia daqui um resumo em texto
 * dos dados JÁ desbloqueados e cola no WhatsApp; 2) a assistente
 * monta comandos em JSON; 3) o usuário cola os comandos aqui, confere
 * a prévia e aplica — só o aplicativo, com o cofre já aberto, altera
 * os dados, usando o persist() normal (local + sincronização Supabase).
 * Nenhuma senha, salt, IV, blob criptografado ou chave sai daqui.
 *
 * Regra de segurança do lote: todos os comandos são validados sobre
 * uma CÓPIA dos dados. Qualquer comando inválido rejeita o lote
 * inteiro, antes de qualquer alteração.
 */
/* Nome da assistente: preferência LOCAL (localStorage), padrão genérico.
 * Não sincroniza, não vai para o cofre nem para outros usuários. */
const ASSISTANT_NAME_KEY='mcf-assistant-name';
function assistantName(){
  try{return (localStorage.getItem(ASSISTANT_NAME_KEY)||'').trim().slice(0,30);}catch(_){return '';}
}
function applyAssistantName(){
  const name=assistantName();
  const set=(id,text)=>{const el=$(id);if(el)el.textContent=text;};
  set('assistantShortcutLabel',name||'Assistente');
  set('assistantCardTitle',name?`Comandos de ${name} — gerenciar por voz`:'Comandos por voz — gerenciar por assistente');
  const note=$('assistantCardNote');
  if(note)note.textContent=`1) Fale com ${name||'seu assistente'} no WhatsApp, ele monta os comandos. 2) Cole aqui e confira a prévia. 3) Aplique — só o app, com sua senha já aberta, altera os dados.`;
  set('piridonaCopyBtn',name?`Copiar resumo para ${name}`:'Copiar resumo para o assistente');
  const ta=$('piridonaSummary');
  if(ta)ta.placeholder=`Toque em "Copiar resumo para ${name||'o assistente'}" para gerar o resumo dos lançamentos pendentes, investimentos, meta e planejamento.`;
  const priv=$('assistantPrivacyNote');
  if(priv)priv.textContent=`${name||'Seu assistente'} nunca recebe sua senha, sua sessão ou o cofre criptografado. Os comandos só rodam dentro deste aplicativo, depois que você já abriu o cofre, e são salvos como qualquer lançamento feito na tela.`;
  const input=$('assistantNameInput');
  if(input&&document.activeElement!==input)input.value=name;
}
function saveAssistantName(){
  const input=$('assistantNameInput');
  const name=(input?.value||'').trim().slice(0,30);
  try{
    if(name)localStorage.setItem(ASSISTANT_NAME_KEY,name);
    else localStorage.removeItem(ASSISTANT_NAME_KEY);
  }catch(_){}
  applyAssistantName();
  const msg=$('assistantNameMsg');
  if(msg)msg.textContent=name?`Pronto: neste aparelho, a assistente aparece como ${name}.`:'Pronto: nome removido, o app volta a mostrar só “assistente”.';
}
let piridonaCommandPreview=null;
function piridonaStatusLabel(type,status){
  if(status==='pending')return 'pendente';
  if(type==='in')return status==='received'?'recebido':'a receber';
  return status==='paid'?'pago':'a pagar';
}
function piridonaCheckStatus(type,status){
  if(!['pending','paid','received'].includes(status))throw new Error('Situação inválida. Use pending, paid ou received.');
  if((type==='out'&&status==='received')||(type==='in'&&status==='paid'))throw new Error('Situação incompatível com o tipo do lançamento.');
}
function piridonaFindRecord(list,cmd,label){
  /* O campo "id" do comando pode ser o id do comando (ex.: "cmd-3") ou
     o id do lançamento. Só vale como alvo quando existe um lançamento
     com esse id; caso contrário, usa desc + date + value. */
  if(typeof cmd.id==='string'&&cmd.id){
    if(cmd.id.length>100)throw new Error(`${label}: id inválido.`);
    const found=list.find(i=>i.id===cmd.id);
    if(found)return found;
  }
  if(typeof cmd.desc!=='string'||!cmd.desc.trim()||!validDate(cmd.date)||!Number.isFinite(Number(cmd.value)))
    throw new Error(`${label}: informe id ou desc + date + value para localizar o lançamento.`);
  const matches=list.filter(i=>i.desc===cmd.desc.trim()&&i.date===cmd.date&&Number(i.value)===Number(cmd.value));
  if(!matches.length)throw new Error(`${label}: lançamento "${cmd.desc.trim()}" em ${cmd.date} não encontrado.`);
  if(matches.length>1)throw new Error(`${label}: mais de um lançamento igual a "${cmd.desc.trim()}" em ${cmd.date}. Informe o id.`);
  return matches[0];
}
function piridonaFindInvestment(list,cmd,label){
  /* Mesmo critério do lançamento: "id" só vale como alvo quando existe
     um investimento com esse id; senão, usa o name exato. */
  if(typeof cmd.id==='string'&&cmd.id){
    if(cmd.id.length>100)throw new Error(`${label}: id inválido.`);
    const found=list.find(x=>x.id===cmd.id);
    if(found)return found;
  }
  if(typeof cmd.name!=='string'||!cmd.name.trim())
    throw new Error(`${label}: informe id ou name para localizar o investimento.`);
  const matches=list.filter(x=>x.name===cmd.name.trim());
  if(!matches.length)throw new Error(`${label}: investimento "${cmd.name.trim()}" não encontrado.`);
  if(matches.length>1)throw new Error(`${label}: mais de um investimento chamado "${cmd.name.trim()}". Informe o id.`);
  return matches[0];
}
function parsePiridonaCommands(text){
  if(typeof text!=='string'||!text.trim())throw new Error('Cole os comandos em JSON primeiro.');
  let parsed;
  try{parsed=JSON.parse(text);}catch(e){throw new Error(`JSON inválido: ${e.message}`);}
  return parsed;
}
function validatePiridonaCommands(parsed){
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Os comandos devem ser um objeto JSON.');
  if(parsed.version!==1)throw new Error('Versão dos comandos inválida. Use "version": 1.');
  if(!Array.isArray(parsed.commands)||!parsed.commands.length)throw new Error('Nenhum comando na lista.');
  if(parsed.commands.length>200)throw new Error('Limite de 200 comandos por lote.');
  const nextRecords=JSON.parse(JSON.stringify(records));
  const nextInvestments=JSON.parse(JSON.stringify(investments));
  const nextDeletedIds=[...deletedIds];
  const recordIds=new Set(nextRecords.map(r=>r.id));
  const investmentIds=new Set(nextInvestments.map(x=>x.id));
  const descriptions=[];
  parsed.commands.forEach((cmd,idx)=>{
    const label=`Comando ${idx+1}${cmd&&typeof cmd.id==='string'&&cmd.id?` (${cmd.id})`:''}`;
    if(!cmd||typeof cmd!=='object'||Array.isArray(cmd))throw new Error(`${label}: comando inválido.`);
    if(cmd.id!==undefined&&cmd.id!==null&&(typeof cmd.id!=='string'||!cmd.id||cmd.id.length>100))throw new Error(`${label}: id inválido.`);
    const action=cmd.action;
    if(action==='add_record'){
      const type=cmd.type,desc=typeof cmd.desc==='string'?cmd.desc.trim():'',value=Number(cmd.value);
      const status=cmd.status===undefined||cmd.status===null?'pending':cmd.status;
      if(!['in','out'].includes(type))throw new Error(`${label}: type deve ser "in" (receita) ou "out" (despesa).`);
      if(!desc||desc.length>300)throw new Error(`${label}: desc deve ter de 1 a 300 caracteres.`);
      if(!Number.isFinite(value)||value<=0)throw new Error(`${label}: value deve ser maior que zero.`);
      if(!validDate(cmd.date))throw new Error(`${label}: date inválida. Use AAAA-MM-DD.`);
      piridonaCheckStatus(type,status);
      const category=typeof cmd.category==='string'&&cmd.category.trim()?cmd.category.trim().slice(0,100):'Outros';
      /* v15.11: card é o nome do cartão como texto livre (até 60
         caracteres) — aceita os cartões já usados na conta e nomes
         personalizados novos; "" = sem cartão. */
      const cardRaw=cmd.card===undefined||cmd.card===null?'':(typeof cmd.card==='string'?cmd.card.replace(/\s+/g,' ').trim():null);
      if(cardRaw===null||cardRaw.length>MAX_CARD_NAME||cardRaw===CUSTOM_CARD_VALUE)throw new Error(`${label}: card inválido. Use "" (sem cartão) ou o nome do cartão com até 60 caracteres (ex.: "Cartão principal").`);
      const card=cardRaw;
      const id=randomId();
      if(recordIds.has(id))throw new Error(`${label}: id gerado repetido. Tente novamente.`);
      recordIds.add(id);
      const groupId=typeof cmd.groupId==='string'&&cmd.groupId?cmd.groupId.slice(0,100):undefined;
      nextRecords.push({id,desc,value,type,category,card,date:cmd.date,status,settledAt:status==='pending'?null:(validDate(cmd.settledAt)?cmd.settledAt:cmd.date),updatedAt:Date.now(),groupId,recurring:cmd.recurring===true});
      descriptions.push(`Adicionar ${type==='in'?'receita':'despesa'} "${desc}" — ${money(value)} em ${dateBR(cmd.date)} (${piridonaStatusLabel(type,status)}${card?`, cartão ${card}`:', sem cartão'})`);
    }else if(action==='set_record_status'){
      const item=piridonaFindRecord(nextRecords,cmd,label);
      const status=cmd.status;
      piridonaCheckStatus(item.type,status);
      if(cmd.date!==undefined&&cmd.date!==null&&!validDate(cmd.date))throw new Error(`${label}: date inválida. Use AAAA-MM-DD.`);
      const wasPending=item.status==='pending';
      item.status=status;
      item.settledAt=status==='pending'?null:(wasPending?(validDate(cmd.date)?cmd.date:today()):(validDate(cmd.date)?cmd.date:(validDate(item.settledAt)?item.settledAt:today())));
      item.updatedAt=Date.now();
      descriptions.push(`Marcar "${item.desc}" (${money(item.value)} em ${dateBR(item.date)}) como ${piridonaStatusLabel(item.type,status)}`);
    }else if(action==='delete_record'){
      const item=piridonaFindRecord(nextRecords,cmd,label);
      const pos=nextRecords.findIndex(i=>i.id===item.id);
      nextRecords.splice(pos,1);
      if(!nextDeletedIds.includes(item.id))nextDeletedIds.push(item.id);
      descriptions.push(`Excluir lançamento "${item.desc}" — ${money(item.value)} em ${dateBR(item.date)}`);
    }else if(action==='add_investment'){
      const name=typeof cmd.name==='string'?cmd.name.trim():'',amount=Number(cmd.amount),rate=Number(cmd.rate);
      const type=cmd.type,mode=cmd.mode,period=cmd.period;
      if(!name||name.length>120)throw new Error(`${label}: name deve ter de 1 a 120 caracteres.`);
      if(!Number.isFinite(amount)||amount<=0)throw new Error(`${label}: amount deve ser maior que zero.`);
      if(!['cdb','lci','lca','tesouro','poupanca','cripto','outro'].includes(type))throw new Error(`${label}: type inválido.`);
      if(type==='cripto'){
        const symbol=String(cmd.symbol||'BTC').trim().toUpperCase();
        const buyPrice=Number(cmd.buyPrice);
        let quantity=Number(cmd.quantity);
        if(!/^[A-Z0-9]{2,10}$/.test(symbol))throw new Error(`${label}: symbol inválido (ex.: BTC).`);
        if(!Number.isFinite(buyPrice)||buyPrice<=0)throw new Error(`${label}: buyPrice deve ser maior que zero.`);
        if(!Number.isFinite(quantity)||quantity<=0)quantity=amount/buyPrice;
        if(!validDate(cmd.date))throw new Error(`${label}: date inválida. Use AAAA-MM-DD.`);
        const cid=randomId();
        if(investmentIds.has(cid))throw new Error(`${label}: id gerado repetido. Tente novamente.`);
        investmentIds.add(cid);
        nextInvestments.push({id:cid,name,amount,type:'cripto',mode:'cripto',rate:0,period:'daily',date:cmd.date,maturity:null,active:true,movements:[],crypto:{symbol,quantity,buyPrice,broker:String(cmd.broker||'').trim().slice(0,60)},updatedAt:Date.now()});
        descriptions.push(`Cadastrar cripto "${name}" — ${money(amount)} em ${cryptoQtyText(quantity,symbol)} a ${money(buyPrice)} em ${dateBR(cmd.date)}`);
      }else{
      if(!['fixed','principal','cdi'].includes(mode))throw new Error(`${label}: mode deve ser fixed, principal ou cdi.`);
      if(!Number.isFinite(rate)||rate<0||rate>10000)throw new Error(`${label}: rate inválido.`);
      if(!['daily','weekly','monthly','annual'].includes(period))throw new Error(`${label}: period inválido.`);
      if(!validDate(cmd.date))throw new Error(`${label}: date inválida. Use AAAA-MM-DD.`);
      const maturity=cmd.maturity===undefined||cmd.maturity===null?null:cmd.maturity;
      if(maturity!==null&&(!validDate(maturity)||maturity<cmd.date))throw new Error(`${label}: maturity deve ser igual ou posterior à aplicação.`);
      const active=cmd.active===undefined||cmd.active===null?true:cmd.active;
      if(typeof active!=='boolean')throw new Error(`${label}: active deve ser true ou false.`);
      const id=randomId();
      if(investmentIds.has(id))throw new Error(`${label}: id gerado repetido. Tente novamente.`);
      investmentIds.add(id);
      nextInvestments.push({id,name,amount,type,mode:mode==='fixed'?'principal':mode,rate,period,date:cmd.date,maturity,active,movements:[],updatedAt:Date.now()});
      descriptions.push(`Cadastrar investimento "${name}" — ${money(amount)} em ${dateBR(cmd.date)}, ${rate}% ${mode==='cdi'?'do CDI':'do valor investido'}, apuração ${periodLabel(period)}`);
      }
    }else if(action==='add_investment_movement'){
      const item=piridonaFindInvestment(nextInvestments,cmd,label);
      const kind=cmd.kind,value=Number(cmd.value);
      if(!['deposit','withdrawal'].includes(kind))throw new Error(`${label}: kind deve ser deposit (aporte) ou withdrawal (resgate).`);
      if(!Number.isFinite(value)||value<=0)throw new Error(`${label}: value deve ser maior que zero.`);
      if(!validDate(cmd.date))throw new Error(`${label}: date inválida. Use AAAA-MM-DD.`);
      if(item.type==='cripto')throw new Error(`${label}: cripto não usa aporte/resgate; registre outra compra com add_investment type cripto.`);
      if(cmd.date<item.date||cmd.date>today())throw new Error(`${label}: date deve estar entre a aplicação e hoje.`);
      if(item.maturity&&cmd.date>item.maturity)throw new Error(`${label}: date ultrapassa o vencimento.`);
      if(kind==='withdrawal'&&value>investmentSummary(item,cmd.date).gross+0.000001)throw new Error(`${label}: o resgate não pode superar o saldo bruto disponível na data informada.`);
      item.movements=[...(item.movements||[]),{id:randomId(),kind,value,date:cmd.date}];
      item.updatedAt=Date.now();
      descriptions.push(`${kind==='deposit'?'Aporte':'Resgate'} de ${money(value)} em "${item.name}" em ${dateBR(cmd.date)}`);
    }else if(action==='set_investment_active'){
      const item=piridonaFindInvestment(nextInvestments,cmd,label);
      if(typeof cmd.active!=='boolean')throw new Error(`${label}: active deve ser true ou false.`);
      item.active=cmd.active;
      item.updatedAt=Date.now();
      descriptions.push(`${cmd.active?'Ativar':'Encerrar'} investimento "${item.name}"`);
    }else{
      throw new Error(`${label}: action desconhecida "${String(action||'')} ". Ações válidas: add_record, set_record_status, delete_record, add_investment, add_investment_movement, set_investment_active.`);
    }
  });
  const normalized=normalizeVault({records:nextRecords,investments:nextInvestments,deletedIds:nextDeletedIds.slice(-100000),goal:goalPercent,goalUpdatedAt,plan});
  return {descriptions,next:normalized};
}
function buildPiridonaSummary(){
  if(!cryptoKey)throw new Error('Desbloqueie o aplicativo primeiro.');
  const month=currentMonth();
  const list=monthRecords(month);
  const received=list.filter(i=>i.type==='in'&&i.status==='received').reduce((s,i)=>s+i.value,0);
  const paid=list.filter(i=>i.type==='out'&&i.status==='paid').reduce((s,i)=>s+i.value,0);
  const pendingIn=list.filter(i=>i.type==='in'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  const pendingOut=list.filter(i=>i.type==='out'&&i.status==='pending').reduce((s,i)=>s+i.value,0);
  const pending=[...records].filter(i=>i.status==='pending').sort((a,b)=>a.date.localeCompare(b.date)).slice(0,200);
  const lines=[];
  lines.push(`RESUMO PARA ${assistantName()?assistantName().toUpperCase():'O ASSISTENTE'} — Meu Controle Financeiro — ${today()} — mês ${month}`);
  lines.push(`Mês ${month}: recebido ${money(received)} · pago ${money(paid)} · saldo ${money(received-paid)} · a receber ${money(pendingIn)} · a pagar ${money(pendingOut)}`);
  lines.push(`Meta de economia: ${goalPercent}% · Renda planejada: ${money(Number(plan.income||0))}`);
  lines.push(`Pendentes (${pending.length}):`);
  if(!pending.length)lines.push('- nenhum lançamento pendente');
  pending.forEach(i=>lines.push(`- [${i.id}] ${i.type==='in'?'receita':'despesa'} | ${i.desc} | ${money(i.value)} | ${i.date} | ${i.category} | ${i.status} | cartão: ${i.card?i.card:'sem cartão'}`));
  lines.push(`Investimentos (${investments.length}):`);
  if(!investments.length)lines.push('- nenhum investimento');
  investments.forEach(item=>{
    let extra='';
    try{const s=investmentSummary(item);extra=` | capital ${money(s.capital)} | bruto ${money(s.capitalized)} | rendimento ${money(s.profit)} | líquido ${money(s.net)}`;}catch(_){}
    lines.push(`- [${item.id}] ${item.name} | ${money(item.amount)} | ${item.rate}% ${item.mode==='cdi'?'do CDI':'do valor investido'} | apuração ${periodLabel(item.period)} | ${item.date} | ${item.type} | ${item.active?'ativo':'encerrado'}${extra}`);
  });
  return lines.join('\n');
}
function piridonaShowResult(message,isError){
  const el=$('piridonaResult');
  if(el){el.textContent=message;el.classList.toggle('warning-text',Boolean(isError));}
}
async function copyPiridonaSummary(){
  try{
    const text=buildPiridonaSummary();
    const ta=$('piridonaSummary');
    if(ta)ta.value=text;
    if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
      await navigator.clipboard.writeText(text);
    }else if(ta&&typeof document.execCommand==='function'){
      ta.focus();ta.select();document.execCommand('copy');
    }else{
      throw new Error('Copie o texto da caixa abaixo manualmente.');
    }
    piridonaShowResult(`Resumo copiado. Cole no WhatsApp para ${assistantName()||'seu assistente'}.`);
  }catch(e){piridonaShowResult(`Não foi possível copiar: ${e.message}`,true);}
}
function previewPiridonaCommands(){
  try{
    const parsed=parsePiridonaCommands($('piridonaCommands')?.value||'');
    const plan=validatePiridonaCommands(parsed);
    piridonaCommandPreview=plan;
    const box=$('piridonaPreview');
    if(box)box.innerHTML='<ol>'+plan.descriptions.map(d=>`<li>${escapeHTML(d)}</li>`).join('')+'</ol><p class="muted">Confira a lista acima. Nada foi alterado ainda.</p>';
    piridonaShowResult(`${plan.descriptions.length} comando(s) pronto(s) para aplicar.`);
  }catch(e){
    piridonaCommandPreview=null;
    if($('piridonaPreview'))$('piridonaPreview').innerHTML='';
    piridonaShowResult(`Pré-visualização falhou: ${e.message}`,true);
  }
}
async function applyPiridonaCommands(){
  try{
    if(!cryptoKey)throw new Error('Desbloqueie o aplicativo primeiro.');
    const parsed=parsePiridonaCommands($('piridonaCommands')?.value||'');
    const plan=validatePiridonaCommands(parsed);
    if(!confirm(`Aplicar ${plan.descriptions.length} comando(s)?\n\n${plan.descriptions.join('\n')}`))return;
    const oldRecords=records,oldInvestments=investments,oldDeleted=deletedIds;
    records=plan.next.records;investments=plan.next.investments;deletedIds=plan.next.deletedIds;
    try{
      const result=await persist();
      piridonaCommandPreview=null;
      if($('piridonaCommands'))$('piridonaCommands').value='';
      if($('piridonaPreview'))$('piridonaPreview').innerHTML='';
      render();
      piridonaShowResult(`Comandos aplicados: ${plan.descriptions.length}. ${persistenceFeedback(result,'Dados')}`);
    }catch(e){
      records=oldRecords;investments=oldInvestments;deletedIds=oldDeleted;render();
      throw e;
    }
  }catch(e){piridonaShowResult(`Não foi possível aplicar: ${e.message}`,true);}
}
async function loadPiridonaCommandsFile(file){
  if(!file)return;
  if(file.size>1024*1024){piridonaShowResult('Arquivo maior que 1 MB.',true);return;}
  const text=await file.text();
  if($('piridonaCommands'))$('piridonaCommands').value=text;
  previewPiridonaCommands();
}

/* Distribuição e meta */
async function applySuggestedPlan(){
  const income=Number($('planIncome')?.value||0);
  if(!Number.isFinite(income)||income<=0)return alert('Informe uma renda mensal maior que zero.');
  const old=plan;
  plan={income,percentages:{...DEFAULT_PERCENTAGES},updatedAt:Date.now()};
  try{
    const result=await persist();
    renderPlanning();
    alert(persistenceFeedback(result,'Distribuição sugerida'));
  }catch(error){
    plan=old;
    renderPlanning();
    alert(`Não foi possível salvar a distribuição: ${error.message}`);
  }
}
async function savePlan(){
  const incomeRaw=$('planIncome')?.value??'';
  const income=incomeRaw.trim()===''?getPlanIncome():Number(incomeRaw);
  if(!Number.isFinite(income)||income<0)return alert('Informe uma renda mensal válida.');

  const percentages={};
  let total=0;

  for(const category of CATEGORIES){
    const field=$('planningList')?.querySelector(`[data-plan-category="${CSS.escape(category)}"]`);
    const value=Number(field?.value??0);
    if(!Number.isFinite(value)||value<0||value>100)return alert(`Percentual inválido em ${category}.`);
    percentages[category]=Number(value.toFixed(2));
    total+=value;
  }

  if(total>100.0001)return alert('A soma das categorias não pode ultrapassar 100%.');

  const old=plan;
  plan={income,percentages,updatedAt:Date.now()};

  try{
    const result=await persist();
    renderPlanning();
    alert(persistenceFeedback(result,'Planejamento financeiro'));
  }catch(error){
    plan=old;
    renderPlanning();
    alert(`Não foi possível salvar: ${error.message}`);
  }
}
async function saveGoal(){
  const raw=$('goalPercent')?.value||'',value=Number(raw);
  if(raw.trim()===''||!Number.isFinite(value)||value<0||value>100)return alert('Informe um percentual entre 0 e 100.');
  const old=goalPercent,oldTime=goalUpdatedAt;
  goalPercent=value;goalUpdatedAt=Date.now();
  try{
    const result=await persist();
    render();
    alert(persistenceFeedback(result,'Meta de economia'));
  }catch(error){
    goalPercent=old;goalUpdatedAt=oldTime;
    render();
    alert(`Não foi possível salvar: ${error.message}`);
  }
}

/* Exclusão de conta (Play Store).
   Apaga o cofre da nuvem (financial_vaults) e os dados locais.
   Se o projeto Supabase tiver a função delete_my_account (ver instruções
   do desenvolvedor), ela apaga também o login (auth.users); sem ela,
   os dados são apagados e a sessão encerrada pelo cliente, e a
   mensagem final diz isso com clareza, sem afirmar que o login sumiu. */
async function deleteAccount(){
  const msg=$('deleteAccountMsg');
  const say=t=>{if(msg)msg.textContent=t;};
  const typed=($('deleteAccountConfirm')?.value||'').trim();
  const password=$('deleteAccountPass')?.value||'';
  if(typed!=='EXCLUIR'){say('Digite EXCLUIR, em letras maiúsculas, para confirmar.');return;}
  if(!password){say('Digite sua senha para confirmar a exclusão.');return;}
  if(!confirm('Excluir sua conta e apagar todos os seus dados da nuvem e deste aparelho? Isso não tem volta.'))return;
  let cloudAccount=false,loginDeleted=false;
  const btn=$('deleteAccountBtn'); if(btn)btn.disabled=true;
  try{
    if(currentUser){
      cloudAccount=true;
      await initSupabase();
      /* Revalida a senha e garante que é a mesma conta aberta. */
      const {data:reauth,error:reauthError}=await supabaseClient.auth
        .signInWithPassword({email:currentUser.email,password});
      if(reauthError)throw new Error('Senha incorreta. A conta não foi excluída.');
      if(!reauth?.user||reauth.user.id!==currentUser.id)
        throw new Error('A senha não confere com a conta aberta. Nada foi apagado.');
      const userId=currentUser.id;
      try{await writeQueue;}catch(_){}
      if(realtimeChannel){try{await supabaseClient.removeChannel(realtimeChannel);}catch(_){} realtimeChannel=null;}
      /* 1) Tenta a função do servidor que apaga dados + login. */
      try{
        const {error:rpcError}=await supabaseClient.rpc('delete_my_account');
        if(!rpcError)loginDeleted=true;
      }catch(_){/* função ainda não criada no Supabase: segue pelo cliente */}
      if(!loginDeleted){
        /* 2) Apaga o cofre da nuvem desta conta e confere que sumiu. */
        const {error:delError}=await supabaseClient.from('financial_vaults')
          .delete().eq('user_id',userId);
        if(delError)throw new Error('Não foi possível apagar seus dados da nuvem agora. Nada foi apagado neste aparelho; tente de novo com internet ou peça a exclusão pela página Excluir conta.');
        const {data:rest,error:checkError}=await supabaseClient.from('financial_vaults')
          .select('user_id').eq('user_id',userId).maybeSingle();
        if(checkError)throw checkError;
        if(rest)throw new Error('Seus dados ainda estão na nuvem. A exclusão não foi concluída; tente novamente.');
      }
      try{await supabaseClient.auth.signOut();}catch(_){}
    }else{
      /* Modo somente neste aparelho: confere a senha do cofre local. */
      const local=await localVaultInfo();
      if(local.exists){
        try{
          const key=await deriveKey(password,local.meta.salt);
          await decryptData(local.blob,key);
        }catch(_){throw new Error('Senha incorreta. Nada foi apagado.');}
      }
    }
    /* Apaga o cofre local deste aparelho (vale também no modo local). */
    await dbClearAll();
    try{localStorage.removeItem(BACKUP_KEY);}catch(_){}
    /* Nome da saudação desta conta/cofre também é apagado do aparelho. */
    forgetWelcomeName();
    currentUser=null;cryptoKey=null;appUnlocked=false;currentLocalOwnerId=null;hideWelcome();
    records=[];investments=[];deletedIds=[];goalPercent=15;goalUpdatedAt=0;
    plan={income:0,percentages:{...DEFAULT_PERCENTAGES},updatedAt:0};editingId=null;remoteRevision=0;
    if($('deleteAccountPass'))$('deleteAccountPass').value='';
    if($('deleteAccountConfirm'))$('deleteAccountConfirm').value='';
    $('app')?.classList.add('hidden');$('lock')?.classList.remove('hidden');
    if($('pass'))$('pass').value='';
    if(cloudAccount&&!loginDeleted){
      showMessage('Seus dados da nuvem e deste aparelho foram apagados e a sessão foi encerrada. O login (e-mail e senha) ainda pode existir no provedor, porque a remoção do login depende de uma função no servidor que ainda não confirmou a exclusão. Para remover o login de vez, peça pela página Excluir conta. Obrigado por usar o Meu Controle Financeiro.');
      setStatus('Dados excluídos; login pendente de remoção definitiva.');
    }else{
      showMessage('Sua conta e seus dados foram excluídos. Obrigado por usar o Meu Controle Financeiro.');
      setStatus('Conta excluída.');
    }
  }catch(error){
    say(error.message||'Não foi possível excluir a conta.');
    alert(error.message||'Não foi possível excluir a conta.');
  }finally{
    if(btn)btn.disabled=false;
  }
}

/* Sessão */
async function logout(){
  if(!confirm('Deseja sair e bloquear o aplicativo?'))return;
  try{await writeQueue;}catch(_){}
  let signOutError=null;
  try{
    if(realtimeChannel&&supabaseClient){await supabaseClient.removeChannel(realtimeChannel);realtimeChannel=null;}
    if(supabaseClient){const {error}=await supabaseClient.auth.signOut();if(error)signOutError=error;}
  }catch(error){signOutError=error;}
  /* Bloqueia e limpa a memória mesmo se o servidor estiver indisponível.
     A saudação some da tela e os campos de nome são limpos; o nome
     salvo continua vinculado à conta para o próximo login dela. */
  currentUser=null;cryptoKey=null;appUnlocked=false;currentLocalOwnerId=null;hideWelcome();
  records=[];investments=[];deletedIds=[];goalPercent=15;goalUpdatedAt=0;
  plan={income:0,percentages:{...DEFAULT_PERCENTAGES},updatedAt:0};editingId=null;remoteRevision=0;
  $('app')?.classList.add('hidden');$('lock')?.classList.remove('hidden');
  if($('pass'))$('pass').value='';
  showMessage(signOutError?'Aplicativo bloqueado neste aparelho. Não foi possível encerrar a sessão remota; confira a conexão antes de usar novamente.':'Sessão encerrada. Os dados permanecem criptografados no aparelho e na nuvem.');
  setStatus(signOutError?'Aplicativo bloqueado localmente; encerramento remoto pendente.':'Aplicativo bloqueado.');
}

/* Eventos */
function bindEvents(){
  $('loginBtn')?.addEventListener('click',async()=>{try{showMessage('');await login();}catch(e){showMessage(`Não foi possível entrar: ${e.message}`);}});
  $('offlineBtn')?.addEventListener('click',async()=>{try{showMessage('');await offlineLogin();}catch(e){showMessage(`Não foi possível abrir localmente: ${e.message}`);}});
  $('createBtn')?.addEventListener('click',async()=>{try{showMessage('');await createAccount();}catch(e){showMessage(`Não foi possível criar a conta: ${e.message}`);}});
  $('offlineBtn')?.classList.remove('hidden');
  $('pass')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('loginBtn')?.click();}});
  $('welcomeNameSaveBtn')?.addEventListener('click',saveWelcomeNameFromTop);
  $('welcomeNameSkipBtn')?.addEventListener('click',skipWelcomeName);
  $('welcomeNameInput')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveWelcomeNameFromTop();}});
  $('profileNameSaveBtn')?.addEventListener('click',saveProfileName);
  $('profileNameInput')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveProfileName();}});
  $('saveBtn')?.addEventListener('click',saveRecord);
  $('investmentSave')?.addEventListener('click',saveInvestment);
  $('investmentReset')?.addEventListener('click',resetInvestmentForm);
  $('investmentMode')?.addEventListener('change',toggleInvestmentRateFields);
  $('investmentType')?.addEventListener('change',toggleInvestmentRateFields);
  $('investmentAmount')?.addEventListener('input',()=>{if($('investmentType')?.value==='cripto')syncCryptoQuantity();});
  $('investmentCryptoBuyPrice')?.addEventListener('input',syncCryptoQuantity);
  $('investmentCryptoRetry')?.addEventListener('click',retryCryptoQuotes);
  toggleInvestmentRateFields();
  $('investmentList')?.addEventListener('click',handleInvestmentAction);
  $('investmentReportMonth')?.addEventListener('change',renderInvestmentReports);
  $('investmentCdiRetry')?.addEventListener('click',retryInvestmentCDI);
  $('cancelEditBtn')?.addEventListener('click',()=>{resetEntryForm();showTab('expenses');});
  $('recordCard')?.addEventListener('change',syncCustomCardField);
  $('type')?.addEventListener('change',()=>{if($('type').value==='in')$('category').value='Salário';else if($('category').value==='Salário')$('category').value='Moradia';});
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
  $('planningList')?.addEventListener('input',handlePlanInput);
  $('planSuggest')?.addEventListener('click',applySuggestedPlan);
  $('planSave')?.addEventListener('click',savePlan);
  $('goalSave')?.addEventListener('click',saveGoal);
  $('expenseMonth')?.addEventListener('change',renderExpenses);
  $('expenseSearch')?.addEventListener('input',renderExpenses);
  $('expenseList')?.addEventListener('click',handleRecordAction);
  $('homePendingBtn')?.addEventListener('click',()=>{homePaymentFilter='pending';renderHomePayments();});
  $('homePaidBtn')?.addEventListener('click',()=>{homePaymentFilter='paid';renderHomePayments();});
  $('exportBtn')?.addEventListener('click',async()=>{try{await exportBackup();}catch(e){alert(`Não foi possível criar o backup: ${e.message}`);}});
  $('importBtn')?.addEventListener('click',importBackup);
  $('assistantNameSaveBtn')?.addEventListener('click',saveAssistantName);
  $('piridonaCopyBtn')?.addEventListener('click',copyPiridonaSummary);
  $('piridonaPreviewBtn')?.addEventListener('click',previewPiridonaCommands);
  $('piridonaApplyBtn')?.addEventListener('click',applyPiridonaCommands);
  $('piridonaFile')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f)loadPiridonaCommandsFile(f).catch(err=>piridonaShowResult(`Não foi possível ler o arquivo: ${err.message}`,true));});
  $('homePaymentList')?.addEventListener('click',handleRecordAction);
  $('cardsMonthList')?.addEventListener('click',handleRecordAction);
  $('dueSoonList')?.addEventListener('click',handleRecordAction);
  $('expenseCategory')?.addEventListener('change',renderExpenses);
  $('expenseStatus')?.addEventListener('change',renderExpenses);
  $('cardsMonth')?.addEventListener('change',renderCardsMonth);
  $('cardsMonth')?.addEventListener('input',renderCardsMonth);
  $('contasMonth')?.addEventListener('change',renderHomePayments);
  $('contasMonth')?.addEventListener('input',renderHomePayments);
  $('printSummaryBtn')?.addEventListener('click',()=>window.print());
  $('quickRow')?.addEventListener('click',e=>{const b=e.target.closest('button[data-quick-desc]');if(!b)return;$('desc').value=b.dataset.quickDesc;$('category').value=b.dataset.quickCategory||'Outros';$('type').value='out';$('value')?.focus();});
  $('recurringList')?.addEventListener('click',e=>{const b=e.target.closest('button[data-recurring-stop]');if(!b)return;if(!confirm('Parar a repetição mensal desta conta? Os lançamentos já criados não serão apagados.'))return;stopRecurring(b.dataset.recurringStop);});
  $('syncBtn')?.addEventListener('click',async()=>{try{await syncNow();}catch(e){setStatus(`Falha na sincronização: ${e.message}`);alert(`Não foi possível sincronizar: ${e.message}`);}});
  $('logoutBtn')?.addEventListener('click',logout);
  $('deleteAccountBtn')?.addEventListener('click',deleteAccount);
  $('homeLogoutBtn')?.addEventListener('click',logout);
}

/* Inicialização */
async function boot(){
  bindEvents();
  /* Tela de login nunca mostra nome: saudação começa escondida e limpa. */
  appUnlocked=false;currentLocalOwnerId=null;hideWelcome();
  applyAssistantName();
  if($('date'))$('date').value=today();
  if($('expenseMonth'))$('expenseMonth').value=currentMonth();
  if($('cardsMonth'))$('cardsMonth').value=currentMonth();
  if($('contasMonth'))$('contasMonth').value=currentMonth();
  resetEntryForm();
  $('lock')?.classList.remove('hidden');$('app')?.classList.add('hidden');
  $('createBtn')?.classList.remove('hidden');$('loginBtn')?.classList.remove('hidden');$('offlineBtn')?.classList.remove('hidden');
  const intro=$('lock')?.querySelector('.center .muted');
  if(intro)intro.textContent='Entre com seu e-mail e senha para acessar seus dados criptografados e sincronizados. Você também pode abrir o cofre local quando estiver sem internet.';
  if($('syncInfo'))$('syncInfo').textContent='Entre na conta e use Sincronizar agora para atualizar o cofre na nuvem.';
  try{
    await initSupabase();
    const {data:{session}}=await supabaseClient.auth.getSession();
    if(session){
      /* A sessão pode permanecer autenticada; o cofre só abre após informar a senha. */
      currentUser=null;
    }
    setStatus('Entre com seu e-mail e senha para acessar o cofre sincronizado.');
    if(!window.isSecureContext)showMessage('Abra o aplicativo pelo endereço HTTPS para habilitar a criptografia.');
  }catch(e){
    setStatus('Não foi possível iniciar o serviço de nuvem. Confira sua conexão.');
    showMessage(e.message);
  }
}
window.addEventListener('online',()=>{
  if(currentUser&&cryptoKey)syncNow().catch(e=>setStatus(`Sincronização pendente: ${e.message}`));
  if(cryptoKey&&investments.some(x=>x.mode==='cdi')){
    delete investmentRatesCache.failedFor;
    loadInvestmentCDI().then(()=>renderInvestments());
  }
});
window.addEventListener('error',e=>console.error('[MCF] Erro JavaScript:',e.error||e.message));
window.addEventListener('unhandledrejection',e=>console.error('[MCF] Falha assíncrona:',e.reason));
if('serviceWorker'in navigator&&window.isSecureContext){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>r.update().catch(()=>{})).catch(e=>console.warn('[MCF] Service Worker não registrado:',e)));
}
document.addEventListener('DOMContentLoaded',boot);

function alternarOlhoSenha(btn,id){const c=document.getElementById(id);if(!c)return;const mostrar=c.type==='password';c.type=mostrar?'text':'password';btn.textContent=mostrar?'🙈':'👁️';c.focus()}
