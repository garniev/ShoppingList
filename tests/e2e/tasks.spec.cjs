const { test, expect, addItems, item, seed, sectionAction, assignCategory, itemAction, openTransfer } = require('./fixtures.cjs');

test('create multiline items, deduplicate and persist changes', async ({ app }) => {
  await expect(app.getByText('You have no items yet.')).toBeVisible();
  await addItems(app, '  Milk  \nBread\n\n milk ');
  await expect(app.locator('.task-text')).toHaveText(['Milk', 'Bread']);
  await item(app, 'Milk').getByRole('button', { name: 'Complete: Milk', exact: true }).click();
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await app.reload();
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await addItems(app, 'MILK');
  await expect(app.locator('.task')).toHaveCount(2);
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await itemAction(app, 'Bread', 'Delete item');
  await app.reload();
  await expect(app.locator('.task-text')).toHaveText(['Milk']);
});

test('open tabs receive additions without overwriting the first list', async ({ app, context }) => {
  const second = await context.newPage();
  await second.goto('/');
  await addItems(app, 'Milk');
  await expect(item(second, 'Milk')).toBeVisible();
  await addItems(second, 'Bread');
  await expect(app.locator('.task-text')).toHaveText(['Milk', 'Bread']);
  await second.reload();
  await expect(second.locator('.task-text')).toHaveText(['Milk', 'Bread']);
});

test('rename validates names and preserves identity, category, order and state', async ({ app }) => {
  await seed(app, [{ text: 'Milc', completed: true, category: 'Dairy' }, { text: 'Bread' }]);
  await itemAction(app, 'Milc', 'Rename');
  const name = app.getByLabel('Item name', { exact: true });
  await name.fill(' bread ');
  await name.press('Enter');
  await expect(name).toBeFocused();
  expect(await name.evaluate(input => input.validationMessage)).toContain('already exists');
  await name.fill(' Milk ');
  await name.press('Enter');
  await expect(app.getByRole('button', { name: 'Item actions: Milk', exact: true })).toBeFocused();
  await app.reload();
  expect(await app.evaluate(() => JSON.parse(localStorage.getItem('task-done-items')))).toEqual([
    { id: 'seed-0', text: 'Milk', category: 'Dairy', completed: true },
    { id: 'seed-1', text: 'Bread', category: null, completed: false }
  ]);
});

test('section keyboard navigation, cancel bulk deletion and restore deletion focus', async ({ app }) => {
  await addItems(app, 'Milk\nBread');
  const menu = app.getByRole('button', { name: 'More actions' });
  await menu.press('ArrowDown');
  await expect(app.getByRole('menuitem', { name: 'Sort' })).toBeFocused();
  await app.keyboard.press('End');
  await expect(app.getByRole('menuitem', { name: 'Delete all' })).toBeFocused();
  await app.keyboard.press('Enter');
  const dialog = app.getByRole('dialog', { name: 'Delete all items', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('2 pending items');
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(menu).toBeFocused();
  await expect(app.locator('.task')).toHaveCount(2);
  await itemAction(app, 'Milk', 'Delete item');
  await expect(item(app, 'Bread').locator('.task-text')).toBeFocused();
  await itemAction(app, 'Bread', 'Delete item');
  await expect(app.getByRole('textbox', { name: 'Add items' })).toBeFocused();
});

test('item menus expose only two actions and support dismissal, keyboard and focus', async ({ app }, testInfo) => {
  await addItems(app, 'Milk\nBread\nApples\nEggs\nRice\nBeans');
  const card = item(app, 'Milk');
  const trigger = card.getByRole('button', { name: 'Item actions: Milk', exact: true });
  const size = await trigger.boundingBox();
  expect(size.width).toBe(32);
  expect(size.height).toBe(32);
  await expect(card.getByRole('button')).toHaveCount(3);
  await expect(card.getByRole('menuitem')).toHaveCount(0);
  await trigger.click();
  await expect(card.getByRole('menuitem')).toHaveText(['Rename', 'Delete item']);
  await expect(card.locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await expect(card.getByRole('menu')).toBeInViewport();
  expect(await card.getByRole('menuitem', { name: 'Delete item' }).evaluate(button => {
    const bounds = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
  })).toBe(true);
  await testInfo.attach('item-actions', { body: await app.screenshot(), contentType: 'image/png' });
  await app.getByRole('heading', { name: 'Shopping List', exact: true }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.press('ArrowDown');
  await expect(card.getByRole('menuitem', { name: 'Rename', exact: true })).toBeFocused();
  await app.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  const otherTrigger = item(app, 'Bread').getByRole('button', { name: 'Item actions: Bread', exact: true });
  await otherTrigger.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(otherTrigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.press('ArrowDown');
  await app.keyboard.press('Enter');
  await expect(app.getByLabel('Item name', { exact: true })).toBeFocused();
  await app.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(card.locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await trigger.press('ArrowDown');
  await app.keyboard.press('End');
  await expect(card.getByRole('menuitem', { name: 'Delete item' })).toBeFocused();
  await app.keyboard.press('Enter');
  const dialog = app.getByRole('dialog', { name: 'Delete item', exact: true });
  await expect(dialog).toContainText('Delete "Milk"?');
  await expect(card).toHaveCount(1);
  await app.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(card).toHaveCount(1);
  await itemAction(app, 'Milk', 'Delete item');
  await expect(card).toHaveCount(0);
  await expect(item(app, 'Bread').locator('.task-text')).toBeFocused();
});

test('delete modals fit the viewport and Escape cancels bulk deletion', async ({ app }, testInfo) => {
  await addItems(app, 'Milk\nBread');
  const trigger = app.getByRole('button', { name: 'More actions', exact: true });
  await trigger.click();
  await app.getByRole('menuitem', { name: 'Delete all', exact: true }).click();
  const dialog = app.getByRole('dialog', { name: 'Delete all items', exact: true });
  await expect(dialog).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeInViewport();
  await testInfo.attach('delete-confirmation', { body: await app.screenshot(), contentType: 'image/png' });
  await app.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(app.locator('.task')).toHaveCount(2);
});

test('blank submissions do nothing and Enter inserts a new line', async ({ app }) => {
  await addItems(app, '  \n  ');
  await expect(app.locator('.task')).toHaveCount(0);
  const input = app.getByRole('textbox', { name: 'Add items' });
  await input.fill('Milk');
  await input.press('End');
  await input.press('Enter');
  await input.pressSequentially('Bread');
  await expect(input).toHaveValue('Milk\nBread');
  await expect(app.locator('.task')).toHaveCount(0);
  await app.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(app.locator('.task-text')).toHaveText(['Milk', 'Bread']);
});

for (const completed of [false, true]) {
  test(`section actions affect only ${completed ? 'bought' : 'pending'} items`, async ({ app }) => {
    await seed(app, [
      { text: 'Zucchini', completed }, { text: 'Apple', completed },
      { text: ' apple ', completed }, { text: 'Other section', completed: !completed }
    ]);
    await sectionAction(app, completed, 'Clean');
    await expect(app.locator('.task')).toHaveCount(3);
    await sectionAction(app, completed, 'Sort');
    const section = app.locator(completed ? '.task.completed .task-text' : '.task:not(.completed) .task-text');
    await expect(section).toHaveText(['Apple', 'Zucchini']);
    await app.reload();
    await expect(section).toHaveText(['Apple', 'Zucchini']);
    await sectionAction(app, completed, 'Delete all');
    await app.reload();
    await expect(app.locator('.task-text')).toHaveText(['Other section']);
  });
}

test('check all, uncheck all and delete all update counts and empty state', async ({ app }) => {
  await addItems(app, 'Milk\nBread');
  await sectionAction(app, false, 'Check all');
  await expect(app.locator('.task.completed')).toHaveCount(2);
  await expect(app.getByText('Bought (2)', { exact: true })).toBeVisible();
  await sectionAction(app, true, 'Uncheck all');
  await expect(app.locator('.task.completed')).toHaveCount(0);
  await expect(app.getByText('To Buy (2)', { exact: true })).toBeVisible();
  await sectionAction(app, false, 'Delete all');
  await app.reload();
  await expect(app.getByText('You have no items yet.')).toBeVisible();
});

test('storage failures show a warning instead of crashing', async ({ app }) => {
  await app.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'task-done-items') throw new DOMException('Storage full', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await addItems(app, 'Milk');
  await expect(app.getByRole('alert')).toContainText('Changes could not be saved');
  await app.getByRole('button', { name: 'Categories', exact: true }).click();
  await expect(app.getByRole('alert')).toContainText('Changes could not be saved');
  await expect(item(app, 'Milk')).toBeVisible();
  await app.reload();
  await expect(app.locator('.task')).toHaveCount(0);
});

test('undo restores individual status changes in reverse order and persists them', async ({ app }) => {
  const undo = app.locator('#undoButton');
  await expect(undo).toBeDisabled();
  await addItems(app, 'Milk\nBread');
  await expect(undo).toBeDisabled();
  await item(app, 'Milk').getByRole('button', { name: 'Complete: Milk', exact: true }).click();
  await item(app, 'Milk').getByRole('button', { name: 'Uncheck: Milk', exact: true }).click();
  await item(app, 'Bread').getByRole('button', { name: 'Complete: Bread', exact: true }).click();
  await openTransfer(app, 'Undo changes');
  await expect(item(app, 'Bread').locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await openTransfer(app, 'Undo changes');
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await app.getByRole('button', { name: 'List actions' }).click();
  await undo.focus();
  await undo.press('Enter');
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await expect(undo).toBeDisabled();
  await expect(app.getByRole('button', { name: 'List actions' })).toBeFocused();
  await app.reload();
  await expect(app.locator('.task.completed')).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await item(app, 'Bread').getByRole('button', { name: 'Complete: Bread', exact: true }).click();
  await expect(undo).toBeEnabled();
  await app.reload();
  await expect(item(app, 'Bread').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await expect(undo).toBeDisabled();
});

test('undo treats bulk status changes as one action and keeps unrelated items', async ({ app }) => {
  await seed(app, [
    { text: 'Milk' }, { text: 'Bread' }, { text: 'Apples', completed: true }
  ]);
  const undo = app.locator('#undoButton');
  await sectionAction(app, false, 'Check all');
  await addItems(app, 'Eggs');
  await openTransfer(app, 'Undo changes');
  await expect(app.locator('.task.completed .task-text')).toHaveText(['Apples']);
  await expect(app.locator('.task:not(.completed) .task-text')).toHaveText(['Milk', 'Bread', 'Eggs']);
  await sectionAction(app, true, 'Uncheck all');
  await openTransfer(app, 'Undo changes');
  await expect(app.locator('.task.completed .task-text')).toHaveText(['Apples']);
  await expect(undo).toBeDisabled();
});

test('undo reactivation leaves new items in place and ignores unchanged submissions', async ({ app }) => {
  await seed(app, [{ text: 'Milk', completed: true, category: 'Dairy' }]);
  const undo = app.locator('#undoButton');
  await addItems(app, 'MILK\nEggs\nmilk');
  await addItems(app, 'Milk');
  await openTransfer(app, 'Undo changes');
  await expect(item(app, 'Milk').locator('.task-text')).toHaveAttribute('aria-pressed', 'true');
  await expect(item(app, 'Milk').locator('.category-button')).toHaveText('Dairy');
  await expect(item(app, 'Eggs').locator('.task-text')).toHaveAttribute('aria-pressed', 'false');
  await expect(undo).toBeDisabled();
});

test('undo preserves categories, sorting, duplicate cleanup, deletions and the selected view', async ({ app }) => {
  await seed(app, [
    { text: 'Zucchini' }, { text: 'Apple' }, { text: ' apple ' },
    { text: 'Bought', completed: true }
  ]);
  const undo = app.locator('#undoButton');
  await sectionAction(app, false, 'Check all');
  await sectionAction(app, true, 'Clean');
  await assignCategory(app, 'Zucchini', 'Produce');
  await sectionAction(app, true, 'Sort');
  await itemAction(app, 'Apple', 'Delete item');
  await addItems(app, 'Eggs');
  await app.getByRole('button', { name: 'Categories', exact: true }).click();
  await openTransfer(app, 'Undo changes');
  await expect(app.locator('.task.completed .task-text')).toHaveText(['Bought']);
  await expect(app.locator('.task:not(.completed) .task-text')).toHaveText(['Zucchini', 'Eggs']);
  await expect(item(app, 'Zucchini').locator('.category-button')).toHaveText('Produce');
  await expect(app.getByRole('button', { name: 'Categories', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await app.evaluate(() => JSON.parse(localStorage.getItem('task-done-items')).map(task => task.text)))
    .toEqual(['Bought', 'Zucchini', 'Eggs']);
  await expect(undo).toBeDisabled();
  await app.reload();
  await expect(app.locator('.task-text')).toHaveText(['Zucchini', 'Eggs', 'Bought']);
});

test('undo skips deleted actions and never brings back deleted items', async ({ app }) => {
  await addItems(app, 'Milk\nBread');
  const undo = app.locator('#undoButton');
  for (const name of ['Milk', 'Bread']) {
    await item(app, name).getByRole('button', { name: `Complete: ${name}`, exact: true }).click();
  }
  await itemAction(app, 'Bread', 'Delete item');
  await openTransfer(app, 'Undo changes');
  await expect(app.locator('.task-text')).toHaveText(['Milk']);
  await expect(app.locator('.task.completed')).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await item(app, 'Milk').getByRole('button', { name: 'Complete: Milk', exact: true }).click();
  await sectionAction(app, true, 'Delete all');
  await expect(app.getByText('You have no items yet.')).toBeVisible();
  await expect(undo).toBeDisabled();
});

test('excluded actions do not enable undo', async ({ app }) => {
  await seed(app, [{ text: 'Zucchini' }, { text: 'Apple' }, { text: ' apple ' }]);
  const undo = app.locator('#undoButton');
  await assignCategory(app, 'Zucchini', 'Produce');
  await sectionAction(app, false, 'Sort');
  await sectionAction(app, false, 'Clean');
  await itemAction(app, 'Zucchini', 'Delete item');
  await app.getByRole('button', { name: 'Categories', exact: true }).click();
  await expect(undo).toBeDisabled();
  await sectionAction(app, false, 'Delete all');
  await expect(undo).toBeDisabled();
});