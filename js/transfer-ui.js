const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const appStatus = document.getElementById("appStatus");
const transferMenu = document.getElementById("transferMenu");
const transferMenuButton = document.getElementById("transferMenuButton");
const importDialog = document.getElementById("importDialog");
const importFile = document.getElementById("importFile");
const importFeedback = document.getElementById("importFeedback");
const confirmImport = document.getElementById("confirmImport");
let pendingImport = null;
let importReadToken = 0;

function showTransferStatus(message) {
  appStatus.textContent = message;
  appStatus.hidden = false;
}

async function shareList(completed, trigger = transferMenuButton) {
  cancelPendingPress();
  closeActionMenus();
  const text = getOrderedTasks()
    .filter((task) => task.completed === completed)
    .map((task) => task.text)
    .join("\n");
  try {
    if (!text) {
      showTransferStatus("There are no items to share in this group.");
      return;
    }
    const data = { text };
    if (typeof navigator.share === "function" &&
      (typeof navigator.canShare !== "function" || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        showTransferStatus("List shared.");
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(text);
    showTransferStatus("Item names copied to clipboard.");
  } catch (error) {
    showTransferStatus("The item names could not be shared or copied. Please try again.");
    console.error("Could not share list:", error);
  } finally {
    (trigger.isConnected ? trigger : transferMenuButton).focus({ preventScroll: true });
  }
}

function exportList() {
  closeActionMenus();
  let url;
  let link;
  try {
    const data = createListExport();
    const filename = `shopping-list-${data.exportedAt.slice(0, 10)}.json`;
    url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    showTransferStatus(`Includes all ${data.items.length} items, pending and completed, with their categories.`);
  } catch (error) {
    showTransferStatus("The list could not be exported. Please try again.");
    console.error("Could not export list:", error);
  } finally {
    link?.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    transferMenuButton.focus({ preventScroll: true });
  }
}

function resetImport() {
  importReadToken++;
  pendingImport = null;
  importFile.value = "";
  confirmImport.disabled = true;
  importFeedback.textContent = "Choose a file to preview its contents.";
}

function openImportDialog() {
  cancelPendingPress();
  closeActionMenus();
  if (importDialog.open) return;
  resetImport();
  importDialog.showModal();
  importFile.focus();
}

async function previewImportFile() {
  const token = ++importReadToken;
  pendingImport = null;
  confirmImport.disabled = true;
  const file = importFile.files?.[0];
  if (!file) {
    importFeedback.textContent = "Choose a file to preview its contents.";
    return;
  }
  importFeedback.textContent = "Reading list…";
  try {
    if (file.size > MAX_IMPORT_BYTES) throw new Error("This file is too large. Choose a JSON export of up to 5 MB.");
    const contents = await file.text();
    if (token !== importReadToken || !importDialog.open) return;
    const imported = parseListImport(contents);
    const { additions, skipped } = planListImport(imported);
    const completed = imported.filter((item) => item.completed).length;
    const categoryCount = new Set(imported.map((item) => item.category?.toLocaleLowerCase("es")).filter(Boolean)).size;
    importFeedback.textContent = `${imported.length} items: ${imported.length - completed} pending, ${completed} completed, ${categoryCount} categories. ` +
      `${additions.length} will be added; ${skipped} matching or repeated names will be skipped.` +
      (additions.length ? " Your existing items will not change." : " Nothing new to import.");
    pendingImport = imported;
    confirmImport.disabled = additions.length === 0;
  } catch (error) {
    if (token !== importReadToken || !importDialog.open) return;
    importFeedback.textContent = error instanceof Error ? error.message : "The file could not be read. Please try again.";
  }
}

function confirmListImport(event) {
  event.preventDefault();
  if (!importDialog.open || !pendingImport || confirmImport.disabled) return;
  confirmImport.disabled = true;
  try {
    const { additions, skipped } = planListImport(pendingImport);
    if (additions.length) {
      const candidate = [...tasks, ...additions.map((item) => ({ ...item, id: crypto.randomUUID() }))];
      if (!persistValue(STORAGE_KEY, JSON.stringify(candidate))) {
        importFeedback.textContent = "The list could not be saved on this device. Nothing was imported. Free some storage and try again.";
        confirmImport.disabled = false;
        return;
      }
      tasks = candidate;
      renderTasks();
    }
    importDialog.close();
  } catch (error) {
    importFeedback.textContent = "The list could not be imported. Please try again.";
    confirmImport.disabled = false;
    console.error("Could not import list:", error);
  }
}

function initTransferUI() {
  setupActionMenu(transferMenu);
  document.getElementById("exportList").addEventListener("click", exportList);
  document.getElementById("importList").addEventListener("click", openImportDialog);
  importFile.addEventListener("change", previewImportFile);
  document.getElementById("importForm").addEventListener("submit", confirmListImport);
  document.getElementById("cancelImport").addEventListener("click", () => importDialog.close());
  importDialog.addEventListener("close", () => {
    resetImport();
    transferMenuButton.focus({ preventScroll: true });
  });
}