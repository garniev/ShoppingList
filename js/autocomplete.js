const taskEntry = document.getElementById("taskEntry");
const taskSuggestions = document.getElementById("taskSuggestions");
let suggestionContext = null;
let composingTaskInput = false;
let dismissedTaskQuery = null;

function getTaskInputLine(value, selectionStart, selectionEnd = selectionStart) {
  if (value.slice(selectionStart, selectionEnd).includes("\n")) return null;
  const start = selectionStart === 0 ? 0 : value.lastIndexOf("\n", selectionStart - 1) + 1;
  const nextBreak = value.indexOf("\n", selectionStart);
  const end = nextBreak === -1 ? value.length : nextBreak;
  return { start, end, text: value.slice(start, end) };
}

function normalizeSuggestionSearch(text) {
  return text.trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");
}

function getTaskSuggestions(query) {
  const normalizedQuery = normalizeSuggestionSearch(query);
  if (!normalizedQuery) return [];
  const matches = new Map();
  tasks.forEach((task) => {
    const key = task.text.trim().toLocaleLowerCase("es");
    if (!normalizeSuggestionSearch(task.text).includes(normalizedQuery)) return;
    const existing = matches.get(key);
    if (!existing || (existing.completed && !task.completed)) matches.set(key, task);
  });
  return [...matches.values()];
}

function closeTaskSuggestions() {
  taskSuggestions.hidden = true;
  suggestionContext = null;
}

function updateTaskSuggestions() {
  if (composingTaskInput || document.activeElement?.closest(".task-entry") !== taskEntry) {
    closeTaskSuggestions();
    return;
  }
  const query = JSON.stringify([taskInput.value, taskInput.selectionStart, taskInput.selectionEnd]);
  if (query === dismissedTaskQuery) return;
  dismissedTaskQuery = null;
  const line = getTaskInputLine(taskInput.value, taskInput.selectionStart, taskInput.selectionEnd);
  const matches = line ? getTaskSuggestions(line.text) : [];
  if (!matches.length) {
    closeTaskSuggestions();
    return;
  }
  const signature = JSON.stringify(matches.map((task) => [task.id, task.text]));
  const unchanged = !taskSuggestions.hidden && suggestionContext?.signature === signature;
  suggestionContext = { ...line, value: taskInput.value, signature };
  if (unchanged) return;
  taskSuggestions.replaceChildren();
  matches.forEach((task) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "task-suggestion";
    option.textContent = task.text;
    option.addEventListener("pointerdown", (event) => {
      if (event.button === 0) event.preventDefault();
    });
    option.addEventListener("click", () => selectTaskSuggestion(task.id));
    taskSuggestions.appendChild(option);
  });
  taskSuggestions.hidden = false;
}

function selectTaskSuggestion(id) {
  const context = suggestionContext;
  const task = tasks.find((candidate) => candidate.id === id);
  if (composingTaskInput || !context || context.value !== taskInput.value || !task) {
    closeTaskSuggestions();
    return;
  }
  const key = task.text.trim().toLocaleLowerCase("es");
  const pending = tasks.some((candidate) => !candidate.completed &&
    candidate.text.trim().toLocaleLowerCase("es") === key);
  if (!pending) addTasks([task.text]);
  taskInput.value = context.value.slice(0, context.start) + context.value.slice(context.end);
  taskInput.focus({ preventScroll: true });
  taskInput.setSelectionRange(context.start, context.start);
  closeTaskSuggestions();
}

function initAutocomplete() {
  for (const name of ["input", "click", "select", "selectionchange"]) {
    taskInput.addEventListener(name, updateTaskSuggestions);
  }
  taskInput.addEventListener("focus", () => {
    dismissedTaskQuery = null;
    updateTaskSuggestions();
  });
  taskInput.addEventListener("keyup", (event) => {
    if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") updateTaskSuggestions();
  });
  taskInput.addEventListener("compositionstart", () => {
    composingTaskInput = true;
    closeTaskSuggestions();
  });
  taskInput.addEventListener("compositionend", () => {
    composingTaskInput = false;
    updateTaskSuggestions();
  });
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === taskInput) updateTaskSuggestions();
  });
  taskEntry.addEventListener("focusout", (event) => {
    if (event.relatedTarget?.closest(".task-entry") !== taskEntry) closeTaskSuggestions();
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".task-entry") !== taskEntry) closeTaskSuggestions();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !taskSuggestions.hidden) {
      if (document.activeElement?.closest(".task-entry") === taskEntry) taskInput.focus({ preventScroll: true });
      closeTaskSuggestions();
      dismissedTaskQuery = JSON.stringify([taskInput.value, taskInput.selectionStart, taskInput.selectionEnd]);
    }
  });
}