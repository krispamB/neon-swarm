import { merge, progress, unlocked, type Progress } from "./progress";

const guestKey = "dead-air-v1";
const offline = document.documentElement.hasAttribute("data-offline") || location.protocol === "file:";
const button = document.getElementById("pilot") as HTMLButtonElement;
const dialog = document.getElementById("account") as HTMLDialogElement;
const form = dialog.querySelector("form")!;
const status = dialog.querySelector("output")!;
const title = dialog.querySelector("h3")!;
const submit = form.querySelector("button.primary")!;
const toggle = document.getElementById("toggle-auth")!;
const username = form.querySelector<HTMLInputElement>("[name=pilot]")!;
const password = form.querySelector<HTMLInputElement>("[name=password]")!;
const transfer = form.querySelector<HTMLInputElement>("[name=transfer]")!;
let register = false;
let name = "";
let syncing = false;
let retry: number | undefined;

function read(key: string) {
  try {
    return progress(JSON.parse(localStorage.getItem(key) ?? "{}"));
  } catch {
    return progress();
  }
}
function key() {
  return name ? "dead-air:user:" + name : guestKey;
}
let current = read(guestKey);
export function currentSave() {
  return merge(current, read(key()));
}

async function request(payload?: object) {
  const res = await fetch("/api/account", {
    method: payload ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", "X-Neon-Client": "game" },
    body: payload ? JSON.stringify(payload) : undefined,
    keepalive: !!payload,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Pilot service unavailable.");
  return data;
}

const toast = document.getElementById("save-state")!;
let hide: number;
function message(text: string) {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(hide);
  hide = window.setTimeout(() => (toast.hidden = true), 3500);
}

function persist() {
  try {
    current = currentSave();
    localStorage.setItem(key(), JSON.stringify(current));
    return true;
  } catch {
    return false;
  }
}

async function sync() {
  if (!name || syncing) return;
  clearTimeout(retry);
  syncing = true;
  const owner = name;
  try {
    while (owner === name) {
      const result = await request({ action: "save", name, save: current });
      if (name !== owner) return;
      const remote = progress(result.save);
      current = merge(current, remote);
      persist();
      if (JSON.stringify(remote) === JSON.stringify(current)) break;
    }
    message("Progress synced");
  } catch (error) {
    if (owner === name) {
      if (error instanceof Error && error.message === "Sign in again to sync") {
        message(persist() ? "Saved locally · Sign in again to sync" : "Sign in again to sync");
        button.title = "Session expired. Sign out and sign in again to sync.";
        return;
      }
      message(persist() ? "Saved locally · Sync pending" : "Sync pending · Keep this tab open");
      retry = window.setTimeout(sync, 30000);
    }
  } finally {
    syncing = false;
  }
}
export function saveProgress(save: Progress) {
  const checkpoint = save.checkpoints.some((step, i) => step > current.checkpoints[i]! && step < 4);
  current = merge(currentSave(), save);
  const stored = persist();
  if (name) void sync();
  else
    message(
      stored
        ? checkpoint
          ? "Checkpoint saved"
          : "Progress saved on this device"
        : "Storage unavailable · Session only",
    );
}

function activate(user: string, save: Progress) {
  name = user;
  current = read(key());
  button.title = "";
  button.textContent = name || "Sign in";
  if (name) {
    const remote = progress(save);
    current = merge(current, remote);
    persist();
    if (JSON.stringify(current) !== JSON.stringify(remote)) void sync();
  }
}

export const ready = offline
  ? Promise.resolve()
  : request()
      .then((data) => activate(data.name || "", data.save))
      .catch(() => {
        button.title = "Account service unavailable. Playing as guest.";
      });

function showForm() {
  form.reset();
  status.textContent = "";
  title.textContent = name || (register ? "Create account" : "Sign in");
  submit.textContent = name ? "Sign out" : title.textContent;
  toggle.hidden = !!name;
  toggle.textContent = register ? "Sign in instead" : "Create account";
  username.disabled = password.disabled = !!name;
  password.autocomplete = register ? "new-password" : "current-password";
  dialog.classList.toggle("signed", !!name);
  const guest = read(guestKey);
  transfer.parentElement!.hidden =
    !!name ||
    !(
      guest.checkpoints.some(Boolean) ||
      guest.memories.length ||
      guest.trails.some((t) => t.opened || t.rescued || t.lost)
    );
  if (name) {
    const save = currentSave();
    status.textContent =
      button.title ||
      save.checkpoints.filter((x) => x === 4).length +
        " / 5 missions complete · " +
        save.memories.length +
        " echoes";
  }
}

button.hidden = offline;
button.onclick = async () => {
  await ready;
  register = false;
  showForm();
  dialog.showModal();
};
toggle.onclick = () => {
  register = !register;
  showForm();
};
dialog.querySelector("button.close")!.addEventListener("click", () => dialog.close());
dialog.onclose = () => form.reset();
form.onsubmit = async (e) => {
  e.preventDefault();
  const importGuest = transfer.checked;
  const loggingOut = !!name;
  const payload = loggingOut
    ? { action: "logout" }
    : { action: register ? "register" : "login", name: username.value, password: password.value };
  form.inert = true;
  status.textContent = "Connecting…";
  try {
    const data = await request(payload);
    activate(data.name || "", data.save);
    if (!loggingOut && importGuest) saveProgress(read(guestKey));
    dialog.close();
    if (!loggingOut) message("Pilot " + name + " · Mission " + (unlocked(current) + 1));
  } catch (err) {
    status.textContent = err instanceof Error ? err.message : "Connection failed. Please retry.";
  } finally {
    form.inert = false;
  }
};
window.addEventListener("online", () => void sync());
