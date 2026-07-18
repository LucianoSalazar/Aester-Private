import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { safeText } from '../safety.js';
import { saveFinanceExpense } from '../supabase/supabase-bridge.js';
import {
  FINANCE_WEB_URL,
  financeLinkStatus,
  getFinanceUrl,
  mobileUsesFallback,
} from './finance-config.js';

export const AESTER_FINANCE_APP_URL = FINANCE_WEB_URL;
export const AESTER_FINANCE_APP_API_STATUS = 'requires_google_auth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_STORE_PATH = path.join(ROOT, 'data', 'aester', 'finance', 'finance_store.json');

const CATEGORY_ALIASES = [
  ['comida', /\b(comida|almuerzo|cena|desayuno|restaurant|restaurante|delivery|colacion|supermercado|mercaderia)\b/],
  ['transporte', /\b(transporte|micro|metro|uber|taxi|bencina|combustible|pasaje|bus)\b/],
  ['salud', /\b(salud|medico|doctor|farmacia|remedio|medicamento)\b/],
  ['hogar', /\b(hogar|casa|arriendo|luz|agua|gas|internet|cuenta|cuentas)\b/],
  ['ocio', /\b(ocio|cine|juego|juegos|salida|bar|copete|entretencion)\b/],
  ['ropa', /\b(ropa|zapatilla|zapatillas|polera|pantalon)\b/],
  ['otros', /\b(otro|otros|varios|varia)\b/],
];

function financeStorePath(options = {}) {
  return options.storePath || process.env.AESTER_FINANCE_STORE_PATH || DEFAULT_STORE_PATH;
}

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function todayInChile() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function formatCLP(value) {
  const amount = Number(value || 0);
  return `$${Math.round(amount).toLocaleString('es-CL')} CLP`;
}

function parseAmount(text) {
  const match = String(text || '').match(/(?:\$|clp)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:\s*(?:clp|pesos?))?/i);
  if (!match) return null;
  const raw = match[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.');
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function cleanCategory(raw = '') {
  const category = fold(raw)
    .replace(/\b(y|con|por|para|de|del|la|el|los|las|un|una|unos|unas|en|clp|pesos?)\b/g, ' ')
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!category) return null;
  return category.split(/\s+/).slice(0, 3).join(' ');
}

function parseCategory(text) {
  const source = String(text || '');
  const afterAmount = source.match(/(?:\$|clp)?\s*(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:\s*(?:clp|pesos?))?\s+(?:en|para|por|de)\s+(.+)$/i);
  if (afterAmount) {
    const cleaned = cleanCategory(afterAmount[1]);
    if (cleaned) return cleaned;
  }

  const lowered = fold(source);
  for (const [category, pattern] of CATEGORY_ALIASES) {
    if (pattern.test(lowered)) return category;
  }
  return null;
}

function parseDescription(text, category) {
  const clean = safeText(text, 500)
    .replace(/\b(aester|registra|registrar|anota|agrega|guardar|guarda|gaste|gasto|pague|compre|un|una|de|en|por|para|clp|pesos?)\b/gi, ' ')
    .replace(/\d{1,3}(?:[.,]\d{3})+|\d+/g, ' ')
    .replace(new RegExp(`\\b${String(category || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), ' ')
    .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normalizedClean = fold(clean);
  if (!normalizedClean || /^(gaste|gasto|pague|compre)$/.test(normalizedClean)) return category || '';
  return clean;
}

function detectFinanceDevice(text = '') {
  const lowered = fold(text);
  if (/\b(celular|telefono|movil|mobile|android|iphone|smartphone)\b/.test(lowered)) return 'mobile';
  if (/\b(desktop|pc|notebook|computador|web)\b/.test(lowered)) return 'desktop';
  return 'default';
}

export function prepareFinanceIntent(input = {}) {
  const rawText = safeText(input.rawText ?? input.message ?? input.text ?? '', 1200);
  const lowered = fold(rawText);
  const amount = parseAmount(rawText);
  const category = parseCategory(rawText);
  const source = safeText(input.source || 'telegram', 80) || 'telegram';
  const chatId = input.chatId ?? input.message?.chat?.id ?? 5938605126;
  const device = input.device || detectFinanceDevice(rawText);

  const wantsOpen = /\b(abre|abrir|open|link|abrelo|muestrame)\b.*\b(finance|aester finance|finanzas)\b/.test(lowered)
    || /\b(finance|aester finance|finanzas)\b.*\b(celular|telefono|movil|mobile|android|iphone|smartphone)\b/.test(lowered)
    || /\b(necesito ayuda con mis gastos|ayuda con mis gastos|ordenar mi plata|revisar mis finanzas|quiero revisar mis finanzas)\b/.test(lowered);
  const wantsSummary = /\b(cuanto he gastado|cuanto gaste|cuanto llevo|resumen|gastado hoy|gastos de hoy|muestrame mis gastos|mostrar mis gastos|lista mis gastos|listar gastos)\b/.test(lowered);
  const wantsAdd = /\b(gaste|gasto|registra|registrar|anota|agrega|pague|compre)\b/.test(lowered);

  let financeIntent = 'help';
  if (wantsSummary) financeIntent = 'summary';
  else if (wantsAdd) financeIntent = 'add_expense';
  else if (wantsOpen) financeIntent = 'open_app';
  else if (/\b(finance|finanzas|gasto|gastos|plata|dinero|presupuesto)\b/.test(lowered)) financeIntent = amount ? 'add_expense' : 'help';

  return {
    chatId,
    rawText,
    route: 'finance',
    financeIntent,
    amount,
    category,
    description: category ? parseDescription(rawText, category) : null,
    date: todayInChile(),
    source,
    device,
  };
}

async function readStore(options = {}) {
  const file = financeStorePath(options);
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    return {
      version: 1,
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      updatedAt: parsed.updatedAt || null,
    };
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return { version: 1, expenses: [], updatedAt: null };
  }
}

async function writeStore(store, options = {}) {
  const file = financeStorePath(options);
  await mkdir(path.dirname(file), { recursive: true });
  const nextStore = { ...store, version: 1, updatedAt: new Date().toISOString() };
  const temp = `${file}.tmp`;
  await writeFile(temp, `${JSON.stringify(nextStore, null, 2)}\n`, 'utf8');
  await rename(temp, file);
  return nextStore;
}

export async function ensureFinanceStore(options = {}) {
  const store = await readStore(options);
  await writeStore(store, options);
  return { ok: true, path: financeStorePath(options), count: store.expenses.length };
}

async function addExpense(intent, options = {}) {
  const store = await readStore(options);
  const expense = {
    id: randomUUID(),
    date: intent.date || todayInChile(),
    datetime: new Date().toISOString(),
    amount: Number(intent.amount),
    currency: 'CLP',
    category: cleanCategory(intent.category) || 'otros',
    description: safeText(intent.description || intent.category || 'gasto', 240),
    source: safeText(intent.source || 'telegram', 80) || 'telegram',
    createdBy: safeText(intent.createdBy || 'local-user', 80) || 'local-user',
    sync: {
      appsScript: {
        ok: false,
        status: AESTER_FINANCE_APP_API_STATUS,
        message: 'Apps Script requiere autenticacion Google; gasto guardado localmente.',
      },
    },
  };
  store.expenses.push(expense);
  await writeStore(store, options);
  try {
    const mirror = await saveFinanceExpense(expense, { fallbackLocal: false });
    expense.sync.supabase = {
      ok: Boolean(mirror.ok),
      status: mirror.status || (mirror.ok ? 'ok' : 'disabled'),
      message: mirror.ok
        ? 'Gasto espejado en Supabase.'
        : (mirror.message || 'Supabase no configurado; gasto guardado localmente.'),
    };
  } catch (err) {
    expense.sync.supabase = {
      ok: false,
      status: 'error',
      message: 'Supabase mirror fallo sin bloquear el guardado local.',
    };
  }
  return expense;
}

function summarizeExpenses(expenses = [], date = todayInChile()) {
  const daily = expenses.filter((expense) => expense.date === date);
  const month = date.slice(0, 7);
  const monthly = expenses.filter((expense) => String(expense.date || '').startsWith(month));
  const byCategory = {};
  for (const expense of daily) {
    const category = expense.category || 'otros';
    byCategory[category] = (byCategory[category] || 0) + Number(expense.amount || 0);
  }
  return {
    date,
    month,
    totalToday: daily.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    totalMonth: monthly.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    byCategory,
    recent: expenses.slice(-10).reverse(),
  };
}

function openAppText(intent = {}) {
  const device = intent.device || detectFinanceDevice(intent.rawText);
  const appUrl = getFinanceUrl({ device });
  if (device === 'mobile') {
    return [
      'Listo, mi rey. Te dejo Aester Finance Mobile:',
      '',
      appUrl,
      '',
      mobileUsesFallback()
        ? 'Por ahora la version mobile usa el mismo link oficial, pero la ruta mobile queda preparada para conectar una app dedicada cuando este lista.'
        : 'Esta usando la URL mobile configurada para Aester Finance.',
    ].join('\n');
  }
  return [
    'Aqui tienes Aester Finance, mi rey:',
    appUrl,
    '',
    'Tambien puedo registrar gastos desde aqui. Por ejemplo:',
    "'Aester, gaste 3500 en comida'.",
  ].join('\n');
}

function missingDataText() {
  return [
    'Mi rey, te falto decirme el monto o la categoria. Escribelo asi:',
    "'Aester, gaste 3500 en comida'.",
  ].join('\n');
}

function helpText() {
  return [
    'Mi rey, puedo ayudarte con Aester Finance desde aqui.',
    '',
    `App: ${getFinanceUrl()}`,
    '',
    'Puedes decir:',
    "- 'Aester, abre Finance'",
    "- 'Aester, abre Finance en mi celular'",
    "- 'Aester, gaste 3500 en comida'",
    "- 'Aester, cuanto he gastado hoy'",
  ].join('\n');
}

function expenseSavedText(expense) {
  return [
    'Listo, mi rey. Registre este gasto:',
    '',
    `Monto: ${formatCLP(expense.amount)}`,
    `Categoria: ${expense.category}`,
    `Descripcion: ${expense.description || expense.category}`,
    '',
    "Puedes pedirme: 'cuanto he gastado hoy'.",
  ].join('\n');
}

function summaryText(summary) {
  const categoryLines = Object.entries(summary.byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => `- ${category}: ${formatCLP(amount)}`);
  return [
    `Hoy llevas gastado: ${formatCLP(summary.totalToday)}`,
    '',
    'Por categoria:',
    categoryLines.length ? categoryLines.join('\n') : '- Sin gastos registrados hoy',
    '',
    `Total del mes: ${formatCLP(summary.totalMonth)}`,
  ].join('\n');
}

export async function handleFinanceMessage(input = {}, options = {}) {
  const intent = input.financeIntent ? input : prepareFinanceIntent(input);
  await ensureFinanceStore(options);

  if (intent.financeIntent === 'open_app') {
    const appUrl = getFinanceUrl({ device: intent.device || detectFinanceDevice(intent.rawText) });
    const text = openAppText(intent);
    return {
      ok: true,
      route: 'finance',
      financeIntent: intent.financeIntent,
      telegramText: text,
      text,
      appUrl,
      financeWebUrl: financeLinkStatus().financeWebUrl,
      financeMobileUrl: financeLinkStatus().financeMobileUrl,
      mobileReady: true,
      mobileUsesFallback: mobileUsesFallback(),
      storage: { type: 'local_json', path: financeStorePath(options) },
      appsScript: { ok: false, status: AESTER_FINANCE_APP_API_STATUS },
    };
  }

  if (intent.financeIntent === 'add_expense') {
    if (!intent.amount || !intent.category) {
      return {
        ok: false,
        route: 'finance',
        financeIntent: intent.financeIntent,
        telegramText: missingDataText(),
        text: missingDataText(),
        missing: { amount: !intent.amount, category: !intent.category },
      };
    }
    const expense = await addExpense(intent, options);
    const text = expenseSavedText(expense);
    return {
      ok: true,
      route: 'finance',
      financeIntent: intent.financeIntent,
      telegramText: text,
      text,
      expense,
      storage: { type: 'local_json', path: financeStorePath(options) },
      appsScript: { ok: false, status: AESTER_FINANCE_APP_API_STATUS },
    };
  }

  if (intent.financeIntent === 'summary') {
    const store = await readStore(options);
    const summary = summarizeExpenses(store.expenses, intent.date || todayInChile());
    const text = summaryText(summary);
    return {
      ok: true,
      route: 'finance',
      financeIntent: intent.financeIntent,
      telegramText: text,
      text,
      summary,
      storage: { type: 'local_json', path: financeStorePath(options) },
    };
  }

  return {
    ok: true,
    route: 'finance',
    financeIntent: intent.financeIntent || 'help',
    telegramText: helpText(),
    text: helpText(),
    appUrl: getFinanceUrl(),
    financeWebUrl: financeLinkStatus().financeWebUrl,
    financeMobileUrl: financeLinkStatus().financeMobileUrl,
    mobileReady: true,
    mobileUsesFallback: mobileUsesFallback(),
    storage: { type: 'local_json', path: financeStorePath(options) },
  };
}

export function buildPersonalFinanceBrief(prompt) {
  const intent = prepareFinanceIntent({ rawText: prompt, source: 'desktop' });
  const amounts = [];
  const amount = parseAmount(prompt);
  if (amount) amounts.push(String(amount));
  return {
    ok: true,
    amounts,
    financeIntent: intent.financeIntent,
    appUrl: getFinanceUrl(),
    financeWebUrl: financeLinkStatus().financeWebUrl,
    financeMobileUrl: financeLinkStatus().financeMobileUrl,
    mobileReady: true,
    mobileUsesFallback: mobileUsesFallback(),
    storePath: financeStorePath(),
    message: [
      'Puedo ayudarte a ordenar el panorama y tambien registrar gastos simples en Aester Finance.',
      amounts.length ? `Montos detectados: ${amounts.join(', ')}.` : 'No detecte montos claros; si quieres, dame monto y categoria.',
      'Siguiente paso recomendado: registrar gastos con formato simple y revisar el resumen diario.',
    ].join(' '),
    checklist: [
      'Registrar gasto: Aester, gaste 3500 en comida.',
      'Ver resumen: Aester, cuanto he gastado hoy.',
      'Abrir app visual: Aester, abre Finance.',
      'Separar ingresos, gastos fijos, gastos variables, deudas y ahorro.',
    ],
  };
}
