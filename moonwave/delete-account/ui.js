// The DOM layer of the web account deletion page: renders flow.js's state and forwards the user's actions. All the
// logic (requests, responses, states) lives in flow.js. Nothing is written to browser storage or cookies; the chosen
// language only goes into the address (?lang=).

import { createFlow, directionOf, LANGUAGES, pickLanguage, readConfig, STEPS, t } from "./flow.js";

const $ = (id) => document.getElementById(id);

const el = {
  lang: $("lang"),
  stepOf: $("step-of"),
  status: $("status"),
  sections: Object.fromEntries(STEPS.map((step) => [step, $(`step-${step}`)])),
  emailForm: $("email-form"),
  email: $("email"),
  emailSubmit: $("email-submit"),
  codeForm: $("code-form"),
  code: $("code"),
  codeFor: $("code-for"),
  codeSubmit: $("code-submit"),
  resend: $("resend"),
  changeEmail: $("change-email"),
  deleteButton: $("delete"),
  keep: $("keep"),
};

const params = new URLSearchParams(location.search);
let lang = pickLanguage(navigator.languages ?? [navigator.language], params.get("lang"));
let flow = null;
let lastStep = null;
let lastAction = null; // which button shows the loading text
let ticker = null;

const LOADING_KEYS = { email: "sending", resend: "sending", code: "verifying", delete: "deleting" };
const ERROR_STATUSES = new Set(["error", "offline", "rateLimited"]);

function setText(node, key, vars) {
  node.textContent = t(lang, key, vars);
}

function renderLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = directionOf(lang);
  document.title = t(lang, "pageTitle");
  for (const node of document.querySelectorAll("[data-i18n]")) setText(node, node.dataset.i18n);
  el.lang.value = lang;
}

function renderResend(state) {
  const waitMs = flow ? flow.resendWaitMs() : 0;
  const loading = state.status === "loading";
  if (loading && lastAction === "resend") setText(el.resend, "sending");
  else if (waitMs > 0) setText(el.resend, "resendIn", { seconds: Math.ceil(waitMs / 1000) });
  else setText(el.resend, "resend");
  el.resend.disabled = loading || waitMs > 0;
  if (state.step === "code" && waitMs > 0 && ticker === null) {
    ticker = setInterval(() => {
      renderResend(flow.getState());
      if (flow.resendWaitMs() === 0 || flow.getState().step !== "code") {
        clearInterval(ticker);
        ticker = null;
      }
    }, 1000);
  }
}

function render(state) {
  const loading = state.status === "loading";

  for (const [step, section] of Object.entries(el.sections)) section.hidden = step !== state.step;
  const index = STEPS.indexOf(state.step);
  el.stepOf.hidden = state.step === "done";
  setText(el.stepOf, "stepOf", { n: index + 1 });

  // Buttons: disabled and showing their progress text while a request runs.
  const buttons = [
    [el.emailSubmit, "email", "sendCode"],
    [el.codeSubmit, "code", "verify"],
    [el.deleteButton, "delete", "deleteButton"],
  ];
  for (const [button, action, label] of buttons) {
    button.disabled = loading;
    button.classList.toggle("is-loading", loading && lastAction === action);
    setText(button, loading && lastAction === action ? LOADING_KEYS[action] : label);
    button.setAttribute("aria-busy", String(loading && lastAction === action));
  }
  el.changeEmail.disabled = loading;
  el.keep.disabled = loading;
  el.email.readOnly = loading;
  el.code.readOnly = loading;
  renderResend(state);

  setText(el.codeFor, "codeFor", { email: state.email });

  el.email.setAttribute("aria-invalid", String(state.step === "email" && state.notice === "emailInvalid"));
  el.code.setAttribute(
    "aria-invalid",
    String(state.step === "code" && (state.notice === "codeFormat" || state.notice === "codeWrong")),
  );

  // The status region (aria-live): progress, neutral confirmation, or the error.
  const statusKey = loading ? LOADING_KEYS[lastAction] : state.notice;
  el.status.textContent = statusKey ? t(lang, statusKey) : "";
  el.status.className = `status${ERROR_STATUSES.has(state.status) ? " is-error" : ""}${
    state.status === "success" || state.status === "sent" ? " is-ok" : ""
  }`;

  // A new step takes the focus to its heading, so keyboard and screen reader users land on it.
  if (lastStep !== null && state.step !== lastStep) {
    if (state.step === "code") el.code.value = "";
    el.sections[state.step].querySelector("[tabindex='-1']")?.focus();
  }
  lastStep = state.step;
}

function renderUnavailable() {
  for (const section of Object.values(el.sections)) section.hidden = true;
  el.sections.email.hidden = false;
  el.emailForm.hidden = true;
  el.stepOf.hidden = true;
  setText(el.status, "notConfigured");
  el.status.className = "status is-error";
}

function fillLanguageSwitcher() {
  for (const language of LANGUAGES) {
    const option = document.createElement("option");
    option.value = language.code;
    option.lang = language.code;
    option.textContent = language.name;
    el.lang.append(option);
  }
  el.lang.addEventListener("change", () => {
    lang = el.lang.value;
    params.set("lang", lang);
    history.replaceState(null, "", `${location.pathname}?${params}`);
    renderLanguage();
    if (flow) render(flow.getState());
    else renderUnavailable();
  });
}

function wireActions() {
  el.emailForm.addEventListener("submit", (event) => {
    event.preventDefault();
    lastAction = "email";
    flow.submitEmail(el.email.value);
  });
  el.codeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    lastAction = "code";
    flow.submitCode(el.code.value);
  });
  el.resend.addEventListener("click", () => {
    lastAction = "resend";
    flow.resendCode();
  });
  el.changeEmail.addEventListener("click", () => {
    flow.changeEmail();
    el.email.focus();
  });
  el.deleteButton.addEventListener("click", () => {
    lastAction = "delete";
    flow.confirmDelete();
  });
  el.keep.addEventListener("click", () => flow.cancel());
}

async function start() {
  fillLanguageSwitcher();
  renderLanguage();
  let config = null;
  try {
    config = readConfig((await import("./config.js")).default);
  } catch {
    config = null;
  }
  if (!config) {
    renderUnavailable();
    return;
  }
  flow = createFlow({ config, fetch: (url, init) => fetch(url, init) });
  flow.subscribe(render);
  wireActions();
  render(flow.getState());
}

start();
