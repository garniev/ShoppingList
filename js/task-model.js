function groupItems(items, byCategory) {
  const pending = new Map();
  const bought = [];
  for (const item of items) {
    if (item.completed) {
      bought.push(item);
      continue;
    }
    const category = byCategory ? item.category : null;
    if (!pending.has(category)) pending.set(category, []);
    pending.get(category).push(item);
  }
  const categories = [...pending.keys()].sort((first, second) => {
    if (first === null) return 1;
    if (second === null) return -1;
    return first.localeCompare(second, 'es', { sensitivity: 'base' });
  });
  return { ordered: categories.flatMap(category => pending.get(category)).concat(bought), pending };
}

function renameItem(items, id, value) {
  const text = value.trim();
  if (!text) throw new Error('Enter an item name.');
  if (items.some(item => item.id !== id && item.text.trim().toLocaleLowerCase('es') === text.toLocaleLowerCase('es'))) {
    throw new Error('An item with this name already exists.');
  }
  return items.map(item => item.id === id ? { ...item, text } : item);
}

if (typeof module !== 'undefined') module.exports = { groupItems, renameItem };