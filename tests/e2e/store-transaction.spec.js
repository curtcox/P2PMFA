import { expect, test } from '@playwright/test';

test('store helpers save everything or nothing and report the first failure', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const s = await import('/js/store.js'), { settings, alertMeta } = s.STORES;
    const failed = (promise) => promise.then(() => 'saved', (error) => error.message);
    const out = {};
    out.value = await s.storeTransaction([settings], (stores) => [stores[settings].get('t')], ([before], stores) => {
      stores[settings].put('one', 't'); return before ?? 'empty';
    });
    out.thrown = await failed(s.storeTransaction([settings], (stores) => [stores[settings].get('t')], (_rows, stores) => {
      stores[settings].put('two', 't'); throw new Error('Invented failure');
    }));
    out.async = await failed(s.storeTransaction([settings], (stores) => [stores[settings].get('t')], async (_rows, stores) => { stores[settings].put('three', 't'); }));
    out.aborted = await failed(s.storeTransaction([settings], (stores) => [stores[settings].get('t')], (_rows, stores) => {
      stores[settings].put('four', 't'); stores[settings].transaction.abort();
    }, { message: 'Plain words' }));
    out.kept = await s.getSetting('t');
    out.ledger = [await s.ledgerTransaction('list', (rows) => rows.push('a')), await s.ledgerTransaction('list', (rows) => rows.push('b')), await s.getSetting('list')];
    out.ledgerFailure = await failed(s.ledgerTransaction('list', (rows) => { rows.push('c'); throw new Error('Refused'); }));
    out.ledgerKept = await s.getSetting('list');
    out.tables = await s.tableTransaction([alertMeta], ({ tables, put, remove }) => {
      put(alertMeta, { id: 'x' }); put(alertMeta, { id: 'y' }); remove(alertMeta, 'x');
      return [...tables[alertMeta].keys()];
    });
    out.tablesKept = await s.tableTransaction([alertMeta], ({ tables }) => [...tables[alertMeta].keys()]);
    out.outside = await failed(s.tableTransaction([alertMeta], ({ put }) => put(settings, { id: 'z' })));
    return out;
  });
  expect(result).toMatchObject({
    value: 'empty', thrown: 'Invented failure', async: 'Storage transactions must be synchronous', aborted: 'Plain words', kept: 'one',
    ledger: [1, 2, ['a', 'b']], ledgerFailure: 'Refused', ledgerKept: ['a', 'b'], tables: ['y'], tablesKept: ['y'],
  });
  expect(result.outside).not.toBe('saved');
});
