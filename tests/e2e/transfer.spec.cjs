const {
  test, expect, item, seed, sectionAction, openTransfer, downloadList, uploadList, exportData
} = require('./fixtures.cjs');

for (const view of ['List', 'Categories']) {
  test(`share names from each group in ${view} view`, async ({ app }, testInfo) => {
    await seed(app, [
      { text: 'Milk', category: 'Dairy' }, { text: 'Bread', completed: true, category: 'Bakery' },
      { text: 'Apple', category: 'Bakery' }, { text: 'Cheese', completed: true, category: 'Dairy' },
      { text: 'Salt' }
    ]);
    await app.getByRole('button', { name: view, exact: true }).click();
    const original = await app.evaluate(() => localStorage.getItem('task-done-items'));
    await app.evaluate(() => {
      window.sharedNames = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true, value: async data => { window.sharedNames.push(data); }
      });
      Object.defineProperty(navigator, 'canShare', {
        configurable: true, value: data => Object.keys(data).length === 1 && typeof data.text === 'string'
      });
    });
    await app.getByRole('button', { name: 'List actions' }).click();
    await expect(app.locator('#transferOptions').getByRole('menuitem', {
      name: /Share/, includeHidden: true
    })).toHaveCount(0);
    await app.getByRole('button', { name: 'List actions' }).click();
    for (const completed of [false, true]) {
      const section = app.locator('.task-group-header').filter({ hasText: completed ? 'Bought (' : 'To Buy (' });
      const trigger = section.getByRole('button', { name: 'More actions' });
      await trigger.click();
      await expect(section.getByRole('menuitem')).toHaveText([
        'Sort', 'Clean', 'Share', completed ? 'Uncheck all' : 'Check all', 'Delete all'
      ]);
      const share = section.getByRole('menuitem', { name: 'Share', exact: true });
      await share.scrollIntoViewIfNeeded();
      await expect(share).toBeInViewport();
      await expect(share).toBeEnabled();
      await expect(app.getByRole('menuitem', { name: 'Share', exact: true })).toHaveCount(1);
      expect(await section.locator('.action-menu-options button').evaluateAll(buttons => buttons.every(button =>
        button.scrollWidth <= button.clientWidth))).toBe(true);
      await testInfo.attach(`share-menu-${view}-${completed}`, { body: await app.screenshot(), contentType: 'image/png' });
      await share.click();
      await expect(app.locator('#appStatus')).toHaveText('List shared.');
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    }
    expect(await app.evaluate(() => window.sharedNames)).toEqual([
      { text: view === 'List' ? 'Milk\nApple\nSalt' : 'Apple\nMilk\nSalt' },
      { text: 'Bread\nCheese' }
    ]);
    expect(await app.evaluate(() => localStorage.getItem('task-done-items'))).toBe(original);
    await expect(app.locator('#transferOptions')).toBeHidden();
  });

  test(`export every item in ${view} view and import the downloaded file`, async ({ app }) => {
    await seed(app, [
      { text: 'Milk', category: 'Dairy' }, { text: 'Bread', completed: true, category: 'Bakery' }
    ]);
    await app.getByRole('button', { name: view, exact: true }).click();
    const { download, buffer, data } = await downloadList(app);
    await expect(app.locator('#appStatus')).toContainText('Includes all 2 items');
    expect(download.suggestedFilename()).toMatch(/^shopping-list-\d{4}-\d{2}-\d{2}\.json$/);
    expect(data.format).toBe('shopping-list');
    expect(data.version).toBe(1);
    expect(new Date(data.exportedAt).toISOString()).toBe(data.exportedAt);
    expect(data.items).toEqual([
      { id: 'seed-0', text: 'Milk', completed: false, category: 'Dairy' },
      { id: 'seed-1', text: 'Bread', completed: true, category: 'Bakery' }
    ]);
    expect(data).not.toHaveProperty('theme');
    expect(data).not.toHaveProperty('view');
    await seed(app, []);
    await openTransfer(app, 'Import list');
    await uploadList(app, buffer);
    await expect(app.locator('#importFeedback')).toContainText('2 will be added');
    await app.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await app.reload();
    await expect(app.locator('.task')).toHaveCount(2);
    await expect(item(app, 'Bread').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
    await expect(item(app, 'Milk').locator('.category-button')).toHaveText('Dairy');
    await expect(item(app, 'Milk')).not.toHaveAttribute('data-task-id', 'seed-0');
  });
}

for (const mode of ['absent', 'unsupported', 'failure']) {
  test(`sharing copies names when native sharing is ${mode}`, async ({ app }) => {
    await seed(app, [{ text: 'Milk', category: 'Dairy' }, { text: 'Apple' }, { text: 'Bread', completed: true }]);
    await app.evaluate(mode => {
      window.copiedNames = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText: async text => { window.copiedNames.push(text); } }
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true, value: mode === 'absent' ? undefined : async () => {
          throw new DOMException('Unavailable', 'NotAllowedError');
        }
      });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => mode !== 'unsupported' });
    }, mode);
    const trigger = await sectionAction(app, false, 'Share');
    await expect(app.locator('#appStatus')).toHaveText('Item names copied to clipboard.');
    expect(await app.evaluate(() => window.copiedNames)).toEqual(['Milk\nApple']);
    await expect(trigger).toBeFocused();
    const completedTrigger = await sectionAction(app, true, 'Share');
    expect(await app.evaluate(() => window.copiedNames)).toEqual(['Milk\nApple', 'Bread']);
    await expect(completedTrigger).toBeFocused();
  });
}

test('cancelling sharing does not copy names or display an error', async ({ app }) => {
  await seed(app, [{ text: 'Milk' }]);
  await app.evaluate(() => {
    window.copiedNames = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); }
    });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => { window.copiedNames.push(text); } }
    });
  });
  const trigger = await sectionAction(app, false, 'Share');
  await expect(trigger).toBeFocused();
  await expect(app.locator('#appStatus')).toBeHidden();
  expect(await app.evaluate(() => window.copiedNames)).toEqual([]);
});

test('sharing reports clipboard denial without changing items', async ({ app }) => {
  await seed(app, [{ text: 'Milk' }]);
  const original = await app.evaluate(() => localStorage.getItem('task-done-items'));
  await app.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }
    });
  });
  const trigger = await sectionAction(app, false, 'Share');
  await expect(app.locator('#appStatus')).toContainText('could not be shared or copied');
  await expect(trigger).toBeFocused();
  expect(await app.evaluate(() => localStorage.getItem('task-done-items'))).toBe(original);
});

test('share options exist only in nonempty section menus and return after undo', async ({ app }) => {
  await app.getByRole('button', { name: 'List actions' }).click();
  await expect(app.locator('#transferOptions button')).toHaveText(['Undo changes', 'Export list', 'Import list']);
  await expect(app.locator('.task-group-header')).toHaveCount(0);
  await seed(app, [{ text: 'Milk' }]);
  const pending = app.locator('.task-group-header').filter({ hasText: 'To Buy (' });
  const completed = app.locator('.task-group-header').filter({ hasText: 'Bought (' });
  await expect(pending).toHaveCount(1);
  await expect(completed).toHaveCount(0);
  await pending.getByRole('button', { name: 'More actions' }).click();
  await expect(pending.getByRole('menuitem', { name: 'Share', exact: true })).toBeEnabled();
  await pending.getByRole('button', { name: 'More actions' }).click();
  await item(app, 'Milk').getByRole('button', { name: 'Complete: Milk', exact: true }).click();
  await expect(pending).toHaveCount(0);
  await expect(completed).toHaveCount(1);
  await completed.getByRole('button', { name: 'More actions' }).click();
  await expect(completed.getByRole('menuitem', { name: 'Share', exact: true })).toBeEnabled();
  await completed.getByRole('button', { name: 'More actions' }).click();
  await openTransfer(app, 'Undo changes');
  await expect(pending).toHaveCount(1);
  await expect(completed).toHaveCount(0);
  await pending.getByRole('button', { name: 'More actions' }).click();
  await expect(pending.getByRole('menuitem', { name: 'Share', exact: true })).toBeEnabled();
  await pending.getByRole('button', { name: 'More actions' }).click();
  await sectionAction(app, false, 'Delete all');
  await expect(app.locator('.task-group-header')).toHaveCount(0);
});

test('empty lists can also be exported', async ({ app }) => {
  const { data } = await downloadList(app);
  expect(data.items).toEqual([]);
  await expect(app.locator('#appStatus')).toContainText('Includes all 0 items');
});

test('merge preserves local data, deduplicates and is idempotent', async ({ app }) => {
  await seed(app, [{ text: 'Milk', category: 'Dairy', completed: true }], {
    'theme-preference': 'light', 'task-view-preference': 'categories'
  });
  const shared = exportData([
    { id: 'foreign-0', text: ' milk ', completed: false, category: 'Changed' },
    { id: 'foreign-1', text: 'Cheese', completed: false, category: 'dairy' },
    { id: 'foreign-2', text: ' CHEESE ', completed: true, category: 'Other' }
  ]);
  await openTransfer(app, 'Import list');
  await uploadList(app, shared);
  await expect(app.locator('#importFeedback')).toContainText('1 will be added; 2 matching or repeated names');
  await app.getByRole('button', { name: 'Import', exact: true }).click();
  await app.reload();
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await expect(item(app, 'Milk').locator('.category-button')).toHaveText('Dairy');
  await expect(item(app, 'Cheese').locator('.category-button')).toHaveText('Dairy');
  await expect(item(app, 'Cheese')).not.toHaveAttribute('data-task-id', 'foreign-1');
  await expect(app.locator('body')).toHaveClass(/light-mode/);
  await expect(app.getByRole('button', { name: 'Categories', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openTransfer(app, 'Import list');
  await uploadList(app, shared);
  await expect(app.locator('#importFeedback')).toContainText('Nothing new to import');
  await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
  await app.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(app.getByRole('button', { name: 'List actions' })).toBeFocused();
});

test('cancel a preview or close with Escape without importing', async ({ app }) => {
  for (const close of ['cancel', 'escape']) {
    await openTransfer(app, 'Import list');
    await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
    await uploadList(app, exportData([{ id: 'foreign', text: 'Milk', completed: false, category: null }]));
    await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeEnabled();
    if (close === 'cancel') await app.getByRole('button', { name: 'Cancel', exact: true }).click();
    else await app.keyboard.press('Escape');
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await expect(app.locator('.task')).toHaveCount(0);
  }
  await openTransfer(app, 'Import list');
  await expect(app.getByLabel('Choose an exported list')).toHaveValue('');
  await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
});

const invalidFiles = [
  ['invalid JSON', Buffer.from('{broken')],
  ['unsupported format', { format: 'other', version: 1, items: [] }],
  ['unsupported version', { format: 'shopping-list', version: 99, items: [] }],
  ['invalid items', exportData([{ id: 'bad', text: 42, completed: false, category: null }])],
  ['oversized file', Buffer.alloc(5 * 1024 * 1024 + 1, ' ') ]
];

for (const [label, contents] of invalidFiles) {
  test(`reject ${label} without changing local items`, async ({ app }) => {
    await seed(app, [{ text: 'Local' }]);
    await openTransfer(app, 'Import list');
    await uploadList(app, contents);
    await expect(app.locator('#importFeedback')).not.toHaveText(/Choose a file|Reading list/);
    await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
    await app.getByRole('button', { name: 'Cancel', exact: true }).click();
    await app.reload();
    await expect(app.locator('.task-text')).toHaveText(['Local']);
  });
}

test('failed import persistence leaves local items unchanged', async ({ app }) => {
  await seed(app, [{ text: 'Local' }]);
  await openTransfer(app, 'Import list');
  await uploadList(app, exportData([{ id: 'foreign', text: 'Milk', completed: false, category: null }]));
  await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeEnabled();
  await app.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'task-done-items') throw new DOMException('Full', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await app.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(app.locator('#importFeedback')).toContainText('Nothing was imported');
  await expect(app.getByRole('button', { name: 'Import', exact: true })).toBeEnabled();
  await app.getByRole('button', { name: 'Cancel', exact: true }).click();
  await app.reload();
  await expect(app.locator('.task-text')).toHaveText(['Local']);
});