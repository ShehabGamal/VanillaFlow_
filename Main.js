let displayPanel = document.querySelector(".tasks");
let frmHandle = document.querySelector(".form");
let textInp = document.querySelector(".input");
let categoryInp = document.querySelector(".category-input");
let categoryList = document.querySelector("#category-list");
let dateInp = document.querySelector(".date-input");

// ---- Theme ----

let themeToggleBtn = document.createElement("button");
themeToggleBtn.type = "button";
themeToggleBtn.classList.add("theme-toggle");
document.body.appendChild(themeToggleBtn);

function applyTheme(isDark) {
    document.body.classList.toggle("dark", isDark);
    themeToggleBtn.innerHTML = isDark ? "&#9728;" : "&#127769;"; // sun : moon
    themeToggleBtn.title = isDark ? "Switch to light mode" : "Switch to dark mode";
    themeToggleBtn.setAttribute("aria-label", themeToggleBtn.title);
}

// Respect a saved choice first; otherwise fall back to the OS-level preference
// so the app doesn't fight a system dark-mode user on first visit.
let savedTheme = localStorage.getItem("theme");
let prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
applyTheme(savedTheme ? savedTheme === "dark" : prefersDark);

themeToggleBtn.addEventListener("click", () => {
    let isDark = !document.body.classList.contains("dark");
    applyTheme(isDark);
    localStorage.setItem("theme", isDark ? "dark" : "light");
});

// ---- Undo delete ----

let undoToast = document.createElement("div");
undoToast.classList.add("undo-toast");
let undoMessage = document.createElement("span");
undoMessage.classList.add("undo-message");
let undoBtn = document.createElement("button");
undoBtn.type = "button";
undoBtn.classList.add("undo-btn");
undoBtn.innerHTML = "Undo";
let undoBar = document.createElement("div");
undoBar.classList.add("undo-bar");
undoToast.appendChild(undoMessage);
undoToast.appendChild(undoBtn);
undoToast.appendChild(undoBar);
document.body.appendChild(undoToast);

const UNDO_WINDOW_MS = 5000;
let undoTimer = null;
let pendingDelete = null; // { item, index } while a toast is showing

function deleteWithUndo(item, index) {
    // Only one undo window at a time - a second delete while a toast is
    // showing finalizes the previous one (it's already gone from storage,
    // there's nothing left to reinstate) and starts a fresh window.
    clearTimeout(undoTimer);
    pendingDelete = { item, index };

    let items = getItems().filter((e) => e.id !== item.id);
    saveItems(items);
    updateElements();

    undoMessage.innerHTML = `"${escapeHtml(item.text)}" deleted`;
    undoToast.classList.add("visible");

    // Restart the shrinking countdown bar: removing and re-adding the class
    // forces the browser to replay the CSS animation from 0 instead of
    // continuing a still-running one from a previous delete.
    undoBar.classList.remove("running");
    void undoBar.offsetWidth; // force reflow so the removal actually registers
    undoBar.classList.add("running");

    undoTimer = setTimeout(hideUndoToast, UNDO_WINDOW_MS);
}

function hideUndoToast() {
    undoToast.classList.remove("visible");
    undoBar.classList.remove("running");
    pendingDelete = null;
}

undoBtn.addEventListener("click", () => {
    if (!pendingDelete) return;
    clearTimeout(undoTimer);

    let items = getItems();
    let restoreIndex = Math.min(pendingDelete.index, items.length);
    items.splice(restoreIndex, 0, pendingDelete.item);
    saveItems(items);
    updateElements();

    hideUndoToast();
});

let filterBar = document.createElement("div");
filterBar.classList.add("filter-bar");
displayPanel.parentNode.insertBefore(filterBar, displayPanel);

let progressContainer = document.createElement("div");
progressContainer.classList.add("progress-container");
let progressLabel = document.createElement("div");
progressLabel.classList.add("progress-label");
let progressTrack = document.createElement("div");
progressTrack.classList.add("progress-track");
let progressFill = document.createElement("div");
progressFill.classList.add("progress-fill");
progressTrack.appendChild(progressFill);
progressContainer.appendChild(progressLabel);
progressContainer.appendChild(progressTrack);
displayPanel.parentNode.insertBefore(progressContainer, filterBar);

let searchContainer = document.createElement("div");
searchContainer.classList.add("search-container");
let searchInp = document.createElement("input");
searchInp.type = "text";
searchInp.classList.add("search-input");
searchInp.placeholder = "Search tasks...";
let searchClearBtn = document.createElement("button");
searchClearBtn.type = "button";
searchClearBtn.classList.add("search-clear");
searchClearBtn.innerHTML = "&times;";
searchClearBtn.title = "Clear search";
searchContainer.appendChild(searchInp);
searchContainer.appendChild(searchClearBtn);
displayPanel.parentNode.insertBefore(searchContainer, filterBar);

let searchQuery = "";
let searchDebounceTimer = null;

searchInp.addEventListener("input", () => {
    searchClearBtn.classList.toggle("visible", searchInp.value.length > 0);

    // Debounce: wait for a short pause in typing before re-rendering.
    // Cheap here since it's just localStorage + DOM, but this is the same
    // habit you'd want for a search that hits an API or a large dataset.
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        searchQuery = searchInp.value.trim().toLowerCase();
        updateElements();
    }, 120);
});

searchClearBtn.addEventListener("click", () => {
    searchInp.value = "";
    searchQuery = "";
    searchClearBtn.classList.remove("visible");
    updateElements();
    searchInp.focus();
});

let activeFilter = "All"; // "All" or a specific category name

function getItems() {
    return JSON.parse(window.localStorage.getItem("items")) || [];
}

function saveItems(items) {
    window.localStorage.setItem("items", JSON.stringify(items));
}

// Deterministic color per category name, no manual color picking needed.
function hashColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    let hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 65%, 50%)`;
}

// Updates the "X of Y done" label and the animated fill bar.
// Fill color shifts red -> green as percent climbs (hue 0 to 120), so the
// bar communicates progress even before you read the number.
function renderProgress(items) {
    let total = items.length;
    let done = items.filter((i) => i.completed).length;
    let percent = total === 0 ? 0 : Math.round((done / total) * 100);

    progressLabel.innerHTML = total === 0 ? "No tasks yet" : `${done} of ${total} done`;
    progressFill.style.width = percent + "%";
    progressFill.style.backgroundColor = `hsl(${percent * 1.2}, 65%, 50%)`;

    progressContainer.classList.toggle("complete", total > 0 && percent === 100);
}

// Escapes user text before it goes into innerHTML, so task text containing
// < > & can never break the markup (or, in a less friendly app, inject into it).
function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Wraps the matched substring in <mark>, case-insensitive. Escapes first so
// highlighting can never reopen the HTML-injection door escapeHtml just closed.
function highlightMatch(text, query) {
    let safe = escapeHtml(text);
    if (!query) return safe;

    let escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // escape regex metachars
    let regex = new RegExp(`(${escapedQuery})`, "ig");
    return safe.replace(regex, "<mark>$1</mark>");
}

// Single source of truth for whether a task should read as "highlighted":
// it must satisfy the active category pill AND the search text together,
// so the two filtering systems narrow the same spotlight instead of fighting.
function isTaskHighlighted(item, category) {
    let matchesCategory = activeFilter === "All" || category === activeFilter;
    let matchesSearch = searchQuery === "" || item.text.toLowerCase().includes(searchQuery);
    return matchesCategory && matchesSearch;
}

function getCategories(items) {
    return [...new Set(items.map((i) => i.category || "Uncategorized"))];
}

// Returns "overdue" | "today" | "upcoming" | "none".
// Completed tasks are never flagged overdue - the deadline no longer matters.
function getDueStatus(dueDate, completed) {
    if (!dueDate || completed) return "none";

    let today = new Date();
    today.setHours(0, 0, 0, 0);

    let due = new Date(dueDate + "T00:00:00"); // avoid UTC/local timezone drift

    if (due < today) return "overdue";
    if (due.getTime() === today.getTime()) return "today";
    return "upcoming";
}

function formatDueDate(dueDate) {
    let due = new Date(dueDate + "T00:00:00");
    return due.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Pills above the list: "All" plus one per category in use, auto-colored.
function renderFilterBar(items) {
    filterBar.innerHTML = "";
    let categories = getCategories(items);

    if (categories.length === 0) return; // nothing to filter yet

    let allPill = document.createElement("button");
    allPill.type = "button";
    allPill.classList.add("filter-pill", "filter-pill-all");
    if (activeFilter === "All") allPill.classList.add("active");
    allPill.innerHTML = "All";
    allPill.addEventListener("click", () => {
        activeFilter = "All";
        updateElements();
    });
    filterBar.appendChild(allPill);

    categories.forEach((cat) => {
        let pill = document.createElement("button");
        pill.type = "button";
        pill.classList.add("filter-pill");
        pill.style.setProperty("--pill-color", hashColor(cat));
        if (cat === activeFilter) pill.classList.add("active");
        pill.innerHTML = escapeHtml(cat);
        pill.addEventListener("click", () => {
            activeFilter = cat === activeFilter ? "All" : cat;
            updateElements();
        });
        filterBar.appendChild(pill);
    });
}

// Keeps the category datalist (autocomplete) in sync with categories in use.
function updateCategoryDatalist(items) {
    categoryList.innerHTML = "";
    getCategories(items).forEach((cat) => {
        if (cat === "Uncategorized") return;
        let option = document.createElement("option");
        option.value = cat;
        categoryList.appendChild(option);
    });
}

frmHandle.onsubmit = function (e) {
    e.preventDefault();
    if (textInp.value.trim() === "") return;

    let listArr = getItems();
    let todoObj = {
        id: Date.now(),
        text: textInp.value.trim(),
        completed: false,
        category: categoryInp.value.trim(), // empty string = Uncategorized
        dueDate: dateInp.value, // empty string = no due date
    };
    listArr.push(todoObj);
    saveItems(listArr);

    textInp.value = "";
    categoryInp.value = "";
    dateInp.value = "";
    updateElements();
};

// ---- Editing helper ----

function saveTaskText(id, newText) {
    let trimmed = newText.trim();
    if (trimmed === "") return; // ignore empty edits, keep original text

    let items = getItems();
    let target = items.find((e) => e.id === id);
    if (target) target.text = trimmed;
    saveItems(items);
    updateElements();
}

// Swaps the <h2> for a text <input> pre-filled with the current text.
// Enter or blur saves, Escape cancels (no change written).
function enterEditMode(item, innerDiv, heading) {
    let editInput = document.createElement("input");
    editInput.type = "text";
    editInput.classList.add("edit-input");
    editInput.value = item.text;

    let cancelled = false;

    editInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            editInput.blur(); // triggers save via blur handler below
        } else if (e.key === "Escape") {
            cancelled = true;
            editInput.blur(); // triggers revert via blur handler below
        }
    });

    editInput.addEventListener("blur", () => {
        if (cancelled) {
            updateElements(); // revert to the original text, discard changes
        } else {
            saveTaskText(item.id, editInput.value);
        }
    });

    innerDiv.replaceChild(editInput, heading);
    let card = innerDiv.closest(".task");
    if (card) card.draggable = false;
    editInput.focus();
    editInput.select();
}

// ---- Reordering helpers ----

function moveItem(id, direction) {
    // direction: -1 = up, 1 = down
    let items = getItems();
    let index = items.findIndex((e) => e.id === id);
    let newIndex = index + direction;
    if (index === -1 || newIndex < 0 || newIndex >= items.length) return;

    [items[index], items[newIndex]] = [items[newIndex], items[index]];
    saveItems(items);
    updateElements();
}

// Figures out which task element the dragged card should land before,
// based on the vertical midpoint of each sibling. Classic drag-reorder pattern.
function getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll(".task:not(.dragging)")];

    return draggableElements.reduce(
        (closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset: offset, element: child };
            } else {
                return closest;
            }
        },
        { offset: Number.NEGATIVE_INFINITY, element: null }
    ).element;
}

// After a drop, read the DOM order back and persist it to localStorage.
function persistOrderFromDOM() {
    let items = getItems();
    let orderedIds = [...displayPanel.querySelectorAll(".task")].map((el) =>
        Number(el.dataset.id)
    );
    let reordered = orderedIds
        .map((id) => items.find((item) => item.id === id))
        .filter(Boolean);
    saveItems(reordered);
}

displayPanel.addEventListener("dragover", (e) => {
    e.preventDefault();
    const dragging = displayPanel.querySelector(".dragging");
    if (!dragging) return;

    const afterElement = getDragAfterElement(displayPanel, e.clientY);
    if (afterElement == null) {
        displayPanel.appendChild(dragging);
    } else {
        displayPanel.insertBefore(dragging, afterElement);
    }
});

function updateElements() {
    let listArr = getItems();
    updateCategoryDatalist(listArr);
    renderProgress(listArr);
    renderFilterBar(listArr);
    displayPanel.innerHTML = ""; // clear before re-render to avoid duplicates

    if (listArr.length === 0) {
        let emptyState = document.createElement("div");
        emptyState.classList.add("empty-state");
        emptyState.innerHTML = `
            <span class="empty-icon" aria-hidden="true">&#10024;</span>
            <p class="empty-title">Your list is clear</p>
            <p class="empty-hint">Add a task above to start tracking your flow.</p>
        `;
        displayPanel.appendChild(emptyState);
        return;
    }

    listArr.forEach((item, index) => {
        let category = item.category || "Uncategorized";

        let division = document.createElement("div");
        division.classList.add("task");
        if (item.completed) division.classList.add("completed");
        division.dataset.id = item.id;
        division.draggable = true;
        division.style.setProperty("--task-accent", hashColor(category));

        let dueStatus = getDueStatus(item.dueDate, item.completed);
        if (dueStatus === "overdue") division.classList.add("overdue");

        // Spotlight effect: dim non-matching tasks in place instead of hiding them.
        // "Matching" now factors in both the category pill and the search text.
        let filtersActive = activeFilter !== "All" || searchQuery !== "";
        if (filtersActive) {
            division.classList.add(
                isTaskHighlighted(item, category) ? "spotlight-active" : "spotlight-dim"
            );
        }

        // Drag handle + up/down buttons (drag for desktop, buttons for touch/keyboard)
        let reorderControls = document.createElement("div");
        reorderControls.classList.add("reorder-controls");
        reorderControls.title = "Drag to reorder";

        let upBtn = document.createElement("button");
        upBtn.innerHTML = "&#9650;"; // ▲
        upBtn.type = "button";
        upBtn.classList.add("move-btn", "move-up");
        upBtn.title = "Move up";
        upBtn.disabled = index === 0;
        upBtn.addEventListener("click", () => moveItem(item.id, -1));

        let downBtn = document.createElement("button");
        downBtn.innerHTML = "&#9660;"; // ▼
        downBtn.type = "button";
        downBtn.classList.add("move-btn", "move-down");
        downBtn.title = "Move down";
        downBtn.disabled = index === listArr.length - 1;
        downBtn.addEventListener("click", () => moveItem(item.id, 1));

        reorderControls.appendChild(upBtn);
        reorderControls.appendChild(downBtn);

        let innerDiv = document.createElement("div");
        innerDiv.classList.add("task-content");

        let metaRow = document.createElement("div");
        metaRow.classList.add("task-meta");

        let badge = document.createElement("span");
        badge.classList.add("category-badge");
        badge.style.setProperty("--badge-color", hashColor(category));
        badge.innerHTML = escapeHtml(category);
        metaRow.appendChild(badge);

        if (item.dueDate) {
            let dueBadge = document.createElement("span");
            dueBadge.classList.add("due-badge", `due-${dueStatus}`);
            let label = dueStatus === "overdue" ? "Overdue: " : dueStatus === "today" ? "Due today" : "Due ";
            dueBadge.innerHTML = dueStatus === "today" ? label : label + formatDueDate(item.dueDate);
            metaRow.appendChild(dueBadge);
        }

        innerDiv.appendChild(metaRow);

        let heading = document.createElement("h2");
        heading.innerHTML = highlightMatch(item.text, searchQuery);
        heading.title = "Double-click to edit";
        heading.addEventListener("dblclick", () => {
            enterEditMode(item, innerDiv, heading);
        });
        innerDiv.appendChild(heading);

        let editBtn = document.createElement("button");
        editBtn.innerHTML = "&#9998;"; // pencil
        editBtn.type = "button";
        editBtn.classList.add("action-btn", "edit-btn");
        editBtn.title = "Edit task";
        editBtn.setAttribute("aria-label", "Edit task");
        editBtn.addEventListener("click", () => {
            enterEditMode(item, innerDiv, heading);
        });

        let completeBtn = document.createElement("button");
        completeBtn.innerHTML = item.completed ? "&#8635;" : "&#10003;";
        completeBtn.type = "button";
        completeBtn.classList.add("action-btn", "complete-btn");
        completeBtn.title = item.completed ? "Mark as not done" : "Mark as complete";
        completeBtn.setAttribute("aria-label", completeBtn.title);
        completeBtn.addEventListener("click", () => {
            let items = getItems();
            let target = items.find((e) => e.id === item.id);
            if (target) target.completed = !target.completed;
            saveItems(items);
            updateElements();
        });

        let delBtn = document.createElement("button");
        delBtn.innerHTML = "&times;";
        delBtn.type = "button";
        delBtn.classList.add("action-btn", "delete");
        delBtn.title = "Delete task";
        delBtn.setAttribute("aria-label", "Delete task");
        delBtn.addEventListener("click", () => {
            deleteWithUndo(item, index);
        });

        let actionControls = document.createElement("div");
        actionControls.classList.add("task-actions");
        actionControls.appendChild(editBtn);
        actionControls.appendChild(completeBtn);
        actionControls.appendChild(delBtn);

        division.addEventListener("dragstart", () => {
            division.classList.add("dragging");
        });
        division.addEventListener("dragend", () => {
            division.classList.remove("dragging");
            persistOrderFromDOM();
            updateElements(); // refresh disabled states on up/down buttons
        });

        division.appendChild(reorderControls);
        division.appendChild(innerDiv);
        division.appendChild(actionControls);
        displayPanel.appendChild(division);
    });
}

updateElements();
