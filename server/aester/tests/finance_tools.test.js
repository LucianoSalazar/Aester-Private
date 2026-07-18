import assert from 'assert/strict';
import { mkdtemp, readFile, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { handleFinanceMessage, prepareFinanceIntent } from '../finance/finance-tools.js';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'aester-finance-'));
const storePath = path.join(tempDir, 'finance_store.json');

try {
  const firstIntent = prepareFinanceIntent({
    rawText: 'Aester, gaste 3500 en comida',
    chatId: 5938605126,
    source: 'telegram',
  });
  assert.equal(firstIntent.financeIntent, 'add_expense');
  assert.equal(firstIntent.amount, 3500);
  assert.equal(firstIntent.category, 'comida');

  const first = await handleFinanceMessage(firstIntent, { storePath });
  assert.equal(first.ok, true);
  assert.match(first.text, /Registre este gasto/i);

  const second = await handleFinanceMessage({
    rawText: 'Aester, gaste 12000 en transporte',
    chatId: 5938605126,
    source: 'telegram',
  }, { storePath });
  assert.equal(second.ok, true);

  const summary = await handleFinanceMessage({
    rawText: 'Aester, cuanto he gastado hoy',
    chatId: 5938605126,
    source: 'telegram',
  }, { storePath });
  assert.equal(summary.ok, true);
  assert.equal(summary.summary.totalToday, 15500);
  assert.equal(summary.summary.byCategory.comida, 3500);
  assert.equal(summary.summary.byCategory.transporte, 12000);

  const store = JSON.parse(await readFile(storePath, 'utf8'));
  assert.equal(store.expenses.length, 2);
  assert.equal(store.expenses[0].currency, 'CLP');
  assert.equal(store.expenses[0].createdBy, 'Luciano');

  const open = await handleFinanceMessage({
    rawText: 'Aester, abre Finance',
    source: 'telegram',
  }, { storePath });
  assert.match(open.text, /script\.google\.com\/macros/);

  console.log('finance tools tests ok');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
