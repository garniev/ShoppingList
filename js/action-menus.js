function setupActionMenu(menu) {
  const trigger = menu.querySelector('.action-menu-button');
  trigger.addEventListener('click', () => toggleActionMenu(menu));
  menu.addEventListener('keydown', event => navigateMenu(event, menu, trigger));
}

function navigateMenu(event, menu, trigger) {
  const options = menu.querySelector(".action-menu-options");
  const buttons = [...options.querySelectorAll("button")].filter((button) => !button.disabled);
  if (event.key === "Escape") {
    closeActionMenus();
    trigger.focus({ preventScroll: true });
  } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    if (options.hidden) toggleActionMenu(menu);
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
      event.key === "ArrowDown" ? (index + 1) % buttons.length : (index <= 0 ? buttons.length : index) - 1;
    buttons[next].focus();
  } else if (event.key === "Tab") {
    setTimeout(closeActionMenus, 0);
  }
}

function closeActionMenus() {
  document.querySelectorAll(".action-menu").forEach((menu) => {
    menu.querySelector(".action-menu-options").hidden = true;
    menu.querySelector(".action-menu-button").setAttribute("aria-expanded", "false");
  });
}

function toggleActionMenu(menu) {
  const options = menu.querySelector(".action-menu-options");
  const button = menu.querySelector(".action-menu-button");
  const shouldOpen = options.hidden;

  closeActionMenus();
  options.hidden = !shouldOpen;
  button.setAttribute("aria-expanded", String(shouldOpen));
}

function createActionMenu(section, task = null) {
  const menu = document.createElement("div");
  menu.className = task ? "action-menu item-menu" : "action-menu";
  if (!task) menu.dataset.group = String(section);

  const menuButton = document.createElement("button");
  menuButton.className = "action-menu-button";
  menuButton.type = "button";
  menuButton.textContent = "⋮";
  const label = task ? `Item actions: ${task.text}` : "More actions";
  menuButton.setAttribute("aria-label", label);
  menuButton.setAttribute("aria-haspopup", "menu");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.title = label;

  const options = document.createElement("div");
  options.className = "action-menu-options";
  options.role = "menu";
  options.hidden = true;
  if (task) {
    options.id = `item-actions-${task.id}`;
    menuButton.setAttribute('aria-controls', options.id);
  }

  const actions = task ? [["Rename", "rename"], ["Delete item", "delete-item"]] : [
    ["Sort", "sort"],
    ["Clean", "clean"],
    ["Share", "share"],
    [section ? "Uncheck all" : "Check all", section ? "uncheck-all" : "check-all"],
    ["Delete all", "delete-all"]
  ];

  actions.forEach(([label, action]) => {
    const option = document.createElement("button");
    option.type = "button";
    option.role = "menuitem";
    option.textContent = label;
    option.dataset.action = action;
    if (!task) option.dataset.section = String(section);
    options.appendChild(option);
  });

  menu.append(menuButton, options);
  setupActionMenu(menu);
  return menu;
}

function initActionMenus() {
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".action-menu")) closeActionMenus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeActionMenus();
  });
}