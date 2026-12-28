const STORAGE_KEY = "task-done-items";
const VIEW_KEY = "task-view-preference";

const taskForm = document.getElementById("taskForm");
const taskInput = document.getElementById("taskInput");
const taskList = document.getElementById("taskList");
const categoryDialog = document.getElementById("categoryDialog");
const categorySelect = document.getElementById("categorySelect");
const newCategoryInput = document.getElementById("newCategory");
const undoButton = document.getElementById("undoButton");
const renameDialog = document.getElementById('renameDialog');
const itemName = document.getElementById('itemName');
let renameId = null;
const deleteDialog = document.getElementById('deleteDialog');
let pendingDeletion = null;

const saveWarning = document.getElementById('saveWarning');
let lastStoredList = null;
let unsavedChanges = false;
let tasks = loadTasks();
let draggedTaskId = null;
let installPromptEvent = null;
let currentView = loadView();
let categoryTaskId = null;
let categoryReturnFocus = null;
let cancelPendingPress = () => {};
let completionHistory = [];

function changeTaskCompletion(task, completed, changes) {
  if (task.completed === completed) return task;
  if (!changes.has(task.id)) changes.set(task.id, task.completed);
  return { ...task, completed };
}

function recordCompletionChanges(changes) {
  if (changes.size) completionHistory.push(changes);
}

function updateUndoButton() {
  const taskIds = new Set(tasks.map((task) => task.id));
  completionHistory = completionHistory
    .map((changes) => new Map([...changes].filter(([id]) => taskIds.has(id))))
    .filter((changes) => changes.size);
  undoButton.disabled = completionHistory.length === 0;
}

function undoCompletionChanges() {
  const changes = completionHistory.pop();
  if (!changes) return;
  closeActionMenus();
  tasks = tasks.map((task) => changes.has(task.id)
    ? { ...task, completed: changes.get(task.id) } : task);
  saveTasks();
  renderTasks();
  transferMenuButton.focus({ preventScroll: true });
}

undoButton.addEventListener("click", undoCompletionChanges);

function loadView() {
  try {
    return localStorage.getItem(VIEW_KEY) === "categories" ? "categories" : "list";
  } catch {
    return "list";
  }
}

function persistValue(key, value) {
  try {
    if (key === STORAGE_KEY && localStorage.getItem(key) !== lastStoredList) {
      saveWarning.textContent = 'Another tab changed this list. Export your edits before reloading.';
      saveWarning.hidden = false;
      return false;
    }
    localStorage.setItem(key, value);
    if (key === STORAGE_KEY) {
      lastStoredList = value;
      unsavedChanges = false;
      saveWarning.hidden = true;
    }
    appStatus.hidden = true;
    return true;
  } catch (error) {
    const status = key === STORAGE_KEY ? saveWarning : appStatus;
    status.textContent = "Changes could not be saved on this device. Keep this page open to avoid losing them.";
    status.hidden = false;
    console.error("Could not save changes:", error);
    return false;
  }
}

initTransferUI();

function getCategories() {
  return [...new Set(tasks.map((task) => task.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
}

function openCategoryDialog(taskId, trigger) {
  cancelPendingPress();
  if (categoryDialog.open) return;
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return;
  closeActionMenus();
  categoryTaskId = taskId;
  categoryReturnFocus = trigger;
  document.getElementById("categoryTaskName").textContent = task.text;
  categorySelect.replaceChildren(new Option("Uncategorized", ""));
  getCategories().forEach((category) => categorySelect.add(new Option(category, category)));
  categorySelect.value = task.category || "";
  newCategoryInput.value = "";
  newCategoryInput.setCustomValidity("");
  categoryDialog.showModal();
  categorySelect.focus();
}

document.getElementById("categoryForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const typedName = normalizeCategory(newCategoryInput.value);
  if (newCategoryInput.value && !typedName) {
    newCategoryInput.setCustomValidity("Enter a category name or leave this field empty.");
    newCategoryInput.reportValidity();
    return;
  }
  const name = typedName || categorySelect.value || null;
  const category = getCategories().find((existing) =>
    existing.toLocaleLowerCase("es") === name?.toLocaleLowerCase("es")
  ) || name;
  tasks = tasks.map((task) => task.id === categoryTaskId ? { ...task, category } : task);
  saveTasks();
  renderTasks();
  categoryDialog.close();
});

newCategoryInput.addEventListener("input", () => newCategoryInput.setCustomValidity(""));
document.getElementById("cancelCategory").addEventListener("click", () => categoryDialog.close());
categoryDialog.addEventListener("close", () => {
  const card = [...taskList.querySelectorAll(".task")]
    .find((element) => element.dataset.taskId === categoryTaskId);
  const target = categoryReturnFocus?.isConnected
    ? categoryReturnFocus : card?.querySelector(".category-button") || taskInput;
  target.focus();
  categoryTaskId = null;
  categoryReturnFocus = null;
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    currentView = button.dataset.view;
    persistValue(VIEW_KEY, currentView);
    renderTasks();
  });
});

function loadTasks() {
  try {
    const savedTasks = localStorage.getItem(STORAGE_KEY);
    lastStoredList = savedTasks;

    const parsed = savedTasks ? JSON.parse(savedTasks) : [];
    if (!Array.isArray(parsed)) return [];
    const categoryNames = new Map();
    return parsed.filter((task) => task && typeof task.id === "string" &&
      typeof task.text === "string" && typeof task.completed === "boolean")
      .map((task) => {
        let category = normalizeCategory(task.category);
        if (category) {
          const key = category.toLocaleLowerCase("es");
          category = categoryNames.get(key) || category;
          categoryNames.set(key, category);
        }
        return { ...task, category };
      });
  } catch (error) {
    console.error("Could not load items:", error);
    return [];
  }
}

function saveTasks() {
  unsavedChanges = !persistValue(STORAGE_KEY, JSON.stringify(tasks));
}

window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== STORAGE_KEY && event.key !== null)) return;
  if (unsavedChanges) {
    saveWarning.textContent = 'Another tab changed this list. Export your edits before reloading.';
    saveWarning.hidden = false;
    return;
  }
  tasks = loadTasks();
  completionHistory = [];
  saveWarning.hidden = true;
  renderTasks();
});

function addTasks(texts) {
  const changes = new Map();
  texts.forEach((text) => {
    const normalizedText = text.trim().toLocaleLowerCase("es");
    const existingIndex = tasks.findIndex(
      (task) =>
        task.text.trim().toLocaleLowerCase("es") === normalizedText
    );

    if (existingIndex !== -1) {
      tasks[existingIndex] = changeTaskCompletion(tasks[existingIndex], false, changes);
      return;
    }

    tasks.push({
      id: crypto.randomUUID(),
      text,
      completed: false,
      category: null
    });
  });

  recordCompletionChanges(changes);
  saveTasks();
  renderTasks();
}

function getTaskTextsFromInput(value) {
  return value
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter(Boolean);
}


function toggleTask(id) {
  const restoreFocus = document.activeElement?.closest(".task")?.dataset.taskId === id;
  const changes = new Map();
  tasks = tasks.map((task) =>
    task.id === id ? changeTaskCompletion(task, !task.completed, changes) : task
  );

  recordCompletionChanges(changes);
  saveTasks();
  renderTasks();
  if (restoreFocus) {
    [...taskList.querySelectorAll(".task")]
      .find((element) => element.dataset.taskId === id)?.querySelector(".task-text").focus({ preventScroll: true });
  }
}

function deleteTask(id) {
  const order = getOrderedTasks();
  const index = order.findIndex(task => task.id === id);
  const neighbor = order[index + 1] || order[index - 1];
  tasks = tasks.filter((task) => task.id !== id);

  saveTasks();
  renderTasks();
  focusItem(neighbor?.id, '.task-text');
}

function focusItem(id, selector) {
  const card = [...taskList.querySelectorAll('.task')].find(element => element.dataset.taskId === id);
  (card?.querySelector(selector) || taskInput).focus({ preventScroll: true });
}

function requestDeletion(id, section, trigger) {
  if (deleteDialog.open) return;
  cancelPendingPress();
  closeActionMenus();
  const selected = tasks.filter(task => id ? task.id === id : task.completed === section);
  if (!selected.length) return;
  pendingDeletion = { ids: new Set(selected.map(task => task.id)), id, section, trigger };
  document.getElementById('deleteTitle').textContent = id ? 'Delete item' : 'Delete all items';
  document.getElementById('deleteDescription').textContent = id
    ? `Delete "${selected[0].text}"? This cannot be undone.`
    : `Delete ${selected.length} ${section ? 'bought' : 'pending'} ${selected.length === 1 ? 'item' : 'items'}? This cannot be undone.`;
  deleteDialog.showModal();
  document.getElementById('cancelDelete').focus();
}

document.getElementById('deleteForm').addEventListener('submit', event => {
  event.preventDefault();
  if (!pendingDeletion) return;
  const deletion = pendingDeletion;
  pendingDeletion = null;
  deleteDialog.close();
  finishDeletion(deletion);
});
document.getElementById('cancelDelete').addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('close', () => {
  const deletion = pendingDeletion;
  pendingDeletion = null;
  if (!deletion) return;
  if (deletion.trigger.isConnected) deletion.trigger.focus({ preventScroll: true });
  else focusItem(deletion.id, '.task-text');
});

function finishDeletion(deletion) {
  if (deletion.id) {
    deleteTask(deletion.id);
  } else {
    tasks = tasks.filter(task => !deletion.ids.has(task.id));
    saveTasks();
    renderTasks();
    const menus = [...taskList.querySelectorAll('.action-menu')].filter(menu => menu.dataset.group !== undefined);
    const target = menus.find(menu => menu.dataset.group === String(deletion.section)) || menus[0];
    (target?.querySelector('.action-menu-button') || taskInput).focus({ preventScroll: true });
  }
}

document.getElementById('renameForm').addEventListener('submit', event => {
  event.preventDefault();
  try {
    tasks = renameItem(tasks, renameId, itemName.value);
  } catch (error) {
    itemName.setCustomValidity(error.message);
    itemName.reportValidity();
    return;
  }
  saveTasks();
  renderTasks();
  renameDialog.close();
});
itemName.addEventListener('input', () => itemName.setCustomValidity(''));
document.getElementById('cancelRename').addEventListener('click', () => renameDialog.close());
renameDialog.addEventListener('close', () => {
  focusItem(renameId, '.item-menu .action-menu-button');
  renameId = null;
});

function sortTasksAlphabetically(section) {
  const compareTasks = (firstTask, secondTask) =>
    firstTask.text.localeCompare(secondTask.text, "es", {
      sensitivity: "base"
    });

  tasks = tasks.map((task) => task);
  const sectionTasks = tasks
    .filter((task) => task.completed === section)
    .sort(compareTasks);
  let sectionIndex = 0;

  tasks = tasks.map((task) =>
    task.completed === section ? sectionTasks[sectionIndex++] : task
  );

  saveTasks();
  renderTasks();
}

function removeDuplicateTasks(section) {
  const seenTaskTexts = new Set();
  const uniqueTasks = [];

  for (const task of tasks) {
    if (task.completed !== section) {
      uniqueTasks.push(task);
      continue;
    }

    const normalizedText = task.text.trim().toLocaleLowerCase("es");

    if (seenTaskTexts.has(normalizedText)) {
      continue;
    }

    seenTaskTexts.add(normalizedText);
    uniqueTasks.push(task);
  }

  tasks = uniqueTasks;

  saveTasks();
  renderTasks();
}

function deleteAllTasks(section) {
  tasks = tasks.filter((task) => task.completed !== section);
  saveTasks();
  renderTasks();
}

function setAllTasksCompleted(completed) {
  const changes = new Map();
  tasks = tasks.map((task) => changeTaskCompletion(task, completed, changes));
  recordCompletionChanges(changes);
  saveTasks();
  renderTasks();
}


function getOrderedTasks() {
  return groupItems(tasks, currentView === 'categories').ordered;
}

function canMoveTask(draggedId, targetId) {
  const dragged = tasks.find((task) => task.id === draggedId);
  const target = tasks.find((task) => task.id === targetId);
  return Boolean(dragged && target && draggedId !== targetId &&
    (currentView !== "categories" ||
      (dragged.completed === target.completed &&
        (dragged.completed || dragged.category === target.category))));
}

function moveTask(draggedId, targetId, insertBefore) {
  if (!canMoveTask(draggedId, targetId)) return;
  const orderedTasks = [...tasks];
  const draggedIndex = orderedTasks.findIndex((task) => task.id === draggedId);
  const targetIndex = orderedTasks.findIndex((task) => task.id === targetId);

  if (draggedIndex === -1 || targetIndex === -1) {
    return;
  }

  const targetTask = orderedTasks[targetIndex];
  const [draggedTask] = orderedTasks.splice(draggedIndex, 1);
  const adjustedTargetIndex = orderedTasks.findIndex((task) => task.id === targetId);
  const insertionIndex = insertBefore
    ? adjustedTargetIndex
    : adjustedTargetIndex + 1;
  const changes = new Map();
  orderedTasks.splice(insertionIndex, 0, changeTaskCompletion(draggedTask, targetTask.completed, changes));
  tasks = orderedTasks;

  recordCompletionChanges(changes);
  saveTasks();
  renderTasks();
}

function clearDropIndicators() {
  document.querySelectorAll(".task.drop-before, .task.drop-after").forEach((taskElement) => {
    taskElement.classList.remove("drop-before", "drop-after");
  });
}

// Keep native scrolling; cancel the hold as soon as the pointer moves.
function setupLongPress(element, taskId) {
  let timer = null;
  let origin = null;
  let suppressClick = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    origin = null;
  };
  element.addEventListener("pointerdown", (event) => {
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || event.target.closest("button:not([data-hold-target])")) return;
    cancelPendingPress();
    origin = { x: event.clientX, y: event.clientY, id: event.pointerId };
    cancelPendingPress = cancel;
    timer = setTimeout(() => {
      suppressClick = true;
      openCategoryDialog(taskId, element.querySelector(".category-button"));
    }, 500);
  });
  element.addEventListener("pointermove", (event) => {
    if (origin && (origin.id !== event.pointerId ||
      Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10)) cancel();
  });
  ["pointerup", "pointercancel", "pointerleave", "dragstart"].forEach((name) =>
    element.addEventListener(name, cancel));
  element.addEventListener("click", (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  element.addEventListener("contextmenu", (event) => {
    if (event.target.closest("button:not([data-hold-target])")) return;
    event.preventDefault();
    suppressClick = true;
    openCategoryDialog(taskId, element.querySelector(".category-button"));
  });
}

function renderTasks() {
  cancelPendingPress();
  updateUndoButton();
  updateTaskSuggestions();
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === currentView));
  });
  taskList.innerHTML = "";

  if (tasks.length === 0) {
    taskList.innerHTML = `
      <div class="empty-state">
        You have no items yet.
      </div>
    `;
    return;
  }

  const { ordered: orderedTasks, pending } = groupItems(tasks, currentView === 'categories');
  let completedHeaderAdded = false;
  let activeHeaderAdded = false;
  let previousCategory;
  const activeTaskCount = tasks.filter((task) => !task.completed).length;
  const completedTaskCount = tasks.filter((task) => task.completed).length;

  orderedTasks.forEach((task) => {
    if (!task.completed && !activeHeaderAdded) {
      const activeHeader = document.createElement("div");
      activeHeader.className = "task-group-header";
      const activeTitle = document.createElement("span");
      activeTitle.textContent = `To Buy (${activeTaskCount})`;
      activeHeader.append(activeTitle, createActionMenu(false));
      taskList.appendChild(activeHeader);
      activeHeaderAdded = true;
    }

    if (task.completed && !completedHeaderAdded) {
      const completedHeader = document.createElement("div");
      completedHeader.className = "task-group-header";
      const completedTitle = document.createElement("span");
      completedTitle.textContent = `Bought (${completedTaskCount})`;
      completedHeader.append(completedTitle, createActionMenu(true));
      taskList.appendChild(completedHeader);
      completedHeaderAdded = true;
    }

    if (!task.completed && currentView === "categories" && previousCategory !== task.category) {
      const categoryHeader = document.createElement("h2");
      categoryHeader.className = "category-group-header";
      const count = pending.get(task.category).length;
      categoryHeader.textContent = `${task.category || "Uncategorized"} (${count})`;
      taskList.appendChild(categoryHeader);
      previousCategory = task.category;
    }

    const taskElement = document.createElement("div");
    taskElement.draggable = true;
    taskElement.dataset.taskId = task.id;

    taskElement.className = `task ${task.completed ? "completed" : ""}`;
    setupLongPress(taskElement, task.id);

    taskElement.addEventListener("click", (event) => {
      if (event.target.closest("button")) {
        return;
      }

      toggleTask(task.id);
    });

    taskElement.addEventListener("dragstart", (event) => {
      draggedTaskId = task.id;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", task.id);
      taskElement.classList.add("dragging");
    });

    taskElement.addEventListener("dragover", (event) => {
      if (!canMoveTask(draggedTaskId, task.id)) {
        clearDropIndicators();
        return;
      }

      event.preventDefault();
      clearDropIndicators();

      const insertBefore =
        event.clientY <
        taskElement.getBoundingClientRect().top +
          taskElement.getBoundingClientRect().height / 2;

      taskElement.classList.add(insertBefore ? "drop-before" : "drop-after");
    });

    taskElement.addEventListener("drop", (event) => {
      event.preventDefault();

      if (!canMoveTask(draggedTaskId, task.id)) {
        return;
      }

      const bounds = taskElement.getBoundingClientRect();
      const insertBefore = event.clientY < bounds.top + bounds.height / 2;

      moveTask(draggedTaskId, task.id, insertBefore);
      draggedTaskId = null;
    });

    taskElement.addEventListener("dragend", () => {
      draggedTaskId = null;
      clearDropIndicators();
      taskElement.classList.remove("dragging");
    });

    const content = document.createElement("div");
    content.className = "task-content";
    const text = document.createElement("button");
    text.type = "button";
    text.className = "task-text";
    text.textContent = task.text;
    text.setAttribute("aria-pressed", String(task.completed));
    text.setAttribute("aria-label", `${task.completed ? "Uncheck" : "Complete"}: ${task.text}`);
    text.addEventListener("click", () => toggleTask(task.id));
    // Text is also the primary hold target, unlike the action buttons.
    text.dataset.holdTarget = "true";

    const categoryButton = document.createElement("button");
    categoryButton.className = "category-button";
    categoryButton.type = "button";
    categoryButton.textContent = task.category || "Uncategorized";
    categoryButton.setAttribute("aria-label", `Assign category for ${task.text}. Current: ${task.category || "Uncategorized"}`);
    categoryButton.addEventListener("click", () => openCategoryDialog(task.id, categoryButton));
    content.append(text, categoryButton);

    taskElement.appendChild(content);
    taskElement.appendChild(createActionMenu(null, task));

    taskList.appendChild(taskElement);
  });
}

initAutocomplete();
initActionMenus();

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const taskTexts = getTaskTextsFromInput(taskInput.value);

  if (taskTexts.length === 0) {
    return;
  }

  addTasks(taskTexts);

  taskInput.value = "";
  taskInput.focus();
  closeTaskSuggestions();
});

taskList.addEventListener("click", (event) => {
  const option = event.target.closest("[data-action]");

  if (!option) {
    return;
  }

  const card = option.closest('.task');
  if (card) {
    closeActionMenus();
    if (option.dataset.action === 'delete-item') {
      requestDeletion(card.dataset.taskId, null, card.querySelector('.action-menu-button'));
    } else if (option.dataset.action === 'rename') {
      cancelPendingPress();
      const task = tasks.find(item => item.id === card.dataset.taskId);
      if (!task) return;
      renameId = task.id;
      itemName.value = task.text;
      itemName.setCustomValidity('');
      renameDialog.showModal();
      itemName.focus();
      itemName.select();
    }
    return;
  }

  const section = option.dataset.section === "true";

  switch (option.dataset.action) {
    case "share":
      shareList(section, option.closest(".action-menu").querySelector(".action-menu-button"));
      return;
    case "sort":
      sortTasksAlphabetically(section);
      break;
    case "clean":
      removeDuplicateTasks(section);
      break;
    case "delete-all":
      requestDeletion(null, section, option.closest('.action-menu').querySelector('.action-menu-button'));
      return;
    case "check-all":
      setAllTasksCompleted(true);
      break;
    case "uncheck-all":
      setAllTasksCompleted(false);
      break;
    default:
      return;
  }

  closeActionMenus();
  const menus = [...taskList.querySelectorAll('.action-menu')];
  const target = menus.find(menu => menu.dataset.group === String(section)) || menus[0];
  (target?.querySelector('.action-menu-button') || taskInput).focus({ preventScroll: true });
});

renderTasks();