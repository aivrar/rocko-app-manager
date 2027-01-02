import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = JSON.parse(readFileSync(path.join(ROOT, "rocko-app.json"), "utf8"));
const INDEX_HTML = readFileSync(path.join(ROOT, "ui", "index.html"), "utf8");
const APP_JS = readFileSync(path.join(ROOT, "ui", "app.js"), "utf8");
const README_MD = readFileSync(path.join(ROOT, "README.md"), "utf8");
const SKILL_MD = readFileSync(path.join(ROOT, "docs", "SKILL.md"), "utf8");
const MANIFEST_BYTES = readFileSync(path.join(ROOT, "rocko-app.json")).byteLength;

const SAVE_STATE_SCHEMA = MANIFEST.tools.find((t) => t.name === "save_workspace_state").input_schema;

function validateAgainstSchema(value, schema, loc = "$") {
  if (schema.type === "object") {
    assert.equal(typeof value, "object", `${loc}: expected object`);
    assert.ok(value !== null && !Array.isArray(value), `${loc}: expected plain object`);
    const props = schema.properties || {};
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        assert.ok(Object.hasOwn(props, key), `${loc}: unexpected property "${key}"`);
      }
    }
    for (const req of schema.required || []) {
      assert.ok(Object.hasOwn(value, req), `${loc}: missing required property "${req}"`);
    }
    for (const [key, val] of Object.entries(value)) {
      if (Object.hasOwn(props, key)) {
        validateAgainstSchema(val, props[key], `${loc}.${key}`);
      }
    }
    return;
  }
  if (schema.type === "array") {
    assert.ok(Array.isArray(value), `${loc}: expected array`);
    if (schema.maxItems !== undefined) {
      assert.ok(
        value.length <= schema.maxItems,
        `${loc}: array length ${value.length} exceeds maxItems ${schema.maxItems}`
      );
    }
    if (schema.items) {
      value.forEach((item, idx) => validateAgainstSchema(item, schema.items, `${loc}[${idx}]`));
    }
    return;
  }
  if (schema.type === "string") {
    assert.equal(typeof value, "string", `${loc}: expected string`);
    if (schema.maxLength !== undefined) {
      assert.ok(
        value.length <= schema.maxLength,
        `${loc}: string length ${value.length} exceeds maxLength ${schema.maxLength}`
      );
    }
    if (schema.enum) {
      assert.ok(schema.enum.includes(value), `${loc}: "${value}" not in enum ${JSON.stringify(schema.enum)}`);
    }
    return;
  }
  if (schema.type === "integer") {
    assert.ok(Number.isInteger(value), `${loc}: expected integer, got ${value}`);
    if (schema.minimum !== undefined) assert.ok(value >= schema.minimum, `${loc}: ${value} < ${schema.minimum}`);
    if (schema.maximum !== undefined) assert.ok(value <= schema.maximum, `${loc}: ${value} > ${schema.maximum}`);
    return;
  }
  if (schema.type === "boolean") {
    assert.equal(typeof value, "boolean", `${loc}: expected boolean`);
    return;
  }
  assert.fail(`${loc}: unsupported schema type ${schema.type}`);
}

class MiniClassList {
  constructor(initial = "") {
    this._set = new Set(String(initial).split(/\s+/).filter(Boolean));
  }
  add(...names) {
    for (const n of names) if (n) this._set.add(n);
  }
  remove(...names) {
    for (const n of names) this._set.delete(n);
  }
  contains(name) {
    return this._set.has(name);
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) {
        this._set.delete(name);
        return false;
      }
      this._set.add(name);
      return true;
    }
    if (force) this._set.add(name);
    else this._set.delete(name);
    return Boolean(force);
  }
  toString() {
    return Array.from(this._set).join(" ");
  }
}

class MiniElement {
  constructor(tagName, attrs = {}) {
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.dataset = {};
    this.children = [];
    this.parentElement = null;
    this.listeners = new Map();
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.type = "";
    this.id = "";
    this.classList = new MiniClassList();

    for (const [rawKey, rawVal] of Object.entries(attrs)) {
      const key = rawKey.toLowerCase();
      this.setAttribute(key, rawVal);
    }
  }

  get className() {
    return this.classList.toString();
  }
  set className(val) {
    this.classList = new MiniClassList(val);
  }

  get options() {
    return this.children.filter((c) => c.tagName === "OPTION");
  }

  setAttribute(key, val) {
    const s = String(val ?? "");
    this.attributes.set(key, s);
    if (key === "id") this.id = s;
    else if (key === "class") this.classList = new MiniClassList(s);
    else if (key === "value") this.value = s;
    else if (key === "type") this.type = s.toLowerCase();
    else if (key === "checked") this.checked = true;
    else if (key.startsWith("data-")) {
      const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = s;
    }
  }

  getAttribute(key) {
    return this.attributes.has(key) ? this.attributes.get(key) : null;
  }

  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === "string") {
        this.children.push({ nodeType: 3, textContent: node, parentElement: this });
      } else if (node) {
        node.parentElement = this;
        this.children.push(node);
      }
    }
  }

  replaceChildren(...nodes) {
    for (const child of this.children) {
      if (child && typeof child === "object") child.parentElement = null;
    }
    this.children = [];
    this.append(...nodes);
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(event) {
    const ev = event && typeof event === "object" ? event : { type: String(event) };
    ev.target = ev.target || this;
    ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
    let node = this;
    while (node) {
      const handlers = node.listeners ? node.listeners.get(ev.type) : null;
      if (handlers) {
        for (const fn of handlers.slice()) fn(ev);
      }
      node = node.parentElement;
    }
    return !ev.defaultPrevented;
  }

  querySelectorAll(selector) {
    const results = [];
    const walk = (el) => {
      for (const child of el.children || []) {
        if (!child || child.nodeType === 3) continue;
        if (matchesSelector(child, selector)) results.push(child);
        walk(child);
      }
    };
    walk(this);
    return results;
  }
}

function matchesSelector(el, selector) {
  if (selector === ".tab-btn") return el.classList.contains("tab-btn");
  if (selector === "[data-panel]") return el.attributes.has("data-panel");
  if (selector === "[data-recipe]") return el.attributes.has("data-recipe");
  if (selector === 'input[type="checkbox"]') return el.tagName === "INPUT" && el.type === "checkbox";
  if (selector === 'input[type="checkbox"]:checked') {
    return el.tagName === "INPUT" && el.type === "checkbox" && Boolean(el.checked);
  }
  throw new Error(`Unsupported test selector: ${selector}`);
}

const VOID_TAGS = new Set(["meta", "link", "input", "br", "hr", "img"]);

function parseHtmlToMiniDom(html) {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  assert.ok(bodyMatch, "index.html must contain a <body>");
  const bodyHtml = bodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, "");

  const root = new MiniElement("body");
  const stack = [root];
  const byId = new Map();

  const tokenRe = /<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*?)(\/?)>/g;
  let match;
  while ((match = tokenRe.exec(bodyHtml)) !== null) {
    const [, closeTag, openTag, rawAttrs, selfClose] = match;
    if (closeTag) {
      const upper = closeTag.toUpperCase();
      while (stack.length > 1 && stack[stack.length - 1].tagName !== upper) {
        stack.pop();
      }
      if (stack.length > 1) stack.pop();
      continue;
    }

    const attrs = {};
    const attrRe = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let aMatch;
    while ((aMatch = attrRe.exec(rawAttrs)) !== null) {
      const [, name, dq, sq, uq] = aMatch;
      attrs[name] = dq ?? sq ?? uq ?? "";
    }

    const el = new MiniElement(openTag, attrs);
    stack[stack.length - 1].append(el);
    if (el.id) byId.set(el.id, el);

    if (el.tagName === "OPTION" && !el.value) {
      el.value = attrs.value || "";
    }

    if (!selfClose && !VOID_TAGS.has(openTag.toLowerCase())) {
      stack.push(el);
    }
  }

  // Initialize <select> elements to their first option value (like browsers do).
  const initSelects = (node) => {
    for (const child of node.children || []) {
      if (!child || child.nodeType === 3) continue;
      if (child.tagName === "SELECT" && child.options.length && !child.value) {
        child.value = child.options[0].value;
      }
      initSelects(child);
    }
  };
  initSelects(root);

  return { root, byId };
}

function isVisible(el) {
  let cur = el;
  while (cur) {
    if (cur.classList && cur.classList.contains("hidden")) return false;
    cur = cur.parentElement;
  }
  return true;
}

function createHarness(clipboard, timers = {}) {
  const { root, byId } = parseHtmlToMiniDom(INDEX_HTML);
  const postedMessages = [];
  const windowListeners = new Map();

  const parentObj = {
    postMessage(msg, targetOrigin) {
      postedMessages.push({ msg: structuredClone(msg), targetOrigin });
    },
  };

  const windowObj = {
    parent: parentObj,
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
  };

  const documentObj = {
    activeElement: null,
    _hasFocus: true,
    hasFocus() {
      return this._hasFocus;
    },
    getElementById(id) {
      return byId.get(id) || null;
    },
    querySelectorAll(selector) {
      return root.querySelectorAll(selector);
    },
    createElement(tag) {
      return new MiniElement(tag);
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: String(text) };
    },
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    navigator: { clipboard },
    console,
    setTimeout: timers.setTimeout || setTimeout,
    clearTimeout: timers.clearTimeout || clearTimeout,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    parseInt,
  };

  vm.runInNewContext(APP_JS, sandbox, { filename: "ui/app.js" });

  function dispatchHostMessage(data, origin = "https://rocko.local") {
    const handlers = windowListeners.get("message") || [];
    for (const fn of handlers) {
      fn({ source: parentObj, origin, data });
    }
  }

  function initSession({
    nonce = "nonce-test-1",
    revision = 1,
    initialState = { pinned_apps: ["rocko-app-manager"], bookmarks: [], blueprints: [], workspace_note: "" },
  } = {}) {
    dispatchHostMessage({
      protocol: "rocko-app-bridge",
      version: 1,
      type: "host.init",
      app_id: "rocko-app-manager",
      session_nonce: nonce,
      state_revision: revision,
      initial_state: initialState,
      recent_activity: [],
    });
    return nonce;
  }

  function invokedMessages() {
    return postedMessages.filter((p) => p.msg.type === "app.invoke").map((p) => p.msg);
  }

  function assertAllSavedPayloadsMatchSchema() {
    for (const msg of invokedMessages()) {
      if (msg.tool === "save_workspace_state") {
        validateAgainstSchema(msg.arguments, SAVE_STATE_SCHEMA, `save_workspace_state(${msg.request_id})`);
      }
    }
  }

  return {
    root,
    byId,
    document: documentObj,
    window: windowObj,
    dispatchWindowEvent(type) {
      const handlers = windowListeners.get(type) || [];
      for (const fn of handlers) fn({ type });
    },
    setWindowFocus(focused) {
      documentObj._hasFocus = Boolean(focused);
    },
    el: (id) => byId.get(id),
    recipeBtn: (name) => root.querySelectorAll("[data-recipe]").find((b) => b.dataset.recipe === name),
    postedMessages,
    invokedMessages,
    dispatchHostMessage,
    initSession,
    assertAllSavedPayloadsMatchSchema,
  };
}

function setCheckboxInBox(box, value, checked) {
  const cb = box.querySelectorAll('input[type="checkbox"]').find((el) => el.value === value);
  assert.ok(cb, `Checkbox "${value}" not found`);
  cb.checked = checked;
  cb.dispatchEvent({ type: "change" });
}

function issueTexts(elIssues) {
  return elIssues.children.map((c) => c.textContent);
}

test("version bumped cleanly to 1.4.0 across manifest, UI badge, and README", () => {
  assert.equal(MANIFEST.version, "1.4.0");
  assert.ok(MANIFEST_BYTES <= 65536, `rocko-app.json size ${MANIFEST_BYTES} exceeds 65536 bytes`);
  assert.equal(MANIFEST.tier, 0);
  assert.equal(MANIFEST.python, undefined);
  assert.match(INDEX_HTML, /Rocko App Manager <span class="badge">v1\.4\.0<\/span>/);
  assert.match(README_MD, /Releases \(<code>v1\.4\.0<\/code>\)/);
  assert.match(README_MD, /\*\*Rocko App Manager\*\* \(`v1\.4\.0`\)/);
  assert.match(README_MD, /\|\s*\*\*Rocko App Manager\*\* \*\(this app\)\*\s*\|\s*Dev & Ops\s*\|\s*`v1\.4\.0`\s*\|/);
});

test("Defect 1: GPU/VRAM/timeout controls are visible on Tier 1 and never leak hidden into Tier 0/1", () => {
  const h = createHarness();
  const bGpu = h.el("b-gpu");
  const bMinVram = h.el("b-min-vram");
  const bMaxTimeout = h.el("b-max-timeout");
  const bReqs = h.el("b-reqs");
  const bPermsBox = h.el("b-perms");
  const bIssues = h.el("b-issues");
  const bManifestPreview = h.el("b-manifest-preview");
  const bValidPill = h.el("builder-valid-pill");

  // Switch to the App Builder tab just as a user does in Canvas.
  const builderTab = h.root.querySelectorAll(".tab-btn").find((b) => b.dataset.view === "builder");
  builderTab.dispatchEvent({ type: "click" });

  // Start on blank-ui (Tier 0): GPU/timeout controls are hidden.
  assert.equal(isVisible(bGpu), false);
  assert.equal(isVisible(bMaxTimeout), false);

  // Switch to custom-python (Tier 2), enable GPU + VRAM + timeout, then remove gpu.use.
  h.recipeBtn("custom-python").dispatchEvent({ type: "click" });
  assert.equal(isVisible(bReqs), true);
  assert.equal(isVisible(bGpu), true);
  assert.equal(isVisible(bMinVram), true);
  assert.equal(isVisible(bMaxTimeout), true);

  bGpu.checked = true;
  bGpu.dispatchEvent({ type: "change" });
  bMinVram.value = "8192";
  bMinVram.dispatchEvent({ type: "input" });
  bMaxTimeout.value = "7200";
  bMaxTimeout.dispatchEvent({ type: "input" });

  // Uncheck gpu.use to trigger the GPU permission validation error.
  setCheckboxInBox(bPermsBox, "gpu.use", false);
  assert.ok(issueTexts(bIssues).some((m) => m.includes("gpu.use")));

  // Switch to creative-shared (Tier 1): Tier-2 Python controls hide, while GPU/timeout controls
  // remain visible so the user can directly uncheck GPU (no hidden unfixable error!).
  h.recipeBtn("creative-shared").dispatchEvent({ type: "click" });
  assert.equal(isVisible(bReqs), false);
  assert.equal(isVisible(bGpu), true);
  assert.equal(isVisible(bMinVram), true);
  assert.equal(isVisible(bMaxTimeout), true);

  // Uncheck GPU right from Tier 1 and verify validation clears completely.
  bGpu.checked = false;
  bGpu.dispatchEvent({ type: "change" });
  assert.equal(issueTexts(bIssues).length, 0);
  assert.match(bValidPill.textContent, /Valid Tier 1/);

  // Re-checking GPU on Tier 1 auto-adds gpu.use and emits valid Tier 1 resources.
  bGpu.checked = true;
  bGpu.dispatchEvent({ type: "change" });
  assert.equal(issueTexts(bIssues).length, 0);
  const tier1Manifest = JSON.parse(bManifestPreview.textContent);
  assert.equal(tier1Manifest.tier, 1);
  assert.deepEqual(tier1Manifest.resources, {
    gpu: true,
    min_vram_mb: 8192,
    max_timeout_seconds: 7200,
  });

  // Switching to blank-ui (Tier 0) hides AND resets GPU/timeout controls and strips resources.
  setCheckboxInBox(bPermsBox, "gpu.use", false);
  h.recipeBtn("blank-ui").dispatchEvent({ type: "click" });
  assert.equal(isVisible(bGpu), false);
  assert.equal(bGpu.checked, false);
  assert.equal(bMinVram.value, "0");
  assert.equal(bMaxTimeout.value, "3600");
  assert.equal(issueTexts(bIssues).length, 0);
  const tier0Manifest = JSON.parse(bManifestPreview.textContent);
  assert.equal(tier0Manifest.tier, 0);
  assert.equal(tier0Manifest.resources, undefined);

  // Returning to creative-shared does NOT resurrect stale Tier-2/1 GPU or timeout values.
  h.recipeBtn("creative-shared").dispatchEvent({ type: "click" });
  assert.equal(issueTexts(bIssues).length, 0);
  const cleanTier1 = JSON.parse(bManifestPreview.textContent);
  assert.equal(cleanTier1.resources, undefined);
});

test("Defect 2: Builder enforces tools_summary <= 220, requirement <= 160, and maxItems (64/64/32)", () => {
  const h = createHarness();
  h.initSession();

  const bToolName = h.el("b-tool-name");
  const bToolHandler = h.el("b-tool-handler");
  const bToolDesc = h.el("b-tool-desc");
  const bAddToolBtn = h.el("b-add-tool-btn");
  const bIssues = h.el("b-issues");
  const bValidPill = h.el("builder-valid-pill");
  const bSaveBtn = h.el("b-save-btn");
  const bReqs = h.el("b-reqs");
  const bStatusLine = h.el("b-status-line");

  // 1) tools_summary > 220 chars: 48-char name + " (state.delete): " (17) + 160-char desc = 225 chars.
  bToolName.value = "a" + "b".repeat(47);
  bToolHandler.value = "state.delete";
  bToolDesc.value = "d".repeat(160);
  bAddToolBtn.dispatchEvent({ type: "click" });

  assert.match(bValidPill.className, /\bwarn\b/);
  assert.ok(issueTexts(bIssues).some((m) => m.includes("220")));
  bSaveBtn.dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages().length, 0, "Oversized tools_summary must not invoke save_workspace_state");

  // Remove the oversized tool (last Remove button in #b-tools-list) -> back to valid.
  const toolRows = h.el("b-tools-list").children;
  const lastRow = toolRows[toolRows.length - 1];
  const rmBtn = lastRow.children.find((c) => c.tagName === "BUTTON");
  rmBtn.dispatchEvent({ type: "click" });
  assert.equal(issueTexts(bIssues).length, 0);

  // 2) requirement > 160 chars (120 + 2 + 45 = 167 chars, previously accepted by PINNED_REQ_RE).
  h.recipeBtn("custom-python").dispatchEvent({ type: "click" });
  bReqs.value = `${"p".repeat(120)}==${"1".repeat(45)}`;
  bReqs.dispatchEvent({ type: "input" });
  assert.match(bValidPill.className, /\bwarn\b/);
  assert.ok(issueTexts(bIssues).some((m) => m.includes("160")));
  bSaveBtn.dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages().length, 0, "Oversized requirement must not invoke save_workspace_state");

  // Exact 160-char requirement IS valid and passes rocko-app.json schema.
  bReqs.value = `${"p".repeat(120)}==${"1".repeat(38)}`;
  assert.equal(bReqs.value.length, 160);
  bReqs.dispatchEvent({ type: "input" });
  assert.equal(issueTexts(bIssues).length, 0);
  bSaveBtn.dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages().length, 1);
  h.assertAllSavedPayloadsMatchSchema();

  // 3) maxItems enforcement: 64 pinned_apps, 64 bookmarks, 32 blueprints.
  const fullPins = Array.from({ length: 64 }, (_, i) => `app-${i}`);
  const fullBookmarks = Array.from({ length: 64 }, (_, i) => ({
    repo: `owner/repo-${i}`,
    kind: "rocko-app",
    note: "",
  }));
  const fullBlueprints = Array.from({ length: 32 }, (_, i) => ({
    app_id: `bp-${i}`,
    name: `Blueprint ${i}`,
    recipe: "blank-ui",
    tier: 0,
  }));
  const hFull = createHarness();
  hFull.initSession({
    revision: 10,
    initialState: {
      pinned_apps: fullPins,
      bookmarks: fullBookmarks,
      blueprints: fullBlueprints,
      workspace_note: "",
    },
  });

  // Attempting 65th pin is blocked before save_workspace_state.
  hFull.el("pin-input").value = "app-65";
  hFull.el("pin-form").dispatchEvent({ type: "submit" });
  assert.equal(hFull.invokedMessages().length, 0);
  assert.match(hFull.el("status-line").textContent, /64/);

  // Attempting 65th bookmark is blocked before save_workspace_state.
  hFull.el("repo-input").value = "owner/repo-65";
  hFull.el("bookmark-form").dispatchEvent({ type: "submit" });
  assert.equal(hFull.invokedMessages().length, 0);
  assert.match(hFull.el("status-line").textContent, /64/);

  // Attempting 33rd distinct blueprint is blocked before save_workspace_state.
  hFull.el("b-app-id").value = "bp-new-33";
  hFull.el("b-app-id").dispatchEvent({ type: "input" });
  hFull.el("b-save-btn").dispatchEvent({ type: "click" });
  assert.equal(hFull.invokedMessages().length, 0);
  assert.match(hFull.el("b-status-line").textContent, /32/);

  // Overwriting an existing blueprint (bp-0) when at 32 blueprints IS allowed and schema-valid.
  hFull.el("b-app-id").value = "bp-0";
  hFull.el("b-app-id").dispatchEvent({ type: "input" });
  hFull.el("b-save-btn").dispatchEvent({ type: "click" });
  assert.equal(hFull.invokedMessages().length, 1);
  assert.equal(hFull.invokedMessages()[0].arguments.blueprints.length, 32);
  hFull.assertAllSavedPayloadsMatchSchema();
  assert.ok(bStatusLine.textContent.length > 0);
});

test("Defect 3: invokeTool correlates request_id, clears on error, and serializes rapid mutations", () => {
  const h = createHarness();
  const nonce = h.initSession({
    revision: 5,
    initialState: {
      pinned_apps: ["rocko-app-manager"],
      bookmarks: [],
      blueprints: [],
      workspace_note: "",
    },
  });

  // 1) Rapid consecutive pin submissions must serialize and carry monotonic expected_revision.
  h.el("pin-input").value = "rocko-daw";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  h.el("pin-input").value = "rocko-cad";
  h.el("pin-form").dispatchEvent({ type: "submit" });

  // Only the first request is in flight until host responds.
  assert.equal(h.invokedMessages().length, 1);
  const req1 = h.invokedMessages()[0];
  assert.equal(req1.tool, "save_workspace_state");
  assert.equal(req1.expected_revision, 5);
  assert.deepEqual(req1.arguments.pinned_apps, ["rocko-app-manager", "rocko-daw"]);

  // Unmatched request_id result must be ignored and must NOT advance the queue.
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: "req-unknown-999",
    ok: true,
    state_revision: 99,
    result: { pinned_apps: ["wrong"] },
  });
  assert.equal(h.invokedMessages().length, 1);

  // Real host reply omits msg.tool and correlates strictly by request_id.
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: req1.request_id,
    ok: true,
    state_revision: 6,
    result: req1.arguments,
  });

  // Second request now dispatches with fresh expected_revision: 6 AND merged pinned_apps!
  assert.equal(h.invokedMessages().length, 2);
  const req2 = h.invokedMessages()[1];
  assert.notEqual(req2.request_id, req1.request_id);
  assert.equal(req2.expected_revision, 6);
  assert.deepEqual(req2.arguments.pinned_apps, ["rocko-app-manager", "rocko-daw", "rocko-cad"]);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: req2.request_id,
    ok: true,
    state_revision: 7,
    result: req2.arguments,
  });
  assert.match(h.el("status-line").textContent, /Saved \(rev 7\)/);

  // 2) Failed reset_workspace_state clears in-flight map and cannot poison a subsequent save.
  h.el("reset-btn").dispatchEvent({ type: "click" });
  h.el("reset-btn").dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages().length, 3);
  const reqResetErr = h.invokedMessages()[2];
  assert.equal(reqResetErr.tool, "reset_workspace_state");
  assert.equal(reqResetErr.expected_revision, 7);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.error",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: reqResetErr.request_id,
    ok: false,
    code: "apps.internal_error",
    message: "Temporary lock error",
  });
  assert.match(h.el("status-line").textContent, /Temporary lock error/);

  // Next save_workspace_state completes cleanly without being misclassified as a reset.
  h.el("note-input").value = "Post-error note";
  h.el("save-note-btn").dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages().length, 4);
  const reqNote = h.invokedMessages()[3];
  assert.equal(reqNote.tool, "save_workspace_state");
  assert.equal(reqNote.expected_revision, 7);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: reqNote.request_id,
    ok: true,
    state_revision: 8,
    result: reqNote.arguments,
  });
  assert.match(h.el("status-line").textContent, /Saved \(rev 8\)/);

  // 3) Save + immediate Reset queued behind it: each gets exact tool attribution via request_id.
  h.el("note-input").value = "Before reset";
  h.el("save-note-btn").dispatchEvent({ type: "click" });
  h.el("reset-btn").dispatchEvent({ type: "click" });
  h.el("reset-btn").dispatchEvent({ type: "click" });

  assert.equal(h.invokedMessages().length, 5);
  const reqSaveBeforeReset = h.invokedMessages()[4];
  assert.equal(reqSaveBeforeReset.tool, "save_workspace_state");
  assert.equal(reqSaveBeforeReset.expected_revision, 8);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: reqSaveBeforeReset.request_id,
    ok: true,
    state_revision: 9,
    result: reqSaveBeforeReset.arguments,
  });
  // Queued reset immediately dispatches at rev 9, showing "Resetting..." while in flight!
  assert.match(h.el("codrive-pill").textContent, /rev 9/);
  assert.equal(h.el("status-line").textContent, "Resetting...");
  assert.equal(h.invokedMessages().length, 6);
  const reqResetOk = h.invokedMessages()[5];
  assert.equal(reqResetOk.tool, "reset_workspace_state");
  assert.equal(reqResetOk.expected_revision, 9);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: reqResetOk.request_id,
    ok: true,
    state_revision: 10,
    result: {},
  });
  assert.match(h.el("status-line").textContent, /Workspace state reset \(rev 10\)/);
  assert.match(h.el("pins-list").children[0].textContent, /No pinned apps yet/);

  // 4) Revision conflict error pauses queued mutation until host.state.changed refreshes state,
  //    then replays the queued mutation on top of the fresh revision and state.
  h.el("pin-input").value = "local-pin-1";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  h.el("pin-input").value = "local-pin-2";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  assert.equal(h.invokedMessages().length, 7);
  const reqConflict = h.invokedMessages()[6];
  assert.equal(reqConflict.expected_revision, 10);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.error",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: reqConflict.request_id,
    ok: false,
    code: "apps.revision_conflict",
    message: "State updated by another caller",
    current_revision: 11,
  });
  // Queued local-pin-2 waits for host.state.changed rather than firing with stale revision 10.
  assert.equal(h.invokedMessages().length, 7);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 11,
    state: { pinned_apps: ["remote-pin"], bookmarks: [], blueprints: [], workspace_note: "" },
    actor: { label: "Rocko" },
  });
  // Now local-pin-2 dispatches against rev 11 preserving remote-pin!
  assert.equal(h.invokedMessages().length, 8);
  const reqAfterSync = h.invokedMessages()[7];
  assert.equal(reqAfterSync.expected_revision, 11);
  assert.deepEqual(reqAfterSync.arguments.pinned_apps, ["remote-pin", "local-pin-2"]);

  h.assertAllSavedPayloadsMatchSchema();
});

test("Defect 2 + 3 combined: queued rapid pins enforce maxItems=64 against live state", () => {
  const h = createHarness();
  const nonce = h.initSession({
    revision: 1,
    initialState: {
      pinned_apps: Array.from({ length: 63 }, (_, i) => `app-${i}`),
      bookmarks: [],
      blueprints: [],
      workspace_note: "",
    },
  });

  // Rapidly submit two pins when 63 are saved: first reaches 64, second must abort on dequeue!
  h.el("pin-input").value = "app-63";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  h.el("pin-input").value = "app-64-overflow";
  h.el("pin-form").dispatchEvent({ type: "submit" });

  assert.equal(h.invokedMessages().length, 1);
  const req1 = h.invokedMessages()[0];
  assert.equal(req1.arguments.pinned_apps.length, 64);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: req1.request_id,
    ok: true,
    state_revision: 2,
    result: req1.arguments,
  });

  // Second queued pin saw 64 pins and did NOT post a 65-item save_workspace_state!
  assert.equal(h.invokedMessages().length, 1);
  assert.match(h.el("status-line").textContent, /Maximum 64 pinned apps/);
  h.assertAllSavedPayloadsMatchSchema();
});

test("v1.3.0 Official 22-App Ecosystem Catalog search, category filter, and 1-click bookmarking", () => {
  const h = createHarness();
  h.initSession({
    revision: 1,
    initialState: { pinned_apps: ["rocko-app-manager"], bookmarks: [], blueprints: [], workspace_note: "" },
  });

  // Switch to the 22-App Ecosystem tab
  const catalogTab = h.root.querySelectorAll(".tab-btn").find((b) => b.dataset.view === "catalog");
  assert.ok(catalogTab, "22-App Ecosystem tab must exist");
  catalogTab.dispatchEvent({ type: "click" });

  // All 22 official apps render initially
  assert.equal(h.el("catalog-grid").children.length, 22);
  assert.equal(h.el("catalog-count-pill").textContent, "22 of 22 apps");

  // Filter by category pill ("Knowledge & Docs" -> 3 apps)
  const catPills = h.el("catalog-categories").children;
  assert.equal(catPills.length, 6);
  const docsPill = catPills.find((b) => b.textContent.startsWith("Knowledge & Docs"));
  assert.ok(docsPill);
  docsPill.dispatchEvent({ type: "click" });
  assert.equal(h.el("catalog-grid").children.length, 3);

  // Clear filter and search for "rocko-api-studio"
  h.el("catalog-clear-btn").dispatchEvent({ type: "click" });
  assert.equal(h.el("catalog-grid").children.length, 22);
  h.el("catalog-search").value = "rocko-api-studio";
  h.el("catalog-search").dispatchEvent({ type: "input" });
  assert.equal(h.el("catalog-grid").children.length, 1);

  // Click Bookmark Repo on the matched card and verify schema-valid save_workspace_state
  const card = h.el("catalog-grid").children[0];
  const actionsRow = card.children[1];
  const bmBtn = actionsRow.children.find((b) => b.textContent === "Bookmark Repo");
  assert.ok(bmBtn);
  bmBtn.dispatchEvent({ type: "click" });

  assert.equal(h.invokedMessages().length, 1);
  const bmReq = h.invokedMessages()[0];
  assert.equal(bmReq.tool, "save_workspace_state");
  assert.equal(bmReq.arguments.bookmarks.length, 1);
  assert.equal(bmReq.arguments.bookmarks[0].repo, "aivrar/rocko-api-studio");
  assert.equal(bmReq.arguments.bookmarks[0].kind, "rocko-app");
  h.assertAllSavedPayloadsMatchSchema();
});

test("draft and saved handoffs reject traversal in app IDs and upstream paths", () => {
  const copied = [];
  const h = createHarness({ writeText: (text) => copied.push(text) });
  h.initSession({ initialState: { blueprints: [
    { app_id: "../outside", name: "Bad", recipe: "blank-ui", tier: 0 },
    { app_id: "wrapper", name: "Bad", recipe: "wrap-github", tier: 2, upstream_repo: "../repo" },
  ] } });
  for (const row of h.el("b-saved-list").children) {
    row.children[1].children[1].dispatchEvent({ type: "click" });
  }
  h.el("b-app-id").value = "..\\outside";
  h.el("b-copy-prompt-btn").dispatchEvent({ type: "click" });
  h.el("b-app-id").value = "wrapper";
  h.recipeBtn("wrap-github").dispatchEvent({ type: "click" });
  for (const slug of ["../repo", "./repo", "owner/..", "owner/%2e%2e"]) {
    h.el("b-upstream").value = slug;
    h.el("b-upstream").dispatchEvent({ type: "input" });
    assert.equal(JSON.parse(h.el("b-manifest-preview").textContent).source.kind, "local");
    h.el("b-copy-prompt-btn").dispatchEvent({ type: "click" });
  }
  assert.equal(copied.length, 0);
  h.el("b-upstream").value = "owner/.github";
  h.el("b-copy-prompt-btn").dispatchEvent({ type: "click" });
  assert.match(copied[0], /apps\/wrapper/);
});

test("GitHub clone URLs with trailing slashes match bookmarks and populate wrapper slugs", () => {
  const h = createHarness();
  h.initSession({ initialState: { bookmarks: [
    { repo: "https://github.com/Aivrar/rocko-daw.git/", kind: "wrap-candidate" },
  ] } });
  h.el("catalog-search").value = "  ROCKO-DAW ";
  h.el("catalog-search").dispatchEvent({ type: "input" });
  assert.equal(h.el("catalog-grid").children[0].children[1].children[1].disabled, true);
  h.el("bookmarks-list").children[0].children[1].children[0].dispatchEvent({ type: "click" });
  assert.equal(h.el("b-upstream").value, "Aivrar/rocko-daw");
});

test("all category filters and install prompts work without clipboard access", () => {
  const h = createHarness();
  h.initSession();
  const ids = new Set();
  for (const [index, count] of [22, 8, 3, 2, 6, 3].entries()) {
    h.el("catalog-categories").children[index].dispatchEvent({ type: "click" });
    const cards = h.el("catalog-grid").children;
    assert.equal(cards.length, count);
    if (!index) continue;
    for (const card of cards) {
      card.children[1].children[0].dispatchEvent({ type: "click" });
      const prompt = h.el("catalog-status-line").textContent;
      const id = prompt.match(/\((rocko-[a-z0-9-]+), v/)[1];
      assert.ok(prompt.includes("https://github.com/aivrar/" + id + ".\n"));
      ids.add(id);
    }
  }
  assert.equal(ids.size, 22);
});

test("skills import survives clipboard denial and malformed activity", async () => {
  const h = createHarness({ writeText: async () => { throw new Error("denied"); } });
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge", version: 1, type: "host.init", app_id: MANIFEST.app_id,
    session_nonce: "test", recent_activity: [null, { tool: "state.get" }],
  });
  assert.equal(h.el("activity-list").children.length, 1);
  h.el("btn-copy-ops-skills").dispatchEvent({ type: "click" });
  await new Promise(setImmediate);
  const repo = "aivrar/rocko-ops-efficiency-skills";
  assert.ok(h.el("catalog-status-line").textContent.includes("https://github.com/" + repo));
  h.el("btn-bookmark-ops-skills").dispatchEvent({ type: "click" });
  assert.equal(h.invokedMessages()[0].arguments.bookmarks[0].repo, repo);
  h.assertAllSavedPayloadsMatchSchema();
});

test("Official 22-app catalog versions match exact v1.4.0 fleet release map and valid semver", () => {
  const expected = {
    "rocko-3d-studio": "0.5.0",
    "rocko-api-studio": "0.1.2",
    "rocko-app-manager": "1.4.0",
    "rocko-board-studio": "0.1.2",
    "rocko-cad-studio": "0.3.6",
    "rocko-code-ide": "0.1.7",
    "rocko-command-center": "0.1.2",
    "rocko-data-studio": "0.1.2",
    "rocko-daw": "2.2.0",
    "rocko-deck-studio": "0.1.2",
    "rocko-flow-studio": "0.1.2",
    "rocko-game-studio": "0.4.0",
    "rocko-image-studio": "0.1.2",
    "rocko-lora-studio": "0.3.2",
    "rocko-model-arena": "0.2.2",
    "rocko-motion-studio": "0.4.0",
    "rocko-research-studio": "0.1.2",
    "rocko-talking-studio": "0.3.5",
    "rocko-torrent": "0.1.8",
    "rocko-train-studio": "0.2.7",
    "rocko-video-studio": "0.1.2",
    "rocko-web-studio": "0.1.2",
  };
  const semverRe = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
  const h = createHarness();
  h.initSession();
  const seen = new Map();
  for (const card of h.el("catalog-grid").children) {
    card.children[1].children[0].dispatchEvent({ type: "click" });
    const prompt = h.el("catalog-status-line").textContent;
    const m = prompt.match(/\((rocko-[a-z0-9-]+), v([0-9]+\.[0-9]+\.[0-9]+)\)/);
    assert.ok(m, `Expected app id & version in prompt: ${prompt}`);
    assert.match(m[2], semverRe, `Invalid semver for ${m[1]}: ${m[2]}`);
    seen.set(m[1], m[2]);
  }
  assert.equal(seen.size, 22);
  for (const [id, ver] of Object.entries(expected)) {
    assert.equal(seen.get(id), ver, `Version mismatch for ${id}`);
  }
});

test("Catalog, UI, and docs contain zero removed third-party indie repo names and obey strict CSP", () => {
  const forbiddenIndieRepos = [
    "raea",
    "ashen",
    "ashen-engine",
    "raysynapse",
    "openmontage",
    "bloodshot",
    "gelatin",
    "rigby2d",
    "overtone",
    "songeval",
    "fakerybakery",
  ];
  const h = createHarness();
  h.initSession();
  const cardTexts = h.el("catalog-grid").children.map((card) => {
    const collect = (node) =>
      (node.textContent || "") + " " + (node.children || []).map(collect).join(" ");
    return collect(card);
  });
  const catalogSection = APP_JS.slice(APP_JS.indexOf("const OFFICIAL_APPS"), APP_JS.indexOf("const OFFICIAL_OPS_SKILLS_PACK"));
  const targets = [
    ["rendered catalog cards", cardTexts.join("\n")],
    ["ui/app.js OFFICIAL_APPS", catalogSection],
    ["ui/index.html", INDEX_HTML],
    ["README.md", README_MD],
    ["docs/SKILL.md", SKILL_MD],
  ];
  for (const [label, text] of targets) {
    const lower = text.toLowerCase();
    for (const term of forbiddenIndieRepos) {
      assert.equal(lower.includes(term), false, `Removed indie repo "${term}" found in ${label}`);
    }
  }

  // Verify strict CSP & zero external CDN URLs in ui/index.html
  assert.match(INDEX_HTML, /http-equiv="Content-Security-Policy"/i);
  assert.doesNotMatch(INDEX_HTML, /<style\b/i);
  assert.doesNotMatch(INDEX_HTML, /\bstyle\s*=/i);
  assert.doesNotMatch(INDEX_HTML, /\bon[a-z]+\s*=/i);
  assert.doesNotMatch(INDEX_HTML, /<(?:script|link)\b[^>]+https?:\/\//i);
  assert.equal(APP_JS.includes("innerHTML"), false);
  assert.equal(APP_JS.includes("outerHTML"), false);
  assert.doesNotMatch(README_MD, /\bwave\s+\d+\b|\bwave\s+[abc]\b/i);
  assert.doesNotMatch(README_MD, /dual-gpu/i);
  assert.doesNotMatch(INDEX_HTML, /dual-gpu/i);
  assert.doesNotMatch(SKILL_MD, /dual-gpu/i);
});

test("host.state.changed live-sync respects document.hasFocus(), non-sticky controls, and coalesced read-only pendingSync", () => {
  const h = createHarness();
  const nonce = h.initSession({
    revision: 1,
    initialState: {
      pinned_apps: ["rocko-app-manager"],
      bookmarks: [],
      blueprints: [],
      workspace_note: "Initial note",
    },
  });

  const noteInput = h.el("note-input");
  const kindInput = h.el("kind-input");
  const catalogSearch = h.el("catalog-search");
  const isolateCb = h.el("b-isolate");

  // 1) Active typing in noteInput while focused keeps unsaved user draft, while pins sync live with 0 extra invokes.
  h.document.activeElement = noteInput;
  h.setWindowFocus(true);
  noteInput.value = "Drafting live";
  noteInput.dispatchEvent({ type: "input" });

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 2,
    state: {
      pinned_apps: ["rocko-app-manager", "rocko-3d-studio"],
      bookmarks: [],
      blueprints: [],
      workspace_note: "Updated by Rocko",
    },
    actor: { label: "Rocko" },
  });
  assert.equal(noteInput.value, "Drafting live", "Active typing in focused noteInput must not be wiped");
  assert.equal(h.el("pins-list").children.length, 2, "Pins still update live");
  assert.equal(h.invokedMessages().length, 0, "Inline host.state.changed must not trigger extra invoke loop");

  // 2a) Unsaved dirty draft MUST survive even when iframe loses focus (user clicked into Agent Rocko chat).
  h.setWindowFocus(false);
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 3,
    state: {
      pinned_apps: ["rocko-app-manager", "rocko-3d-studio"],
      bookmarks: [],
      blueprints: [],
      workspace_note: "Updated while draft is dirty",
    },
    actor: { label: "Rocko" },
  });
  assert.equal(noteInput.value, "Drafting live", "Unsaved dirty note draft must survive iframe blur");

  // 2b) Once note is reverted to clean (matching saved note), sticky focus on noteInput while iframe is unfocused allows live sync!
  noteInput.value = "Updated while draft is dirty";
  noteInput.dispatchEvent({ type: "input" });
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 4,
    state: {
      pinned_apps: ["rocko-app-manager", "rocko-3d-studio"],
      bookmarks: [],
      blueprints: [],
      workspace_note: "Synced while iframe unfocused",
    },
    actor: { label: "Rocko" },
  });
  assert.equal(noteInput.value, "Synced while iframe unfocused");

  // 3) Focus on <select>, checkbox, or search input is non-sticky and never blocks note/state sync.
  h.setWindowFocus(true);
  for (const [idx, ctrl] of [kindInput, isolateCb, catalogSearch].entries()) {
    h.document.activeElement = ctrl;
    const rev = 5 + idx;
    h.dispatchHostMessage({
      protocol: "rocko-app-bridge",
      version: 1,
      type: "host.state.changed",
      app_id: "rocko-app-manager",
      session_nonce: nonce,
      state_revision: rev,
      state: {
        pinned_apps: ["rocko-app-manager"],
        bookmarks: [],
        blueprints: [],
        workspace_note: `Synced with control ${idx}`,
      },
      actor: { label: "Rocko" },
    });
    assert.equal(noteInput.value, `Synced with control ${idx}`);
  }
  assert.equal(h.invokedMessages().length, 0, "No read-only refresh loops when state is inline");

  // 4) Lightweight host.state.changed without inline state coalesces burst via pendingSync into bounded get_workspace_state calls.
  h.document.activeElement = null;
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 10,
    actor: { label: "Rocko" },
  });
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 11,
    actor: { label: "Rocko" },
  });
  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.state.changed",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    state_revision: 12,
    actor: { label: "Rocko" },
  });
  // Only ONE read-only get_workspace_state is in flight; bursts are coalesced in pendingSync!
  assert.equal(h.invokedMessages().length, 1);
  const sync1 = h.invokedMessages()[0];
  assert.equal(sync1.tool, "get_workspace_state");

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: sync1.request_id,
    ok: true,
    state_revision: 12,
    result: { pinned_apps: ["rocko-daw"], bookmarks: [], blueprints: [], workspace_note: "Coalesced 1" },
  });
  // Exactly ONE trailing coalesced sync dispatches for the buffered events, then stops cleanly!
  assert.equal(h.invokedMessages().length, 2);
  const sync2 = h.invokedMessages()[1];
  assert.equal(sync2.tool, "get_workspace_state");

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: sync2.request_id,
    ok: true,
    state_revision: 12,
    result: { pinned_apps: ["rocko-daw"], bookmarks: [], blueprints: [], workspace_note: "Coalesced final" },
  });
  assert.equal(h.invokedMessages().length, 2, "Must stop after coalesced trailing sync (zero infinite loops)");
  assert.equal(noteInput.value, "Coalesced final");
});

test("Wave 10 W10-B #2: switching creative-shared -> custom-python and blank-ui clears components and component.use cleanly", () => {
  const h = createHarness();
  const bComponentsBox = h.el("b-components");
  const bPermsBox = h.el("b-perms");
  const bIsolate = h.el("b-isolate");
  const bIssues = h.el("b-issues");
  const bManifestPreview = h.el("b-manifest-preview");

  h.recipeBtn("creative-shared").dispatchEvent({ type: "click" });
  assert.equal(issueTexts(bIssues).length, 0);
  const checkedBefore = bComponentsBox.querySelectorAll('input[type="checkbox"]:checked').map((c) => c.value);
  assert.deepEqual(checkedBefore, ["tts.core"]);

  h.recipeBtn("custom-python").dispatchEvent({ type: "click" });
  assert.equal(issueTexts(bIssues).length, 0, `Unexpected issues: ${issueTexts(bIssues).join("; ")}`);
  assert.equal(bIsolate.checked, true);
  assert.deepEqual(
    bComponentsBox.querySelectorAll('input[type="checkbox"]:checked').map((c) => c.value),
    []
  );
  const customManifest = JSON.parse(bManifestPreview.textContent);
  assert.equal(customManifest.tier, 2);
  assert.equal(customManifest.isolate_from_shared, true);
  assert.deepEqual(customManifest.uses_rocko_components, []);
  assert.equal(customManifest.permissions.includes("component.use"), false);

  h.recipeBtn("creative-shared").dispatchEvent({ type: "click" });
  assert.equal(
    bPermsBox.querySelectorAll('input[type="checkbox"]:checked').some((c) => c.value === "component.use"),
    true
  );
  h.recipeBtn("blank-ui").dispatchEvent({ type: "click" });
  assert.equal(issueTexts(bIssues).length, 0);
  assert.deepEqual(
    bComponentsBox.querySelectorAll('input[type="checkbox"]:checked').map((c) => c.value),
    []
  );
  assert.equal(
    bPermsBox.querySelectorAll('input[type="checkbox"]:checked').some((c) => c.value === "component.use"),
    false
  );
  const blankManifest = JSON.parse(bManifestPreview.textContent);
  assert.equal(blankManifest.tier, 0);
  assert.equal(blankManifest.permissions.includes("component.use"), false);
});

test("Wave 10 Opus R1-P2-#8: postMessage enforces 256 KiB ceiling and timeout clears wedged activeRequestId", () => {
  const scheduled = [];
  let timerSeq = 0;
  const fakeTimers = {
    setTimeout(fn, ms) {
      timerSeq += 1;
      const entry = { id: timerSeq, fn, ms, cleared: false };
      scheduled.push(entry);
      return entry;
    },
    clearTimeout(entry) {
      if (entry) entry.cleared = true;
    },
  };

  const hugeBlueprints = Array.from({ length: 24 }, (_, i) => ({
    app_id: `big-${i}`,
    name: `Big Blueprint ${i}`,
    recipe: "blank-ui",
    tier: 0,
    manifest_json: "x".repeat(12000),
  }));
  const hBig = createHarness(undefined, fakeTimers);
  hBig.initSession({
    revision: 1,
    initialState: { pinned_apps: ["rocko-app-manager"], bookmarks: [], blueprints: hugeBlueprints, workspace_note: "" },
  });
  hBig.el("note-input").value = "Trigger oversized save";
  hBig.el("save-note-btn").dispatchEvent({ type: "click" });
  assert.equal(hBig.invokedMessages().length, 0, "Payload > 256 KiB must not be posted");
  assert.match(hBig.el("status-line").textContent, /256 KiB|262144/);

  const h = createHarness(undefined, fakeTimers);
  const nonce = h.initSession({
    revision: 3,
    initialState: { pinned_apps: ["rocko-app-manager"], bookmarks: [], blueprints: [], workspace_note: "" },
  });
  h.el("pin-input").value = "rocko-daw";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  assert.equal(h.invokedMessages().length, 1);
  const stalledReq = h.invokedMessages()[0];

  h.el("pin-input").value = "rocko-3d-studio";
  h.el("pin-form").dispatchEvent({ type: "submit" });
  assert.equal(h.invokedMessages().length, 1, "Second mutation waits while first is in flight");

  const invokeTimer = scheduled.find((t) => !t.cleared && t.ms >= 10000);
  assert.ok(invokeTimer, "Expected safety timeout timer to be scheduled");
  invokeTimer.fired = true;
  invokeTimer.fn();

  assert.equal(h.invokedMessages().length, 2, "Queued mutation dispatches after timeout clears activeRequestId");
  const retryReq = h.invokedMessages()[1];
  assert.notEqual(retryReq.request_id, stalledReq.request_id);

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: stalledReq.request_id,
    ok: true,
    state_revision: 99,
    result: { pinned_apps: ["stale"] },
  });
  assert.notEqual(h.el("codrive-pill").textContent, "You · rev 99");

  h.dispatchHostMessage({
    protocol: "rocko-app-bridge",
    version: 1,
    type: "host.invoke.result",
    app_id: "rocko-app-manager",
    session_nonce: nonce,
    request_id: retryReq.request_id,
    ok: true,
    state_revision: 4,
    result: retryReq.arguments,
  });
  assert.match(h.el("status-line").textContent, /Saved \(rev 4\)/);
  assert.equal(scheduled.filter((t) => !t.cleared && !t.fired).length, 0);
});
