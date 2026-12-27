// ==UserScript==
// @name         angeliclink translate zhcn
// @name:zh-CN   天使链接简体中文汉化
// @name:zh-TW   天使鏈接簡體中文漢化
// @namespace    http://tampermonkey.net/
// @version      2.1.7
// @description  DMM Game エンジェリックリンク (天使链接) 汉化脚本
// @description:zh-CN DMM Game エンジェリックリンク (天使链接) 汉化脚本
// @description:zh-TW DMM Game エンジェリックリンク (天使鏈接) 漢化腳本
// @author       mrrockist
// @match        https://ancl.jp/game/pc/start/*
// @icon         https://p.dmm.com/p/general/favicon.ico
// @grant        GM_listValues
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_info
// @grant        unsafeWindow
// @run-at       document-start
// @license      MIT
// @homepageURL  https://github.com/mrrockist/angeliclink_zh_cn
// @supportURL   https://github.com/mrrockist/angeliclink_zh_cn/issues
// @downloadURL  https://raw.githubusercontent.com/mrrockist/angeliclink_zh_cn/main/angeliclink.user.js
// @updateURL    https://raw.githubusercontent.com/mrrockist/angeliclink_zh_cn/main/angeliclink.user.js
// ==/UserScript==

(() => {
  // client/src/config.mjs
  var VERSION = "2.1.7";
  var API_URL = "https://angel-link-api.mrrockist.workers.dev";
  var UPLOAD_PROTOCOL = 4;
  var ORIGIN = "https://ancl.jp";
  var PREFIX = "angel_link_v2_";
  var MSGPACK_RESOURCES = /* @__PURE__ */ new Set([
    "chara",
    "items",
    "enemy_section",
    "battle_main",
    "battle_daily",
    "battle_event",
    "battle_limited",
    "battle_knockout",
    "battle_weekly",
    "gacha",
    "goods",
    "exchange",
    "story",
    "mission",
    "event",
    "harvest",
    "fanclub",
    "battle_fanclub",
    "notice",
    "radio",
    "campaign",
    "breed_monster",
    "breed_season"
  ]);
  var networkBlacklistUrls = ["img/under_game", "angel-link-api"];
  var gameWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : globalThis;
  var nativeParse = gameWindow.JSON.parse.bind(gameWindow.JSON);
  var japanese = (s) => typeof s === "string" && /[\u3040-\u30ff\u3400-\u9fff]/.test(s);

  // client/src/storage.mjs
  var IDB_NAME = "angel_link_v2_cache";
  var IDB_STORE = "kv";
  var IDB_DICT_KEY = "local_dict";
  var LEGACY_GM_KEYS = [
    "angel_link_v2_local_dict",
    "angel_link_local_dict",
    "angel_link_v2_last_sync",
    "angel_link_v2_submitted",
    "angel_link_v2_source_queue",
    "angel_link_v2_unverified",
    "angel_link_v2_story_urls_pending",
    "angel_link_v2_story_urls_sent",
    "angel_link_v2_catalog_synced",
    "angel_link_v2_story_harvest_enabled",
    "angel_link_v2_story_harvest_refused_until",
    "angel_link_v2_hide_floating_badge",
    "angel_link_v2_bootstrapped",
    "angel_link_v2_gm_bloat_purged",
    "angel_link_last_sync",
    "angel_link_submitted",
    "angel_link_unverified",
    "angel_link_update_notice_ver"
  ];
  var memStore = /* @__PURE__ */ new Map();
  var dbPromise = null;
  function purgeLegacyGmStorage() {
    if (typeof GM_deleteValue !== "function") return 0;
    let removed = 0;
    if (typeof GM_listValues === "function") {
      let keys = null;
      try {
        keys = GM_listValues();
      } catch {
        keys = null;
      }
      if (Array.isArray(keys)) {
        const ordered = [...keys].sort((a, b) => (/local_dict/.test(String(b)) ? 1 : 0) - (/local_dict/.test(String(a)) ? 1 : 0));
        for (const k of ordered) {
          try {
            GM_deleteValue(k);
            removed++;
          } catch {
          }
        }
        return removed;
      }
    }
    if (get("gm_legacy_purged", false)) return 0;
    for (const k of LEGACY_GM_KEYS) {
      try {
        GM_deleteValue(k);
        removed++;
      } catch {
      }
    }
    set("gm_legacy_purged", true);
    return removed;
  }
  function pageStorage() {
    try {
      return gameWindow.localStorage || null;
    } catch {
      return null;
    }
  }
  function get(key, fallback) {
    const full = PREFIX + key;
    const store = pageStorage();
    if (store) {
      try {
        const raw = store.getItem(full);
        if (raw !== null && raw !== void 0) return nativeParse(raw);
      } catch {
      }
    }
    return memStore.has(full) ? memStore.get(full) : fallback;
  }
  function set(key, value) {
    const full = PREFIX + key;
    memStore.set(full, value);
    const store = pageStorage();
    if (store) {
      try {
        store.setItem(full, JSON.stringify(value));
      } catch {
      }
    }
  }
  function openDb() {
    const idb = gameWindow.indexedDB;
    if (!idb || typeof idb.open !== "function") return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = idb.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          try {
            const db = req.result;
            if (db && !db.objectStoreNames?.contains?.(IDB_STORE)) db.createObjectStore(IDB_STORE);
          } catch {
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (db) db.onversionchange = () => {
            try {
              db.close();
            } catch {
            }
            dbPromise = null;
          };
          resolve(db || null);
        };
        req.onerror = () => {
          dbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          dbPromise = null;
          resolve(null);
        };
      } catch {
        dbPromise = null;
        resolve(null);
      }
    });
    return dbPromise;
  }
  function idbReadDict() {
    return openDb().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readonly");
          const req = tx.objectStore(IDB_STORE).get(IDB_DICT_KEY);
          req.onsuccess = () => {
            const val = req.result;
            if (typeof val === "string") {
              try {
                const parsed = nativeParse(val);
                resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null);
              } catch {
                resolve(null);
              }
            } else if (val && typeof val === "object" && !Array.isArray(val)) {
              resolve(val);
            } else resolve(null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    });
  }
  function saveDict(dict) {
    let serialized;
    try {
      serialized = JSON.stringify(dict);
    } catch {
      return Promise.resolve(false);
    }
    return openDb().then((db) => {
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readwrite");
          let settled = false;
          const done = (ok) => {
            if (!settled) {
              settled = true;
              resolve(ok);
            }
          };
          tx.oncomplete = () => done(true);
          tx.onerror = () => done(false);
          tx.onabort = () => done(false);
          const req = tx.objectStore(IDB_STORE).put(serialized, IDB_DICT_KEY);
          if (req) req.onerror = () => done(false);
        } catch {
          resolve(false);
        }
      });
    });
  }
  function dictionary() {
    return /* @__PURE__ */ Object.create(null);
  }
  async function hydrateDict(dict, onLoaded) {
    const stored = await idbReadDict();
    if (stored && Object.keys(stored).length) {
      for (const k of Object.keys(dict)) delete dict[k];
      Object.assign(dict, stored);
      onLoaded?.(dict);
    }
    return dict;
  }

  // client/src/matcher.mjs
  var normalize = (s) => s.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[ \t\u00a0\u3000]+$/gm, "");
  var variant = (s) => normalize(s).replace(/^[ \u3000\u00a0]+/gm, "").replace(/[ \u00a0\u3000]+/g, " ").replace(/[~〜]/g, "～").replace(/\?/g, "？").replace(/!/g, "！").replace(/：/g, ":");
  var tag = /(<\/?(?:color|c|b|i|u|size|outline|br)(?:[=\s][^<>]*)?\/?>)/ig;
  var NUMERIC_TEMPLATE = /^(?:(?:(?:残り)?\$\d+(?:章|位|話|话|日目|日前|時間前|月前|ターン(?:まで|経過後)?|回合|回|個|件|人|体|枚|本)(?:～\$\d+(?:位|話|话|日目|日前|時間前|月前|日|回))?)+|[^\s]+レジスト\$\d+%)$/;
  var NUMERIC_CAPTURE = "([+\\-−]?[0-9０-９][0-9０-９,]*(?:\\.[0-9０-９]+)?)";
  var TARGET_CAT_SRC = "(?:物理敵|魔法敵|物理味方|魔法味方|[日月火水木金土]属性(?:敵|味方)|敵|味方|自分|なし)";
  var RE_EFF_COND = /^([日月火水木金土])属性の(敵|味方)が(\d+)体(以上|以下)?いる時(?:\s+|$)/;
  var RE_TRAIT_TURN = /^(戦闘開始時から)(\d+)(ターン後?)(?:\s+|$)/;
  var RE_TRAIT_HP = /^(自分のHPが|対象の敵の残HPが)(\d+)(%(?:以下|以上))(?:\s+|$)/;
  var RE_TRAIT_FIXED = /^(オーバーキル追撃時|[1-6]枠目配置時)(?:\s+|$)/;
  var RE_TARGET_POS = new RegExp(`^(${TARGET_CAT_SRC}):(\\d+(?:/\\d+)*)$`);
  var RE_TARGET_ALL = new RegExp(`^(${TARGET_CAT_SRC})(?: (.+?))? 全体$`);
  var RE_TARGET_CNT = new RegExp(`^(${TARGET_CAT_SRC}) (.*?)(\\d+)体$`);
  var RE_TARGET_ONLY = new RegExp(`^${TARGET_CAT_SRC}$`);
  function template(key, cn) {
    const groups = /* @__PURE__ */ new Map();
    const capture = NUMERIC_TEMPLATE.test(key) ? NUMERIC_CAPTURE : "([\\s\\S]+?)";
    const pattern = key.split(/(\$\d+)/g).map((part) => {
      if (!/^\$\d+$/.test(part)) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (groups.has(part)) return "(?:\\" + groups.get(part) + ")";
      groups.set(part, groups.size + 1);
      return capture;
    }).join("");
    return { regex: new RegExp("^" + pattern + "$"), groups, cn };
  }
  function createMatcher(initial) {
    const variants = /* @__PURE__ */ new Map(), values = /* @__PURE__ */ new Set(), templates = [], cache = /* @__PURE__ */ new Map();
    let dict, count;
    function reset(next) {
      dict = next;
      count = 0;
      variants.clear();
      values.clear();
      templates.length = 0;
      cache.clear();
      for (const [jp, cn] of Object.entries(dict)) {
        if (typeof cn !== "string" || !cn.trim()) continue;
        count++;
        const k = variant(jp);
        values.add(cn);
        variants.set(k, variants.has(k) && variants.get(k) !== cn ? null : cn);
        if (/\$\d+/.test(k)) templates.push(template(k, cn));
      }
    }
    reset(initial);
    function direct(s) {
      if (Object.hasOwn(dict, s) && dict[s]) return dict[s];
      return variants.get(variant(s)) ?? void 0;
    }
    function matchTemplate(key) {
      let resolved;
      for (const { regex, groups, cn } of templates) {
        const match = regex.exec(key);
        if (!match) continue;
        const result = cn.replace(/\$\d+/g, (id) => {
          const raw = match[groups.get(id)];
          if (raw === void 0) return id;
          const hit = direct(raw);
          if (hit !== void 0) return hit;
          if (/^(?:[A-C1-9]\s*か\s*)+[A-C1-9]$/.test(raw.trim())) return raw.replace(/\s*か\s*/g, " 或 ");
          return raw;
        });
        if (resolved !== void 0 && resolved !== result) return;
        resolved = result;
      }
      return resolved;
    }
    function resolve(s) {
      const hit = direct(s);
      if (hit !== void 0) return hit;
      const key = variant(s);
      let m = key.match(/^((?:\d{4}\/)?(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01]) (?:[01]?\d|2[0-3]):[0-5]\d)\s*まで$/);
      if (m) return "截至" + m[1];
      m = key.match(/^((?:ROUND\d+|FINAL)?)【(先攻|後攻)・(オープン|クローズ)・(Pt\s*x\s*\d+)】$/i);
      if (m) return `${m[1]}【${direct(m[2]) ?? m[2]}・${direct(m[3]) ?? m[3]}・${m[4]}】`;
      const resolved = matchTemplate(key);
      if (resolved !== void 0) return resolved;
      const skillDetail = translateSkillDetail(key);
      if (skillDetail !== void 0) return skillDetail;
      m = key.match(/^([+\-−]?\d[\d,]*(?:\.\d+)?)(\D.*)$/);
      if (m) for (const n of ["0", "1"]) {
        const translated = direct(n + m[2]) ?? direct(n + m[2].trimStart());
        if (translated && /\d/.test(translated)) return translated.replace(/[+\-−]?\d[\d,]*(?:\.\d+)?/, m[1]);
      }
      m = normalize(s).match(/^(.+?)(\s*(?:[xｘ×]|[:：])?\s*[+\-−]?\d[\d,]*(?:\.\d+)?%?)$/i);
      if (m) {
        const base = direct(m[1]) ?? (values.has(m[1]) ? m[1] : void 0);
        if (base) return base + m[2];
        const sep = m[2].match(/^(\s*[:：])(\s*[+\-−]?\d[\d,]*(?:\.\d+)?%?)$/);
        if (sep) {
          const baseSep = direct(m[1] + sep[1]);
          if (baseSep) return baseSep + sep[2];
        }
        for (const n of ["0", "1"]) {
          const cn = direct(m[1] + m[2].replace(/\d[\d,]*(?:\.\d+)?/, n));
          if (cn && /\d/.test(cn)) return cn.replace(/\d[\d,]*(?:\.\d+)?/, m[2].match(/\d[\d,]*(?:\.\d+)?/)[0]);
        }
      }
      m = key.match(/^(.+?)(の聖|の)$/);
      if (m) {
        const base = direct(m[1]) ?? (values.has(m[1]) ? m[1] : void 0);
        if (base) return base + (m[2] === "の聖" ? "圣典" : "的");
      }
    }
    function translateSkillDetail(key) {
      let m = key.match(/^(.+?)(\s*:\s*[+\-−]?\d[\d,]*(?:\.\d+)?%\([+\-−]?\d[\d,]*(?:\.\d+)?\))$/);
      if (m) {
        const base = direct(m[1]);
        if (base) return base + m[2];
      }
      m = key.match(/^(.+?)\s+耐久値(\d[\d,]*)$/);
      if (m) {
        const base = direct(m[1]);
        if (base) return `${base} 耐久值${m[2]}`;
      }
      m = key.match(/^(.+?)\s+(物理|魔法)\s+(\d[\d,]*)$/);
      if (m) {
        const base = direct(m[1]);
        if (base) return `${base} ${direct(m[2]) ?? m[2]} ${m[3]}`;
      }
      let rest = key;
      const prefixes = [];
      m = rest.match(RE_EFF_COND);
      if (m) {
        prefixes.push(`${m[1]}属性${m[2] === "敵" ? "敌方" : "我方"}${m[3]}名${m[4] || ""}时`);
        rest = rest.slice(m[0].length);
      }
      let tm = rest.match(RE_TRAIT_TURN) || rest.match(RE_TRAIT_HP);
      if (tm) {
        const tpl = direct(tm[1] + "$cnt" + tm[3]);
        if (!tpl) return;
        prefixes.push(tpl.replace("$cnt", tm[2]));
        rest = rest.slice(tm[0].length);
      } else if (tm = rest.match(RE_TRAIT_FIXED)) {
        const tr = direct(tm[1]);
        if (!tr) return;
        prefixes.push(tr);
        rest = rest.slice(tm[0].length);
      }
      if (!rest) return prefixes.length ? prefixes.join(" ") : void 0;
      let body;
      if (prefixes.length && rest === "応援効果") {
        body = direct("応援効果");
      } else if (prefixes.length && (m = rest.match(/^残り(\d+)ターン$/))) {
        const tpl = direct("残り$1ターン");
        if (tpl) body = tpl.replace("$1", m[1]);
      } else if (m = rest.match(/^(.+?)(場合に追加効果)$/)) {
        const sub = direct(m[1]), suf = direct(m[2]);
        if (sub && suf) body = sub + suf;
      } else if (m = rest.match(RE_TARGET_POS)) {
        const cat = direct(m[1]);
        if (cat) body = `${cat}:${m[2]}`;
      } else if (m = rest.match(RE_TARGET_ALL)) {
        const cat = direct(m[1]);
        if (cat) {
          if (!m[2]) body = `${cat} 全体`;
          else {
            const prio = direct(m[2]);
            if (prio) body = `${cat} ${prio} 全体`;
          }
        }
      } else if (m = rest.match(RE_TARGET_CNT)) {
        const cat = direct(m[1]);
        if (cat) {
          const rawPrio = m[2].trim();
          if (!rawPrio) body = `${cat} ${m[3]}名`;
          else {
            const prio = direct(rawPrio);
            if (prio) body = `${cat} ${prio}${m[3]}名`;
          }
        }
      } else if (prefixes.length && RE_TARGET_ONLY.test(rest)) {
        body = direct(rest);
      }
      if (!body) return;
      return prefixes.length ? `${prefixes.join(" ")} ${body}` : body;
    }
    function translate(s) {
      if (typeof s !== "string" || !s) return;
      if (cache.has(s)) return cache.get(s);
      let result = direct(s), hasRichTag = false;
      if (result === void 0 && s.includes("<")) {
        result = matchTemplate(variant(s));
        if (result === void 0) {
          const parts = s.split(tag);
          if (parts.length > 1) {
            hasRichTag = true;
            const rendered = parts.map((part, i) => i % 2 || !part.trim() ? part : translate(part) ?? part).join("");
            if (rendered !== s) result = rendered;
          }
        }
      }
      if (result === void 0 && !hasRichTag) result = resolve(s);
      if (result === void 0 && s.includes("\n")) {
        const lines = normalize(s).split("\n").map((line) => !line.trim() ? line : resolve(line) ?? (!japanese(line) || values.has(line) ? line : void 0));
        if (lines.every((line) => line !== void 0)) result = lines.join("\n");
      }
      if (cache.size >= 4e3) cache.clear();
      cache.set(s, result);
      return result;
    }
    return { translate, reset, isTranslated: (s) => values.has(s), size: () => count };
  }

  // angel-link-api/src/source-upload.mjs
  function validSourcePath(path) {
    return Array.isArray(path) && path.length > 0 && path.length <= 51 && path.every((part) => typeof part === "string" ? part.length > 0 && part.length <= 128 : Number.isSafeInteger(part) && part >= 0);
  }
  function isDynamicIdentityPath(path) {
    const names = path.filter((part) => typeof part === "string").map((part) => part.replace(/[_\-\s]/g, "").toLowerCase());
    const leaf = names.at(-1) || "";
    if (/^(nickname|username|playername|friendname|ownername|guildname|clubname|deckname)$/.test(leaf)) return true;
    return /^(name|displayname)$/.test(leaf) && names.slice(0, -1).some((name) => /^(player|user|friend|owner|guild|club|opponent|ranking|leaderboard|profile)(s|list|data|info)?$/.test(name));
  }

  // client/src/sync.mjs
  var EXCLUDED_PATH_KEY = /voice|asmr|under_game|kana|yomi|ruby|sort|bgm|^(?:cv_name|illust)$|[\0?#\\]/i;
  function validQueuedEntry(e) {
    if (!e || typeof e.text !== "string" || !e.text.trim() || e.text.includes("\0") || e.text.length > 2e3) return false;
    const s = e.source;
    if (!s || s.kind === "story") return false;
    const p = s.path;
    if (!validSourcePath(p) || isDynamicIdentityPath(p) || /^(?:opponent|rival|account)[_-]?name$/i.test(String(p.at(-1)))) return false;
    return !p.some((k) => EXCLUDED_PATH_KEY.test(String(k)));
  }
  async function request(path, body, legacy = false) {
    const res = await gameWindow.fetch(API_URL + (legacy ? "/api/" : "/api/v2/") + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    if (!res.ok) throw Object.assign(Error("HTTP " + res.status), { status: res.status });
    return typeof res.text === "function" ? nativeParse(await res.text()) : res.json();
  }
  function createNotifier() {
    const queue = [];
    let capsule, playing = false, mounted = false;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    function mount() {
      if (mounted || !gameWindow.document?.body) return false;
      mounted = true;
      capsule = gameWindow.document.createElement("div");
      capsule.style.cssText = 'position:fixed;top:15px;left:15px;z-index:999999;background:rgba(0,0,0,0.85);padding:8px 16px;border-radius:6px;color:#fff;font-family:"FZZhengHei_Web","Microsoft YaHei UI","PingFang SC",system-ui,sans-serif;font-size:13px;font-weight:bold;pointer-events:none;transition:opacity 0.4s ease,transform 0.4s ease;user-select:none;box-shadow:0 4px 12px rgba(0,0,0,0.4);opacity:0;transform:translateX(-20px);border-left:4px solid transparent';
      gameWindow.document.body.appendChild(capsule);
      drain();
      return true;
    }
    async function drain() {
      if (playing || !capsule) return;
      playing = true;
      try {
        while (queue.length) {
          const m = queue.shift();
          capsule.textContent = m.text;
          capsule.style.borderLeftColor = m.color || "#fff";
          capsule.style.opacity = "1";
          capsule.style.transform = "translateX(0)";
          await sleep(m.duration);
          capsule.style.opacity = "0";
          capsule.style.transform = "translateX(10px)";
          await sleep(400);
          capsule.style.transform = "translateX(-20px)";
          await sleep(50);
        }
      } finally {
        playing = false;
      }
    }
    function push(text, color = "#03A9F4", duration = 3e3) {
      if (!text) return;
      queue.push({ text, color, duration });
      if (queue.length > 12) queue.shift();
      if (mount() || capsule) drain();
    }
    if (gameWindow.document?.readyState === "complete" || gameWindow.document?.readyState === "interactive") mount();
    else if (typeof gameWindow.addEventListener === "function") {
      gameWindow.addEventListener("DOMContentLoaded", mount);
      gameWindow.addEventListener("load", mount);
    }
    return { push, mount };
  }
  function createSync(dict, matcher, notify, dictReady = Promise.resolve(dict)) {
    const pushMsg = (text, color, duration) => notify?.push(text, color, duration);
    const submitted = new Set(get("submitted", []).slice(-3e3)), queue = /* @__PURE__ */ new Map();
    const samples = new Map(get("unverified", []).filter((r) => r?.kind !== "local-json").slice(-500).map((r) => [r.text, r]));
    let lastSync = get("last_sync", 0), persistedSync = lastSync, lastDictPersistAt = Date.now(), dirtyDictCount = 0, firstSyncDone = false;
    let syncing = false, uploading = false, timer, sampleTimer, dirty = false, retry = 0, batchCap = 80;
    let syncState = "idle", uploadState = "idle", droppedInvalid = 0;
    async function flushDict(force = false) {
      if (!force && !dirtyDictCount) return false;
      const snapDirty = dirtyDictCount, targetSync = lastSync;
      dirtyDictCount = 0;
      lastDictPersistAt = Date.now();
      const ok = await saveDict(dict);
      if (ok) {
        if (targetSync > persistedSync) {
          persistedSync = targetSync;
          set("last_sync", targetSync);
        }
      } else {
        dirtyDictCount += snapDirty;
      }
      return ok;
    }
    if (typeof gameWindow.addEventListener === "function") {
      gameWindow.addEventListener("pagehide", () => flushDict(false));
      gameWindow.addEventListener("beforeunload", () => flushDict(false));
    }
    const key = ({ text, source: s }) => s.kind === "story" ? JSON.stringify([s.img, s.story_id, s.row, s.field, text]) : JSON.stringify([text, s.resource, s.context?.entity_id, s.path]);
    const persistedQueue = get("source_queue", []);
    let prunedQueue = false;
    for (const e of persistedQueue) {
      if (!validQueuedEntry(e)) {
        prunedQueue = true;
        continue;
      }
      queue.set(key(e), e);
    }
    if (prunedQueue) set("source_queue", [...queue.values()]);
    function sample(text, kind) {
      if (!japanese(text) || text.length > 2e3 || samples.has(text)) return;
      if (samples.size >= 500) samples.delete(samples.keys().next().value);
      samples.set(text, { text, kind });
      if (!sampleTimer) sampleTimer = setTimeout(() => {
        sampleTimer = null;
        set("unverified", [...samples.values()]);
      }, 1200);
    }
    function collect(raw, source) {
      const text = normalize(raw);
      if (!text.trim() || text.includes("\0") || text.length > 2e3) return;
      const e = { text, source }, k = key(e);
      if (!submitted.has(k) && !queue.has(k)) {
        queue.set(k, e);
        dirty = true;
      }
    }
    function schedule(delay) {
      if (queue.size && !timer && !uploading) timer = setTimeout(() => {
        timer = null;
        uploadRawTexts();
      }, delay ?? Math.min(3e5, 3500 * 2 ** retry));
    }
    function persist(delay) {
      if (dirty) {
        set("source_queue", [...queue.values()]);
        dirty = false;
      }
      schedule(delay);
    }
    async function uploadRawTexts(manual = false) {
      if (uploading) return;
      if (!queue.size) {
        if (manual) pushMsg("没有待上传的完整原文", "#03A9F4", 2500);
        return;
      }
      uploading = true;
      let nextDelay;
      const batch = [];
      for (const item of queue) {
        batch.push(item);
        if (batch.length === batchCap) break;
      }
      try {
        const data = await request("upload", { client_version: VERSION, upload_protocol: UPLOAD_PROTOCOL, entries: batch.map(([, e]) => e) });
        if (!data.accepted || data.upload_protocol !== UPLOAD_PROTOCOL || !Array.isArray(data.acknowledged_texts)) throw Error();
        const ack = new Set(data.acknowledged_texts);
        for (const [k, e] of batch) if (ack.has(e.text)) {
          submitted.add(k);
          queue.delete(k);
        }
        if (submitted.size > 3e3) {
          const keep = [...submitted].slice(-3e3);
          submitted.clear();
          for (const k of keep) submitted.add(k);
        }
        dirty = true;
        set("submitted", [...submitted]);
        retry = 0;
        batchCap = 80;
        uploadState = "ok";
        if (queue.size) nextDelay = 300;
        if (data.inserted > 0) pushMsg(`✨ 发现 ${data.inserted} 条新游戏内容，稍后自动翻译`, "#4CAF50", 3500);
        else if (manual) pushMsg("已确认 " + ack.size + " 条原文", "#03A9F4", 2500);
      } catch (err) {
        if (err?.status === 400) {
          if (batch.length > 1) {
            batchCap = Math.max(1, Math.floor(batch.length / 2));
            nextDelay = 150;
          } else {
            queue.delete(batch[0][0]);
            dirty = true;
            droppedInvalid++;
            batchCap = 80;
            nextDelay = 150;
            try {
              console.warn("[AngelicLink] dropped rejected source entry:", batch[0][1]?.source?.resource, batch[0][1]?.source?.path);
            } catch {
            }
          }
          uploadState = "recovering";
        } else {
          retry = Math.min(retry + 1, 8);
          uploadState = "retry";
          if (manual) pushMsg("上传暂未成功，将自动重试", "#FF9800", 3e3);
        }
      } finally {
        uploading = false;
        persist(nextDelay);
      }
    }
    async function syncWithCloud(refresh) {
      if (syncing) return;
      syncing = true;
      try {
        await dictReady;
        if (!Object.keys(dict).length && lastSync > 0) {
          lastSync = 0;
          persistedSync = 0;
        }
        let since = lastSync, cursor = 0, stamp, updated = false, loaded = false, newCount = 0, next = dict;
        do {
          const delta = await request("sync?since=" + since + "&cursor=" + cursor);
          if (delta.need_snapshot) {
            if (loaded) throw Error("snapshot not ready");
            pushMsg("正在获取全量基础汉化包...", "#FF9800", 2e3);
            const snapshot = await request(delta.snapshot_version ? "snapshot?v=" + encodeURIComponent(delta.snapshot_version) : "snapshot");
            if (!snapshot.data || !snapshot._update_time) throw Error();
            next = Object.assign(/* @__PURE__ */ Object.create(null), snapshot.data);
            since = snapshot._update_time;
            cursor = 0;
            loaded = updated = true;
            newCount += Object.keys(snapshot.data).length;
            matcher.reset(next);
            refresh();
            continue;
          }
          if (!delta.data || !delta._update_time) throw Error();
          stamp ??= delta._update_time;
          for (const [jp, cn] of Object.entries(delta.data)) {
            if (next[jp] !== cn) newCount++;
            next[jp] = cn;
            updated = true;
          }
          for (const jp of delta.removed || []) {
            delete next[jp];
            updated = true;
          }
          cursor = delta.next_cursor;
          if (!cursor) break;
        } while (true);
        lastSync = stamp;
        if (updated) {
          dict = next;
          matcher.reset(dict);
          refresh();
          dirtyDictCount += Math.max(1, newCount);
          if (loaded || matcher.size() < 5e3 || dirtyDictCount >= 200 || Date.now() - lastDictPersistAt >= 18e5) await flushDict(true);
        } else if (!dirtyDictCount && lastSync > persistedSync) {
          persistedSync = lastSync;
          set("last_sync", lastSync);
        }
        if (newCount > 0) pushMsg(`✨ 发现 ${newCount} 条新汉化！`, "#4CAF50", 4500);
        else if (!firstSyncDone) pushMsg("您的汉化是最新版", "#03A9F4", 3e3);
        firstSyncDone = true;
        syncState = "ok";
      } catch {
        syncState = "retry";
      } finally {
        syncing = false;
      }
    }
    async function checkVersion() {
      try {
        const manifest2 = await request("client-version?current_version=" + VERSION + "&upload_protocol=" + UPLOAD_PROTOCOL, void 0, true);
        if (manifest2.latest_version?.localeCompare(VERSION, void 0, { numeric: true }) > 0) pushMsg(manifest2.message || "有新版本可用", "#FF9800", 6e3);
      } catch {
      }
    }
    schedule();
    return {
      syncWithCloud,
      checkVersion,
      uploadRawTexts,
      collect,
      sample,
      persist,
      flushDict,
      getUnverified: () => [...samples.values()].map((s) => ({ ...s })),
      stats: () => ({ version: VERSION, dictionary: matcher.size(), pendingSources: queue.size, droppedInvalid, unverified: samples.size, lastSync, syncState, uploadState })
    };
  }

  // client/src/story-url-collector.mjs
  function storyLocation(url) {
    if (url.origin !== ORIGIN || url.username || url.password) return;
    const m = url.pathname.match(/^\/img\/game\/event\/([\w-]+)\/([\w-]+)\.json$/);
    if (m) return { origin: ORIGIN, path: m[0], img: m[1], story_id: m[2] };
  }
  function createStoryCollector(post, notify) {
    const sent = new Set(get("story_urls_sent", [])), ids = /* @__PURE__ */ new Map();
    const queue = new Map(get("story_urls_queue", []).map((r) => [r.path, r]));
    let timer, busy = false, failures = 0;
    function remember(st_id, story_id) {
      if (Number.isSafeInteger(+st_id) && +st_id > 0 && typeof story_id === "string" && /^[\w-]+$/.test(story_id)) ids.set(story_id, +st_id);
    }
    function inspect(info, rows) {
      if (!info || !Array.isArray(rows) || !rows.length || !rows.every((r) => r && typeof r === "object" && !Array.isArray(r))) return;
      let param;
      try {
        const game = gameWindow.cc?.find?.("Canvas")?.getComponent?.("AVTGame") || gameWindow.AVTGame;
        param = game?.getParam?.();
      } catch {
      }
      if (param?.fromAsmr) return;
      const selected = param?.stories?.[param.storyIndex] ?? param?.story ?? param;
      if (!ids.has(info.story_id) && selected && (!param.story_id || param.story_id === info.story_id) && (!selected.img || selected.img === info.img)) {
        remember(selected.st_id, info.story_id);
      }
      const item = { ...info, row_count: rows.length, st_id: ids.get(info.story_id) };
      if (!sent.has(item.path)) {
        queue.set(item.path, item);
        persist();
        schedule();
      }
      return item;
    }
    function enqueue(item, { silent = false } = {}) {
      if (!item || typeof item.path !== "string" || typeof item.img !== "string" || typeof item.story_id !== "string") return false;
      if (item.st_id != null) remember(item.st_id, item.story_id);
      if (sent.has(item.path) || queue.has(item.path)) return false;
      queue.set(item.path, {
        origin: ORIGIN,
        path: item.path,
        img: item.img,
        story_id: item.story_id,
        ...Number.isSafeInteger(+item.st_id) && +item.st_id > 0 ? { st_id: +item.st_id } : {}
      });
      persist();
      if (!silent) schedule();
      return true;
    }
    function persist() {
      set("story_urls_queue", [...queue.values()]);
    }
    function schedule() {
      if (!busy && !timer && queue.size) timer = setTimeout(() => {
        timer = null;
        flush();
      }, Math.min(3e5, 2e3 * 2 ** failures));
    }
    async function flush({ silent = false } = {}) {
      if (busy || !queue.size) return;
      busy = true;
      const urls = [...queue.values()].slice(0, 50);
      try {
        const data = await post("story-urls", { client_version: VERSION, urls });
        if (!data.success || !Array.isArray(data.acknowledged_paths)) throw Error();
        for (const { path } of urls) if (data.acknowledged_paths.includes(path)) {
          sent.add(path);
          queue.delete(path);
        }
        set("story_urls_sent", [...sent]);
        persist();
        failures = 0;
        if (!silent && data.inserted > 0) notify?.push(data.inserted > 1 ? `✨ 发现 ${data.inserted} 话新剧情，稍后自动翻译` : "✨ 发现新剧情，稍后自动翻译", "#4CAF50", 3500);
      } catch {
        failures = Math.min(failures + 1, 8);
      } finally {
        busy = false;
        schedule();
      }
    }
    schedule();
    return { inspect, enqueue, remember, flush, stats: () => ({ sent: [...sent], pending: [...queue.values()].map((r) => ({ ...r })), failures }) };
  }

  // client/src/catalog-sync.mjs
  var CATALOG_RESOURCES = /* @__PURE__ */ new Set(["chara", "story", "event"]);
  var STORY_MODULES = ["chara", "main", "event", "limited"];
  var PROFILE_KEYS = ["size", "birth", "group", "flavor", "height", "weight", "details"];
  function extractCharaDelta(root, knownEntities) {
    const entities = [];
    for (const [cid, c] of Object.entries(root?.chara_data || {})) {
      if (!c || typeof c !== "object" || knownEntities.has(cid)) continue;
      const meta = {};
      for (const k of ["rarity", "ele_type", "dmg_type"]) {
        if (Number.isSafeInteger(c[k])) meta[k] = c[k];
      }
      if (c.profile && typeof c.profile === "object") {
        const profile = {};
        for (const k of PROFILE_KEYS) {
          if (typeof c.profile[k] === "string") profile[k] = c.profile[k];
        }
        meta.profile = profile;
      }
      if (c.skill && typeof c.skill === "object") meta.skill = c.skill;
      entities.push({
        module: "chara",
        entity_id: cid,
        jp_name: typeof c.name === "string" && c.name.trim() ? c.name : cid,
        sort_order: Number.isSafeInteger(c.order) ? c.order : 0,
        meta
      });
    }
    return { entities, episodes: [], event_gates: [] };
  }
  function extractStoryDelta(root, knownEntities, knownEpisodes) {
    const entities = [];
    const episodes = [];
    for (const mod of STORY_MODULES) {
      const data = root?.[mod];
      if (!data || typeof data !== "object") continue;
      const storyMap = data.story && typeof data.story === "object" ? data.story : {};
      const sectionMap = data.section && typeof data.section === "object" ? data.section : {};
      for (const [eid, eps] of Object.entries(storyMap)) {
        if (!Array.isArray(eps)) continue;
        const aliases = /* @__PURE__ */ new Set();
        const evGates = [];
        const seenGate = /* @__PURE__ */ new Set();
        for (const e of eps) {
          if (!e || typeof e !== "object") continue;
          const st_id = Number(e.st_id);
          if (Number.isSafeInteger(st_id) && st_id > 0 && typeof e.img === "string" && e.img && !knownEpisodes.has(st_id)) {
            episodes.push({
              st_id,
              module: mod,
              entity_id: eid,
              img: e.img,
              chapter_label: typeof e.chapter === "string" ? e.chapter : null,
              jp_title: typeof e.name === "string" ? e.name : null,
              adult_type: e.adult_type === 2 ? 2 : 1,
              sort_order: Number.isSafeInteger(e.order) ? e.order : 0
            });
          }
          const gate = e.open && typeof e.open === "object" ? e.open : {};
          if (mod === "main" && eid.startsWith("MS") && Number.isSafeInteger(gate.du_lv)) {
            aliases.add("lv" + gate.du_lv);
          }
          if (mod === "limited" && Number.isSafeInteger(gate.category) && Number.isSafeInteger(gate.du_lv) && Number.isSafeInteger(gate.st_lv)) {
            aliases.add(`c${gate.category}/l${gate.du_lv}-${gate.st_lv}`);
          }
          if (mod === "event" && Number.isSafeInteger(gate.du_lv) && Number.isSafeInteger(gate.category)) {
            const gk = `${gate.du_lv}:${gate.category}`;
            if (!seenGate.has(gk)) {
              seenGate.add(gk);
              evGates.push([gate.du_lv, gate.category]);
            }
          }
        }
        if (mod !== "chara" && !knownEntities.has(`${mod}/${eid}`)) {
          const sec = sectionMap[eid] && typeof sectionMap[eid] === "object" ? sectionMap[eid] : {};
          const meta = {
            chapter: typeof sec.chapter === "string" ? sec.chapter : "",
            aliases: [...aliases].sort()
          };
          if (evGates.length) meta.ev_gates = evGates;
          entities.push({
            module: mod,
            entity_id: eid,
            jp_name: typeof sec.name === "string" && sec.name.trim() ? sec.name : eid,
            sort_order: Number.isSafeInteger(sec.order) ? sec.order : 0,
            meta
          });
        }
      }
    }
    return { entities, episodes, event_gates: [] };
  }
  function extractEventGates(root) {
    const event_gates = [];
    for (const [key, ev] of Object.entries(root || {})) {
      if (!ev || typeof ev !== "object") continue;
      if (Number.isSafeInteger(ev.du_lv) && Number.isSafeInteger(ev.category)) {
        event_gates.push({ key, du_lv: ev.du_lv, category: ev.category });
      }
    }
    return { entities: [], episodes: [], event_gates };
  }
  function createCatalogSync(post) {
    const synced = { ...get("catalog_hashes", {}) || {} };
    const inflight = /* @__PURE__ */ new Map();
    function needs(resource, hash) {
      return CATALOG_RESOURCES.has(resource) && typeof hash === "string" && synced[resource] !== hash;
    }
    function sync(resource, hash, root) {
      if (!needs(resource, hash) || !root || typeof root !== "object") return Promise.resolve();
      const key = `${resource}:${hash}`;
      if (inflight.has(key)) return inflight.get(key);
      const task = (async () => {
        try {
          const probe = await post("catalog-sync", {
            client_version: VERSION,
            upload_protocol: UPLOAD_PROTOCOL,
            resource,
            hash,
            probe: true
          });
          if (!probe || !probe.success) return;
          if (probe.already_synced) {
            synced[resource] = hash;
            set("catalog_hashes", synced);
            return;
          }
          if (!probe.need_sync) return;
          const knownEntities = new Set(Array.isArray(probe.known_entities) ? probe.known_entities : []);
          const knownEpisodes = new Set(Array.isArray(probe.known_episodes) ? probe.known_episodes : []);
          const delta = resource === "chara" ? extractCharaDelta(root, knownEntities) : resource === "story" ? extractStoryDelta(root, knownEntities, knownEpisodes) : extractEventGates(root);
          const chunks = [];
          for (let i = 0; i < delta.entities.length; i += 100) {
            chunks.push({ entities: delta.entities.slice(i, i + 100) });
          }
          for (let i = 0; i < delta.episodes.length; i += 300) {
            chunks.push({ episodes: delta.episodes.slice(i, i + 300) });
          }
          for (let i = 0; i < delta.event_gates.length; i += 200) {
            chunks.push({ event_gates: delta.event_gates.slice(i, i + 200) });
          }
          if (!chunks.length) chunks.push({});
          for (let i = 0; i < chunks.length; i++) {
            const isLast = i === chunks.length - 1;
            const res = await post("catalog-sync", {
              client_version: VERSION,
              upload_protocol: UPLOAD_PROTOCOL,
              resource,
              hash,
              ...chunks[i],
              final: isLast
            });
            if (!res || !res.success) return;
          }
          synced[resource] = hash;
          set("catalog_hashes", synced);
        } catch {
        } finally {
          inflight.delete(key);
        }
      })();
      inflight.set(key, task);
      return task;
    }
    return {
      needs,
      sync,
      flush: () => Promise.all([...inflight.values()]),
      stats: () => ({ synced: { ...synced }, inflight: inflight.size })
    };
  }

  // client/src/story-harvester.mjs
  var KEY_ENABLED = "story_harvest_enabled";
  var KEY_REFUSED_UNTIL = "story_harvest_refused_until";
  var KEY_REJECTED = "story_harvest_rejected";
  var KEY_RESOLVED = "story_harvest_resolved";
  var GAME_API_URL = ORIGIN + "/game/api/v1/";
  var REFUSAL_COOLDOWN_MS = 30 * 6e4;
  var AUTO_START_DELAY_MS = 8e3;
  var AUTO_BATCH_LIMIT = 30;
  var MANUAL_BATCH_LIMIT = 50;
  var DEFAULT_GAP_MIN_MS = 2500;
  var DEFAULT_GAP_JITTER_MS = 1e3;
  var MISSING_CACHE_MS = 15e3;
  var FLUSH_EVERY = 5;
  var TRANSIENT_ERROR_LIMIT = 3;
  var MAX_RESOLVED_HISTORY = 5e3;
  function parseSectionProgress(raw) {
    const parts = String(raw || "").split("-");
    return {
      opened: Number.parseInt(parts[0], 10) || 0,
      read: Number.parseInt(parts[1], 10) || 0
    };
  }
  function extractTokenFromHead(doc) {
    try {
      const head = doc?.head;
      if (!head) return "";
      const text = head.innerHTML || head.textContent || "";
      const m = text.match(/"token"\s*:\s*"([^"]+)"/);
      return m ? m[1].trim() : "";
    } catch {
      return "";
    }
  }
  function extractUnlockedEpisodes(storyMaster, initData) {
    const map = /* @__PURE__ */ new Map();
    const pd = initData?.result?.player_data ?? initData?.player_data;
    if (!storyMaster || typeof storyMaster !== "object" || !pd || typeof pd !== "object") return map;
    const storyProg = pd.story || {};
    const addIfValid = (s, mod, eid, progress) => {
      const st_id = Number(s?.st_id);
      const img = typeof s?.img === "string" ? s.img.trim() : "";
      if (!Number.isSafeInteger(st_id) || st_id <= 0 || !/^[\w-]+$/.test(img)) return;
      if (!map.has(st_id)) {
        map.set(st_id, { st_id, img, module: mod, entity_id: eid, order: Number(s.order) || 0, progress });
      }
    };
    const charaProg = storyProg.chara && typeof storyProg.chara === "object" ? storyProg.chara : {};
    for (const [cid, list] of Object.entries(storyMaster.chara?.story || {})) {
      if (!Array.isArray(list)) continue;
      const read = Number(charaProg[cid]) || 0;
      if (read <= 0) continue;
      const sig = String(read);
      for (const s of list) {
        if (Number(s?.order) > 0 && Number(s.order) <= read) addIfValid(s, "chara", cid, sig);
      }
    }
    for (const mod of ["event", "limited"]) {
      const modProg = storyProg[mod] && typeof storyProg[mod] === "object" ? storyProg[mod] : {};
      for (const [sid, list] of Object.entries(storyMaster[mod]?.story || {})) {
        if (!Array.isArray(list)) continue;
        const raw = modProg[sid];
        const { read } = parseSectionProgress(raw);
        if (read <= 0) continue;
        const sig = String(raw || read);
        for (const s of list) {
          if (Number(s?.order) > 0 && Number(s.order) <= read) addIfValid(s, mod, sid, sig);
        }
      }
    }
    const mainSections = storyMaster.main?.section || {};
    const mainStories = storyMaster.main?.story || {};
    const openedMain = storyProg.main && typeof storyProg.main === "object" ? storyProg.main : {};
    const mainEntry = Object.entries(openedMain)[0];
    if (mainEntry) {
      const [curSid, curReadRaw] = mainEntry;
      const curRead = Number(curReadRaw) || 0;
      const orderOf = (id) => {
        const o = Number(mainSections[id]?.order);
        return Number.isFinite(o) ? o : Number.MAX_SAFE_INTEGER;
      };
      const curOrder = orderOf(curSid);
      const mainSig = JSON.stringify(openedMain);
      for (const [sid, list] of Object.entries(mainStories)) {
        if (!Array.isArray(list)) continue;
        const secOrder = orderOf(sid);
        const read = secOrder < curOrder ? list.length : secOrder === curOrder ? curRead : 0;
        if (read <= 0) continue;
        for (const s of list) {
          if (Number(s?.order) > 0 && Number(s.order) <= read) addIfValid(s, "main", sid, mainSig);
        }
      }
    }
    return map;
  }
  function createStoryHarvester({
    requestApi,
    stories,
    notify,
    rawFetch,
    ensureStoryMaster,
    gapMinMs = DEFAULT_GAP_MIN_MS,
    gapJitterMs = DEFAULT_GAP_JITTER_MS,
    autoDelayMs = AUTO_START_DELAY_MS,
    nowFn = () => Date.now()
  }) {
    let enabled = !!get(KEY_ENABLED, false);
    let refusedUntil = Number(get(KEY_REFUSED_UNTIL, 0)) || 0;
    let rejected = { ...get(KEY_REJECTED, {}) || {} };
    const resolved = new Set(Array.isArray(get(KEY_RESOLVED, [])) ? get(KEY_RESOLVED, []) : []);
    let token = extractTokenFromHead(gameWindow.document);
    let tokenDead = "";
    let initData = null;
    let storyMaster = null;
    let unlockedMap = /* @__PURE__ */ new Map();
    let missingSet = null;
    let missingFetchedAt = 0;
    let phase = "idle";
    let statusText = enabled ? "等待游戏加载数据" : "未开启";
    let candidateCount = 0;
    let sessionFound = 0;
    let sessionChecked = 0;
    let sessionTarget = 0;
    let stopRequested = false;
    let running = false;
    let autoTriggered = false;
    let autoTimer = null;
    let sleepCancel = null;
    const listeners = /* @__PURE__ */ new Set();
    const emit = () => {
      const snap = getState();
      for (const fn of listeners) {
        try {
          fn(snap);
        } catch {
        }
      }
    };
    function getActiveToken() {
      if (!token) token = extractTokenFromHead(gameWindow.document);
      if (!token || token === tokenDead) return "";
      return token;
    }
    function isInCooldown() {
      return refusedUntil > nowFn();
    }
    function formatCooldownTime() {
      try {
        const d = new Date(refusedUntil);
        return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      } catch {
        return "30分钟后";
      }
    }
    function shuffleInPlace(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    }
    function computeCandidates() {
      if (!missingSet || !unlockedMap.size) return [];
      const list = [];
      for (const [st_id, ep] of unlockedMap) {
        if (!missingSet.has(st_id)) continue;
        if (resolved.has(st_id)) continue;
        if (rejected[String(st_id)] === ep.progress) continue;
        list.push(ep);
      }
      return list;
    }
    function refreshUnlocked() {
      if (!initData || !storyMaster) return;
      unlockedMap = extractUnlockedEpisodes(storyMaster, initData);
      if (missingSet) candidateCount = computeCandidates().length;
      if (enabled && !autoTriggered && !running && !isInCooldown()) {
        autoTriggered = true;
        scheduleAutoRun();
      }
      emit();
    }
    function scheduleAutoRun() {
      if (autoTimer || !enabled || running) return;
      autoTimer = setTimeout(() => {
        autoTimer = null;
        if (enabled && !running && !isInCooldown()) start2({ manual: false });
      }, autoDelayMs);
    }
    function waitCancellable(ms) {
      if (ms <= 0) return Promise.resolve();
      return new Promise((resolve) => {
        const id = setTimeout(() => {
          sleepCancel = null;
          resolve();
        }, ms);
        sleepCancel = () => {
          clearTimeout(id);
          sleepCancel = null;
          resolve();
        };
      });
    }
    function persistResolved() {
      const arr = [...resolved];
      set(KEY_RESOLVED, arr.length > MAX_RESOLVED_HISTORY ? arr.slice(-MAX_RESOLVED_HISTORY) : arr);
    }
    async function fetchMissingList(force = false) {
      if (!force && missingSet && nowFn() - missingFetchedAt < MISSING_CACHE_MS) return missingSet;
      const data = await requestApi("missing-story-ids");
      if (!data?.success || !Array.isArray(data.st_ids)) throw new Error("missing_list_failed");
      missingSet = new Set(data.st_ids.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0));
      missingFetchedAt = nowFn();
      candidateCount = computeCandidates().length;
      return missingSet;
    }
    async function queryStoryId(st_id, activeToken) {
      const fetchFn = rawFetch || gameWindow.fetch;
      if (!fetchFn || !gameWindow.msgpack?.encode || !gameWindow.msgpack?.decode) {
        return { kind: "fatal", reason: "no_msgpack" };
      }
      const body = gameWindow.msgpack.encode({ params: { st_id } });
      let res;
      try {
        res = await fetchFn(GAME_API_URL, {
          method: "POST",
          mode: "cors",
          cache: "no-cache",
          credentials: "same-origin",
          headers: {
            "content-type": "application/x-msgpack",
            authorization: `Bearer ${activeToken}`,
            "x-class": "Story",
            "x-func": "getStoryId"
          },
          body
        });
      } catch {
        return { kind: "transient", reason: "network" };
      }
      if (res.status === 403 || res.status === 429) return { kind: "refused", status: res.status };
      if (res.status === 401) return { kind: "token_invalid" };
      if (!res.ok) return { kind: "transient", reason: "http_" + res.status };
      let decoded;
      try {
        const buf = await res.arrayBuffer();
        decoded = gameWindow.msgpack.decode(new Uint8Array(buf));
      } catch {
        return { kind: "transient", reason: "decode_failed" };
      }
      const errCode = decoded?.error?.code;
      if (typeof errCode === "number" && errCode !== 0) {
        if (errCode === 230304) return { kind: "rejected", code: errCode };
        if (errCode === -32522) return { kind: "token_invalid", code: errCode };
        if (errCode === -32401) return { kind: "maintenance", code: errCode };
        return { kind: "transient", reason: "code_" + errCode };
      }
      const storyId = decoded?.result?.story_id;
      if (typeof storyId === "string" && /^[\w-]+$/.test(storyId)) {
        return { kind: "ok", story_id: storyId };
      }
      return { kind: "transient", reason: "empty_result" };
    }
    async function start2({ manual = true, shuffle = true } = {}) {
      if (!enabled || running) return getState();
      if (isInCooldown()) {
        phase = "cooldown";
        statusText = `服务器限流保护中，${formatCooldownTime()} 后恢复`;
        emit();
        return getState();
      }
      const activeToken = getActiveToken();
      if (!activeToken) {
        phase = "token_expired";
        statusText = "未检测到登录凭证，请刷新游戏页";
        emit();
        return getState();
      }
      if (!storyMaster && typeof ensureStoryMaster === "function") {
        try {
          const loaded = await ensureStoryMaster();
          if (loaded) storyMaster = loaded;
        } catch {
        }
      }
      if (!initData || !storyMaster) {
        phase = "waiting";
        statusText = "等待进入游戏完成数据加载";
        emit();
        return getState();
      }
      running = true;
      stopRequested = false;
      sessionFound = 0;
      sessionChecked = 0;
      phase = "running";
      statusText = "正在对比云端缺失清单…";
      emit();
      let batchQueued = 0;
      let transientStreak = 0;
      let rejectedDirty = false;
      let resolvedDirty = false;
      try {
        unlockedMap = extractUnlockedEpisodes(storyMaster, initData);
        await fetchMissingList(true);
        const candidates = computeCandidates();
        if (shuffle && candidates.length > 1) shuffleInPlace(candidates);
        candidateCount = candidates.length;
        if (!candidates.length) {
          phase = "done";
          sessionTarget = 0;
          statusText = "你已解锁的剧情云端均已收录";
          emit();
          return getState();
        }
        const cap = manual ? MANUAL_BATCH_LIMIT : AUTO_BATCH_LIMIT;
        const batch = candidates.slice(0, cap);
        sessionTarget = batch.length;
        statusText = `限速补全中（0 / ${sessionTarget}）`;
        emit();
        for (let i = 0; i < batch.length; i++) {
          if (stopRequested || !enabled) {
            phase = "paused";
            statusText = `已暂停（本轮补齐 ${sessionFound} 话）`;
            break;
          }
          if (i > 0) {
            const delay = gapMinMs + (gapJitterMs > 0 ? Math.floor(Math.random() * gapJitterMs) : 0);
            await waitCancellable(delay);
            if (stopRequested || !enabled) {
              phase = "paused";
              statusText = `已暂停（本轮补齐 ${sessionFound} 话）`;
              break;
            }
          }
          const curToken = getActiveToken();
          if (!curToken) {
            phase = "token_expired";
            statusText = "登录状态已失效，请刷新游戏页";
            break;
          }
          const ep = batch[i];
          const res = await queryStoryId(ep.st_id, curToken);
          sessionChecked++;
          if (res.kind === "ok") {
            transientStreak = 0;
            sessionFound++;
            resolved.add(ep.st_id);
            resolvedDirty = true;
            candidateCount = Math.max(0, candidateCount - 1);
            stories.enqueue({
              origin: ORIGIN,
              path: `/img/game/event/${ep.img}/${res.story_id}.json`,
              img: ep.img,
              story_id: res.story_id,
              st_id: ep.st_id
            }, { silent: true });
            batchQueued++;
            if (batchQueued >= FLUSH_EVERY) {
              batchQueued = 0;
              persistResolved();
              resolvedDirty = false;
              await stories.flush({ silent: true });
            }
            statusText = `限速补全中（${sessionChecked} / ${sessionTarget}）`;
            emit();
          } else if (res.kind === "rejected") {
            transientStreak = 0;
            rejected[String(ep.st_id)] = ep.progress;
            rejectedDirty = true;
            candidateCount = Math.max(0, candidateCount - 1);
            statusText = `限速补全中（${sessionChecked} / ${sessionTarget}）`;
            emit();
          } else if (res.kind === "refused") {
            refusedUntil = nowFn() + REFUSAL_COOLDOWN_MS;
            set(KEY_REFUSED_UNTIL, refusedUntil);
            phase = "cooldown";
            statusText = `服务器已拒绝请求，自动暂停至 ${formatCooldownTime()}`;
            break;
          } else if (res.kind === "token_invalid") {
            tokenDead = curToken;
            phase = "token_expired";
            statusText = "登录状态已过期，请刷新游戏页";
            break;
          } else if (res.kind === "maintenance") {
            phase = "maintenance";
            statusText = "游戏维护中，已自动暂停";
            break;
          } else if (res.kind === "fatal") {
            phase = "error";
            statusText = "当前页面不支持自动补全";
            break;
          } else {
            transientStreak++;
            if (transientStreak >= TRANSIENT_ERROR_LIMIT) {
              phase = "error";
              statusText = "连续请求失败，已自动暂停";
              break;
            }
          }
        }
        if (phase === "running") {
          phase = candidateCount > 0 ? "paused" : "done";
          statusText = candidateCount > 0 ? `本轮已补齐 ${sessionFound} 话，剩余 ${candidateCount} 话可继续` : `本轮已补齐 ${sessionFound} 话，已全部收录`;
        }
      } catch {
        phase = "error";
        statusText = "拉取缺失清单失败，请稍后重试";
      } finally {
        if (rejectedDirty) set(KEY_REJECTED, rejected);
        if (resolvedDirty) persistResolved();
        if (batchQueued > 0) {
          try {
            await stories.flush({ silent: true });
          } catch {
          }
        }
        running = false;
        if (sessionFound > 0) {
          notify?.push(`✨ 已协助补全 ${sessionFound} 话缺失剧情，稍后自动翻译`, "#4CAF50", 4e3);
        }
        emit();
      }
      return getState();
    }
    function stop() {
      stopRequested = true;
      if (autoTimer) {
        clearTimeout(autoTimer);
        autoTimer = null;
      }
      if (sleepCancel) sleepCancel();
      if (!running && phase === "running") phase = "paused";
      emit();
    }
    function setEnabled(next) {
      const val = !!next;
      enabled = val;
      set(KEY_ENABLED, val);
      if (!val) {
        stop();
        phase = "idle";
        statusText = "未开启";
        emit();
        return getState();
      }
      phase = "idle";
      statusText = isInCooldown() ? `服务器限流保护中，${formatCooldownTime()} 后恢复` : initData && storyMaster ? "已开启，点击开始或进游戏自动补全" : "已开启，等待游戏加载数据";
      if (initData && !storyMaster && typeof ensureStoryMaster === "function") {
        ensureStoryMaster().then((loaded) => {
          if (loaded && !storyMaster) onStoryMaster(loaded);
        }).catch(() => {
        });
      } else if (initData && storyMaster) {
        unlockedMap = extractUnlockedEpisodes(storyMaster, initData);
        fetchMissingList(false).then(() => emit()).catch(() => {
        });
      }
      emit();
      return getState();
    }
    function setToken(raw) {
      if (typeof raw !== "string") return;
      const clean = raw.replace(/^Bearer\s+/i, "").trim();
      if (!clean || clean === token) return;
      token = clean;
      if (tokenDead && token !== tokenDead) tokenDead = "";
      if (phase === "token_expired") {
        phase = "idle";
        statusText = enabled ? "登录状态已恢复" : "未开启";
        emit();
      }
    }
    function onInitData(data) {
      if (!data || typeof data !== "object") return;
      initData = data;
      refreshUnlocked();
      if (enabled && !storyMaster && typeof ensureStoryMaster === "function") {
        setTimeout(() => {
          if (enabled && !storyMaster) {
            ensureStoryMaster().then((loaded) => {
              if (loaded && !storyMaster) onStoryMaster(loaded);
            }).catch(() => {
            });
          }
        }, Math.min(3e3, autoDelayMs));
      }
    }
    function onStoryMaster(data) {
      if (!data || typeof data !== "object") return;
      storyMaster = data;
      refreshUnlocked();
    }
    function getState() {
      return {
        enabled,
        running,
        phase,
        statusText,
        ready: !!(initData && storyMaster),
        hasToken: !!getActiveToken(),
        unlockedTotal: unlockedMap.size,
        candidateCount,
        sessionFound,
        sessionChecked,
        sessionTarget,
        refusedUntil: isInCooldown() ? refusedUntil : 0
      };
    }
    function subscribe(fn) {
      if (typeof fn !== "function") return () => {
      };
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
    return {
      setEnabled,
      start: start2,
      stop,
      setToken,
      onInitData,
      onStoryMaster,
      fetchMissingList,
      getState,
      subscribe
    };
  }

  // client/src/network.mjs
  function decode(data) {
    if (typeof data === "string") return nativeParse(data);
    if (!data || data.byteLength > 32 * 1024 * 1024 || !gameWindow.msgpack?.decode) return;
    const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    const value = gameWindow.msgpack.decode(view.slice());
    return typeof value === "string" ? nativeParse(value) : value;
  }
  function allowed(raw) {
    if (!raw || networkBlacklistUrls.some((s) => raw.includes(s)) || /voice|asmr|(?:^|\/)\.\.(?:\/|$)/i.test(raw)) return;
    const url = new URL(raw, gameWindow.location.href);
    if (url.origin === ORIGIN && !url.username && !url.password) return url;
  }
  function skillOwners(data) {
    const map = /* @__PURE__ */ new Map();
    for (const [cid, chara] of Object.entries(data.chara_data || {})) {
      for (const id of Object.values(chara.skill || {})) {
        if (!id) continue;
        if (!map.has(id)) map.set(id, /* @__PURE__ */ new Set());
        map.get(id).add(cid);
      }
    }
    return map;
  }
  var STORY_FIELDS = /* @__PURE__ */ new Set(["speaker", "text", "choice1", "choice2", "choice3"]);
  var ASSET_VALUE = /\.(?:m4a|mp3|wav|ogg|aac|acb|awb|hca|mp4|webm|png|jpe?g|webp|gif|atlas|skel|json|plist|ttf|otf|fnt|prefab|anim|mtl|effect|bin|msgpack)(?:[?#].*)?$/i;
  var PLAYABLE_CHARA_ID = /^\d{3}[A-Z0-9]{3}$/;
  function assetJsonLocation(url) {
    if (url.origin !== ORIGIN || url.username || url.password) return;
    let m = url.pathname.match(/^\/img\/game\/asset\/event\/([\w-]+)\/left_chara\.json$/);
    if (m) return { kind: "left_chara", event_id: m[1] };
    m = url.pathname.match(/^\/img\/game\/asset\/text\/molab\/(molab_left_s\d+)\.json$/);
    if (m) return { kind: "molab_left", stem: m[1] };
  }
  function installNetwork({ matcher, stories, catalog, harvester, onStoryTranslated, collect, persist, dictReady }) {
    const seen = /* @__PURE__ */ new WeakSet(), xhrInfo = /* @__PURE__ */ new WeakMap(), buffers = /* @__PURE__ */ new WeakSet();
    const storyTexts = /* @__PURE__ */ new Map();
    let storyTextBytes = 0, dictLoaded = !dictReady;
    if (dictReady) dictReady.then(() => {
      dictLoaded = true;
    });
    const resources = get("msgpack_resources", {}), manifest2 = /* @__PURE__ */ new Map();
    let retry, busy = false;
    function rememberStoryText(text) {
      if (typeof text !== "string" || text.length > 8 * 1024 * 1024) return;
      if (storyTexts.has(text)) {
        storyTextBytes -= text.length;
        storyTexts.delete(text);
      }
      storyTexts.set(text, true);
      storyTextBytes += text.length;
      while (storyTexts.size > 8 || storyTextBytes > 8 * 1024 * 1024) {
        const oldest = storyTexts.keys().next().value;
        storyTexts.delete(oldest);
        storyTextBytes -= oldest.length;
      }
    }
    function takeStoryText(text) {
      if (!storyTexts.has(text)) return false;
      storyTexts.delete(text);
      storyTextBytes -= text.length;
      return true;
    }
    function translateStoryRows(rows) {
      if (!Array.isArray(rows)) return;
      for (const row of rows) {
        if (!row || typeof row !== "object" || Array.isArray(row)) continue;
        for (const field of STORY_FIELDS) {
          const value = row[field];
          if (typeof value !== "string" || !value.trim()) continue;
          const translated = matcher.translate(value);
          if (translated !== void 0) {
            row[field] = translated;
            if (field === "text") onStoryTranslated?.(translated);
          }
        }
      }
    }
    function walkMaster(root, source) {
      if (!root || typeof root !== "object") return;
      if (!dictLoaded && dictReady) {
        dictReady.then(() => walkMaster(root, source));
        return;
      }
      const visited = /* @__PURE__ */ new WeakSet();
      const skills = source.resource === "chara" ? skillOwners(root) : null;
      function visit(obj, path) {
        if (path.length > 50 || visited.has(obj)) return;
        visited.add(obj);
        for (const key of Object.keys(obj)) {
          const value = obj[key], p = [...path, Array.isArray(obj) ? +key : key];
          if (/voice|asmr|kana|yomi|ruby|sort|bgm|under_game|^(?:cv_name|illust)$|[\0?#\\]/i.test(key) || isDynamicIdentityPath(p) || /^(?:opponent|rival|account)[_-]?name$/i.test(key)) continue;
          if (value && typeof value === "object") {
            visit(value, p);
            continue;
          }
          if (typeof value !== "string" || !value.trim() || ASSET_VALUE.test(value.trim())) continue;
          let textValue = value;
          if (source.resource === "battle_limited" && key === "details") {
            const m = value.match(/^[0-9A-Z]{6}:[^:]+:V\d+:([\s\S]+)$/);
            if (m) textValue = m[1].trim();
          }
          if (!textValue || !japanese(textValue)) continue;
          const translated = matcher.translate(textValue);
          if (translated === void 0 && !matcher.isTranslated(textValue)) {
            if (!validSourcePath(p)) continue;
            const owners = p[0] === "chara_skill" && skills?.get(p[1]);
            if (owners) {
              for (const cid of owners) collect(textValue, { ...source, path: p, context: { module: "chara", entity_id: cid, sub_type: "skill", field: key } });
            } else {
              const section = source.resource === "battle_limited" && root[p[0]]?.stages?.[p[2]]?.event_story?.section_id;
              const context = section && /^ES/.test(section) ? { module: "event", entity_id: section } : section && /^(DS|SS|XS)/.test(section) ? { entity_id: section } : void 0;
              collect(textValue, { ...source, path: p, context });
            }
          }
        }
      }
      visit(root, []);
      persist();
    }
    function collectTextIfMissing(text, source) {
      if (typeof text !== "string" || !text.trim() || ASSET_VALUE.test(text.trim()) || !japanese(text)) return;
      if (matcher.translate(text) === void 0 && !matcher.isTranslated(text)) collect(text, source);
    }
    function collectAssetJson(asset, data, transport) {
      if (!dictLoaded && dictReady) {
        dictReady.then(() => collectAssetJson(asset, data, transport));
        return;
      }
      if (asset.kind === "left_chara") {
        if (!data || typeof data !== "object" || Array.isArray(data)) return;
        for (const [section, val] of Object.entries(data)) {
          if (section === "howto" && Array.isArray(val)) {
            for (let i = 0; i < val.length; i++) {
              const row = val[i];
              if (!Array.isArray(row)) continue;
              collectTextIfMissing(row[3], { kind: "json", origin: ORIGIN, transport, path: ["left_chara", asset.event_id, "howto", i, "speaker"] });
              collectTextIfMissing(row[4], { kind: "json", origin: ORIGIN, transport, path: ["left_chara", asset.event_id, "howto", i, "text"] });
            }
          } else if (val && typeof val === "object" && !Array.isArray(val)) {
            const cid = typeof val.chara_id === "string" && PLAYABLE_CHARA_ID.test(val.chara_id) ? val.chara_id : null;
            const context = cid ? { module: "chara", entity_id: cid } : void 0;
            collectTextIfMissing(val.text, { kind: "json", origin: ORIGIN, transport, path: ["left_chara", asset.event_id, section, "text"], ...context ? { context } : {} });
          }
        }
        persist();
        return;
      }
      if (asset.kind === "molab_left" && Array.isArray(data)) {
        for (let i = 0; i < data.length; i++) {
          const row = data[i];
          if (!row || typeof row !== "object") continue;
          const cid = typeof row.id === "string" && PLAYABLE_CHARA_ID.test(row.id) ? row.id : null;
          const context = cid ? { module: "chara", entity_id: cid } : void 0;
          collectTextIfMissing(row.text, { kind: "json", origin: ORIGIN, transport, path: ["molab_left", asset.stem, i, "text"], ...context ? { context } : {} });
        }
        persist();
      }
    }
    function collectBirthdayBonus(cal, transport) {
      if (!dictLoaded && dictReady) {
        dictReady.then(() => collectBirthdayBonus(cal, transport));
        return;
      }
      if (!Array.isArray(cal)) return;
      let touched = false;
      for (let i = 0; i < cal.length; i++) {
        const disp = cal[i]?.display;
        if (!disp || typeof disp !== "object") continue;
        const cid = typeof disp.chara_id === "string" && PLAYABLE_CHARA_ID.test(disp.chara_id) ? disp.chara_id : null;
        const context = cid ? { module: "chara", entity_id: cid } : void 0;
        if (typeof disp.msg === "string" && disp.msg.trim() && japanese(disp.msg)) {
          collectTextIfMissing(disp.msg, { kind: "json", origin: ORIGIN, transport, path: ["birthday_bonus", cid || String(i), "msg"], ...context ? { context } : {} });
          touched = true;
        }
      }
      if (touched) persist();
    }
    function responseData(result, url, transport, info = {}, replace = true, rawText = null) {
      if (!result || typeof result !== "object" || seen.has(result)) return;
      seen.add(result);
      if (info?.st_id || result.result?.story_id) {
        stories.remember(info?.st_id ?? result.params?.st_id ?? result.result?.st_id ?? result.st_id, result.result?.story_id);
      }
      if (url.pathname.startsWith("/game/api/")) {
        if (Array.isArray(result.result?.bonus?.calendar?.data)) {
          collectBirthdayBonus(result.result.bonus.calendar.data, transport);
        }
        return;
      }
      const asset = assetJsonLocation(url);
      if (asset) {
        collectAssetJson(asset, result, transport);
        return;
      }
      const location = storyLocation(url);
      if (!location) return;
      const item = stories.inspect(location, result);
      if (!item) return;
      if (rawText !== null) rememberStoryText(rawText);
      if (replace) translateStoryRows(result);
    }
    async function recoverMessagePackResources() {
      if (busy) return;
      busy = true;
      const todo = [...manifest2].filter(([r, h]) => resources[r] !== h || catalog?.needs(r, h));
      try {
        await Promise.all([0, 1].map(async () => {
          while (todo.length) {
            const [r, h] = todo.shift();
            if (resources[r] === h && !catalog?.needs(r, h)) continue;
            try {
              const res = await gameWindow.fetch(ORIGIN + "/game/res/" + r + "/" + h + "/", { cache: "force-cache" });
              if (res.ok) await res.arrayBuffer();
            } catch {
            }
          }
        }));
      } finally {
        busy = false;
      }
    }
    async function ensureStoryMaster() {
      const h = manifest2.get("story") || resources.story;
      if (!h || !/^[a-f0-9]{48}$/.test(h) || !originalFetch) return null;
      try {
        const res = await originalFetch.call(gameWindow, ORIGIN + "/game/res/story/" + h + "/", { cache: "force-cache" });
        if (!res.ok) return null;
        const value = decode(await res.arrayBuffer());
        if (value && typeof value === "object") {
          harvester?.onStoryMaster?.(value);
          return value;
        }
      } catch {
      }
      return null;
    }
    function binary(buffer, url, type, transport, info) {
      if (!buffer || buffers.has(buffer) || !/^application\/x-msgpack(?:;|$)/i.test(type || "")) return;
      const m = url.pathname.match(/^\/game\/res\/([a-z_]+)\/([a-f0-9]{48})\/$/);
      const api = url.pathname.startsWith("/game/api/");
      if (!api && (!m || !MSGPACK_RESOURCES.has(m[1]) || url.search)) return;
      const value = decode(buffer);
      if (!value || typeof value !== "object") return;
      buffers.add(buffer);
      if (api) {
        stories.remember(info?.st_id ?? value.result?.st_id, value.result?.story_id);
        if (info?.["x-class"] === "Player" && info?.["x-func"] === "getInitData" || value.result?.player_data?.story) {
          harvester?.onInitData?.(value);
        }
        if (Array.isArray(value.result?.bonus?.calendar?.data)) {
          collectBirthdayBonus(value.result.bonus.calendar.data, transport.replace("msgpack", "json"));
        }
        for (const [r, h] of Object.entries(value.result?.resources || {})) {
          if (MSGPACK_RESOURCES.has(r) && /^[a-f0-9]{48}$/.test(h)) manifest2.set(r, h);
        }
        if (manifest2.size && !retry) retry = setTimeout(() => {
          retry = null;
          recoverMessagePackResources();
        }, 15e3);
      } else {
        if (m[1] === "story") harvester?.onStoryMaster?.(value);
        catalog?.sync(m[1], m[2], value);
        walkMaster(value, { kind: "msgpack", resource: m[1], hash: m[2], origin: ORIGIN, transport });
        resources[m[1]] = m[2];
        set("msgpack_resources", resources);
      }
    }
    function handle(raw, result, transport, info, contentType) {
      try {
        const url = allowed(raw);
        if (!url) return;
        if (transport.endsWith("msgpack")) {
          if ((storyLocation(url) || assetJsonLocation(url)) && gameWindow.TextDecoder) {
            const decodedText = new gameWindow.TextDecoder().decode(result);
            responseData(nativeParse(decodedText), url, transport.replace("msgpack", "text"), info, false, decodedText);
          } else binary(result, url, contentType, transport, info);
        } else if (typeof result === "string") {
          if (!storyLocation(url) && !assetJsonLocation(url) && !url.pathname.startsWith("/game/api/")) return;
          if (result.length > 32 * 1024 * 1024 || !/^\s*[[{]/.test(result) || info?.lastText === result) return;
          if (info) info.lastText = result;
          responseData(nativeParse(result), url, transport, info, false, result);
        } else responseData(result, url, transport, info, true);
      } catch {
      }
    }
    gameWindow.JSON.parse = function(text, reviver) {
      const result = nativeParse(text, reviver);
      if (typeof text === "string" && takeStoryText(text)) {
        try {
          translateStoryRows(result);
        } catch {
        }
      }
      return result;
    };
    const fetchInfo = /* @__PURE__ */ new WeakMap();
    const originalFetch = gameWindow.fetch;
    if (originalFetch) gameWindow.fetch = async function(input, init) {
      let st_id, xClass, xFunc;
      try {
        const raw = typeof input === "string" ? input : input?.url ?? String(input);
        const url = allowed(raw);
        const headers = init?.headers || input?.headers;
        const header = (key) => headers?.get?.(key) ?? headers?.[key] ?? headers?.[key.toLowerCase()];
        if (url) {
          const auth = header("Authorization");
          if (typeof auth === "string" && /^Bearer\s+/i.test(auth)) harvester?.setToken?.(auth);
          xClass = header("X-Class");
          xFunc = header("X-Func");
          if (/Story[./]getStoryId/i.test(url.pathname) || xClass === "Story" && xFunc === "getStoryId") {
            st_id = decode(init?.body)?.params?.st_id;
          }
        }
      } catch {
      }
      const res = await originalFetch.apply(this, arguments);
      if (st_id || xClass || xFunc) fetchInfo.set(res, { st_id, "x-class": xClass, "x-func": xFunc });
      return res;
    };
    const fetchProto = gameWindow.Response?.prototype;
    for (const [name, transport] of [["json", "fetch-json"], ["text", "fetch-text"], ["arrayBuffer", "fetch-msgpack"]]) {
      const original = fetchProto?.[name];
      if (original) fetchProto[name] = async function(...args) {
        const result = await original.apply(this, args);
        if (this.ok !== false) handle(this.url, result, transport, fetchInfo.get(this), this.headers?.get?.("content-type"));
        return result;
      };
    }
    const xhr = gameWindow.XMLHttpRequest?.prototype;
    const rawFetch = originalFetch ? (...args) => originalFetch.apply(gameWindow, args) : null;
    if (!xhr) return { recoverMessagePackResources, ensureStoryMaster, rawFetch };
    const { open, send, setRequestHeader } = xhr;
    xhr.open = function(method, url, ...args) {
      xhrInfo.set(this, { url: String(url) });
      return open.call(this, method, url, ...args);
    };
    if (setRequestHeader) xhr.setRequestHeader = function(key, value) {
      const info = xhrInfo.get(this);
      if (info && /^x-(class|func)$/i.test(key)) info[key.toLowerCase()] = value;
      if (info && /^authorization$/i.test(key) && typeof value === "string" && /^Bearer\s+/i.test(value) && allowed(info.url)) {
        harvester?.setToken?.(value);
      }
      return setRequestHeader.call(this, key, value);
    };
    if (send) xhr.send = function(data) {
      const info = xhrInfo.get(this);
      try {
        if (info && allowed(info.url) && (info["x-class"] === "Story" && info["x-func"] === "getStoryId" || /Story[./]getStoryId/i.test(info.url))) {
          info.st_id = decode(data)?.params?.st_id;
        }
      } catch {
      }
      return send.apply(this, arguments);
    };
    for (const name of ["response", "responseText"]) {
      const d = Object.getOwnPropertyDescriptor(xhr, name);
      if (!d?.get || !d.configurable) continue;
      Object.defineProperty(xhr, name, { ...d, get() {
        const result = d.get.call(this);
        const info = xhrInfo.get(this);
        if (info && result != null && (this.readyState == null || this.readyState === 4) && (!this.status || this.status < 400)) {
          const binary2 = this.responseType === "arraybuffer";
          handle(
            this.responseURL || info.url,
            result,
            binary2 ? "xhr-msgpack" : typeof result === "string" ? "xhr-text" : "xhr-json",
            info,
            binary2 ? this.getResponseHeader?.("content-type") : null
          );
        }
        return result;
      } });
    }
    return { recoverMessagePackResources, ensureStoryMaster, rawFetch };
  }

  // client/src/cocos-hook.mjs
  var MNG_OVERRIDES = Object.freeze({ "メイン": "字组", "レッド": "红宝牌", "ボーナス": "明宝牌", "ゲーム": "局", "用語": "术语" });
  function computeSpaceHoleCenterX(text, fontSize, measureWidth) {
    if (typeof text !== "string" || !(fontSize > 0)) return null;
    const line = text.split("\n")[0];
    const m = line.match(/([\u3000 ]{2,})(?=[次回])/) || line.match(/([\u3000]{2,}[ ]*|[ ]{3,})/);
    if (!m || m.index == null) return null;
    const fallback = (s) => {
      let w = 0;
      for (const ch of s) w += ch.charCodeAt(0) <= 127 ? 0.55 * fontSize : fontSize;
      return w;
    };
    const measure = typeof measureWidth === "function" ? measureWidth : fallback;
    const total = measure(line), pre = measure(line.slice(0, m.index)), gap = measure(m[1]);
    if (!Number.isFinite(total) || !Number.isFinite(pre) || !Number.isFinite(gap) || total <= 0 || gap <= 0) return null;
    return -total / 2 + pre + gap / 2;
  }
  function isOpponentNameComponent(component) {
    let node = component.node;
    for (const name of ["TxtDetail", "TitName", "Background", "QST_match_Enemy"]) {
      if (node?.name !== name) return false;
      node = node.parent;
    }
    for (let depth = 0; node && depth < 32; depth++, node = node.parent) if (node.name === "QST_match") return true;
    return false;
  }
  function isStoryDialogueComponent(component) {
    const node = component?.node;
    if (!node || !/^Txt[NSL]$/.test(node.name)) return false;
    return node.parent?.name === "Balloon" && node.parent?.parent?.name === "BalloonCol";
  }
  function installCocos(matcher, sample, installTextures2, refreshTextures2) {
    const fontName = "FZZhengHei_Web";
    const fontUrl = "https://raw.githubusercontent.com/mrrockist/angeliclink_zh_cn/assets/方正正中黑_GBK.ttf";
    const fontBackupUrl = "https://raw.githubusercontent.com/jiecaobai/backup/main/方正正中黑_GBK.ttf";
    const fontStack = `"${fontName}", "方正正中黑_GBK", "方正正中黑简体", "SimHei", "黑体", "Microsoft YaHei", sans-serif`;
    const sources = /* @__PURE__ */ new WeakMap(), installed2 = /* @__PURE__ */ new WeakSet(), assemblers = /* @__PURE__ */ new WeakSet();
    const storyDialogues = /* @__PURE__ */ new Set(), activeStoryLine = /* @__PURE__ */ new WeakMap();
    const compact = (s) => s.replace(/[\r\n]+/g, "");
    let cocosRenderDepth = 0, listening = false;
    function markTranslatedStory(text) {
      if (typeof text !== "string") return;
      const key = compact(text);
      if (!key) return;
      if (storyDialogues.has(key)) storyDialogues.delete(key);
      storyDialogues.add(key);
      if (storyDialogues.size > 500) storyDialogues.delete(storyDialogues.values().next().value);
    }
    function isTranslatedStoryPrefix(component, text) {
      if (!isStoryDialogueComponent(component)) return false;
      const key = compact(text);
      if (!key) return false;
      const active = activeStoryLine.get(component);
      if (active && active.startsWith(key)) return true;
      for (const line of storyDialogues) {
        if (line.startsWith(key)) {
          activeStoryLine.set(component, line);
          return true;
        }
      }
      activeStoryLine.delete(component);
      return false;
    }
    function guarded(fn, that, args) {
      cocosRenderDepth++;
      try {
        return fn.apply(that, args);
      } finally {
        cocosRenderDepth--;
      }
    }
    function guardAssembler(component) {
      const a = component._assembler;
      if (!a || assemblers.has(a) || typeof a.updateRenderData !== "function") return;
      const original = a.updateRenderData;
      a.updateRenderData = function(...args) {
        return guarded(original, this, args);
      };
      assemblers.add(a);
    }
    function setLabel(component, value, setter) {
      guardAssembler(component);
      const prior = sources.get(component);
      const source = prior && prior.rendered === value ? prior.source : value;
      if (typeof source !== "string" || isOpponentNameComponent(component) || isTranslatedStoryPrefix(component, source)) {
        sources.delete(component);
        const out2 = guarded(setter, component, [source]);
        scheduleGachaCountAlign(component);
        return out2;
      }
      const sceneName = gameWindow.cc?.director?.getScene?.()?.name || "";
      const rendered = (sceneName.startsWith("MNG_") && Object.hasOwn(MNG_OVERRIDES, source) ? MNG_OVERRIDES[source] : matcher.translate(source)) ?? source;
      sources.set(component, { source, rendered });
      const out = guarded(setter, component, [rendered]);
      scheduleGachaCountAlign(component);
      return out;
    }
    let measureCtx = null;
    function measureLabelWidth(text, fontSize, spacingX = 0) {
      if (!measureCtx && typeof gameWindow.document?.createElement === "function") {
        try {
          measureCtx = gameWindow.document.createElement("canvas")?.getContext?.("2d") || null;
        } catch {
          measureCtx = null;
        }
      }
      if (measureCtx && typeof measureCtx.measureText === "function") {
        try {
          measureCtx.font = `${fontSize}px ${fontStack}`;
          const base = measureCtx.measureText(text).width;
          if (Number.isFinite(base) && base >= 0) return base + (spacingX && text.length > 1 ? spacingX * (text.length - 1) : 0);
        } catch {
        }
      }
      let width = 0;
      for (const ch of text) width += ch.charCodeAt(0) <= 127 ? 0.55 * fontSize : fontSize;
      return width + (spacingX && text.length > 1 ? spacingX * (text.length - 1) : 0);
    }
    function alignGachaCount(descComp) {
      if (!descComp || descComp.isValid === false) return;
      const node = descComp.node;
      if (!node || node.isValid === false || node.name !== "TxtDescription") return;
      const valueNode = typeof node.getChildByName === "function" ? node.getChildByName("TxtValue") : (node.children || []).find((ch) => ch?.name === "TxtValue");
      if (!valueNode || valueNode.isValid === false) return;
      const rec = sources.get(descComp);
      if (!rec || typeof rec.source !== "string" || !rec.source.includes("を消費してガチャを")) return;
      const rendered = descComp.string ?? descComp._string ?? rec.rendered;
      if (typeof rendered !== "string" || rendered === rec.source) return;
      const fontSize = Number(descComp.fontSize) > 0 ? Number(descComp.fontSize) : 20;
      const spacingX = Number(descComp.spacingX) || 0;
      const cx = computeSpaceHoleCenterX(rendered, fontSize, (s) => measureLabelWidth(s, fontSize, spacingX));
      if (cx !== null && Number.isFinite(cx)) valueNode.x = Math.round(cx * 10) / 10;
    }
    const pendingAlign = /* @__PURE__ */ new Set();
    function scheduleGachaCountAlign(component) {
      const node = component?.node;
      if (!node) return;
      let descComp = null;
      if (node.name === "TxtDescription") descComp = component;
      else if (node.name === "TxtValue" && node.parent?.name === "TxtDescription") {
        descComp = typeof node.parent.getComponent === "function" ? node.parent.getComponent(gameWindow.cc?.Label) : (node.parent._components || []).find((c) => isLabel(c)) || null;
      }
      if (!descComp) return;
      const rec = sources.get(descComp);
      if (!rec || typeof rec.source !== "string" || !rec.source.includes("を消費してガチャを")) return;
      if (pendingAlign.has(descComp)) return;
      pendingAlign.add(descComp);
      Promise.resolve().then(() => {
        pendingAlign.delete(descComp);
        alignGachaCount(descComp);
      });
    }
    function isLabel(c) {
      return c && c.isValid !== false && [gameWindow.cc?.Label, gameWindow.cc?.RichText].some((Type) => Type && c instanceof Type);
    }
    function refresh(c, force) {
      if (!isLabel(c)) return;
      const value = c.string ?? c._string;
      if (typeof value !== "string") return;
      c.string = value;
      if (force && c.enabledInHierarchy !== false && c.node?.activeInHierarchy !== false) {
        guardAssembler(c);
        if (c._forceUpdateRenderData) guarded(c._forceUpdateRenderData, c, [true]);
      }
    }
    function visit(fn) {
      const scene = gameWindow.cc?.director?.getScene?.();
      if (!scene) return;
      const stack = [[scene, scene.name || "Scene"]];
      while (stack.length) {
        const [node, path] = stack.pop();
        if (!node || node.isValid === false) continue;
        for (const c of node._components || []) if (isLabel(c)) fn(c, path);
        for (const child of node.children || []) stack.push([child, path + "/" + child.name]);
      }
    }
    const refreshScene = () => {
      visit((c) => refresh(c, true));
      refreshTextures2?.(gameWindow.cc);
    };
    function auditScene() {
      const missing = [];
      visit((c, path) => {
        const text = c.string ?? c._string;
        if (c.enabledInHierarchy === false || c.node?.activeInHierarchy === false || isOpponentNameComponent(c)) return;
        const source = sources.get(c)?.source ?? text;
        if (source === text && japanese(text) && !matcher.isTranslated(text) && !matcher.translate(text)) missing.push({ path, text });
      });
      return missing;
    }
    function install() {
      const cc = gameWindow.cc;
      if (!cc) return false;
      let changed = false;
      for (const Type of [cc.Label, cc.RichText]) {
        const p = Type?.prototype;
        if (!p || installed2.has(p)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(p, "string");
        if (!descriptor?.configurable || !descriptor.set) continue;
        Object.defineProperty(p, "string", { ...descriptor, set(value) {
          return setLabel(this, value, descriptor.set);
        } });
        const enable = p.onEnable, reset = p._resetAssembler;
        p.onEnable = function(...args) {
          refresh(this, false);
          return enable?.apply(this, args);
        };
        if (reset) p._resetAssembler = function(...args) {
          const result = guarded(reset, this, args);
          guardAssembler(this);
          return result;
        };
        installed2.add(p);
        changed = true;
      }
      if (!listening && cc.director?.on && cc.Director?.EVENT_AFTER_SCENE_LAUNCH) {
        cc.director.on(cc.Director.EVENT_AFTER_SCENE_LAUNCH, refreshScene);
        listening = true;
      }
      if (changed) refreshScene();
      return !!(cc.Label && cc.RichText && installed2.has(cc.Label.prototype) && installed2.has(cc.RichText.prototype) && installTextures2(cc));
    }
    function wait() {
      if (!install()) gameWindow.requestAnimationFrame?.(wait);
    }
    wait();
    function injectFont() {
      if (!gameWindow.document?.head || !gameWindow.document?.body) {
        gameWindow.requestAnimationFrame?.(injectFont);
        return;
      }
      const style = gameWindow.document.createElement("style");
      style.textContent = `@font-face{font-family:'${fontName}';src:local('方正正中黑_GBK'),local('FZZhengHei-M-GBK'),url('${fontUrl}') format('truetype'),url('${fontBackupUrl}') format('truetype');font-weight:normal;font-style:normal;font-display:swap;}body,div,span,p,a,button,input{font-family:${fontStack};}`;
      gameWindow.document.head.appendChild(style);
      gameWindow.document.fonts?.load?.(`16px "${fontName}"`).catch?.(() => {
      });
    }
    injectFont();
    const canvas = gameWindow.CanvasRenderingContext2D?.prototype;
    const fontDesc = canvas && Object.getOwnPropertyDescriptor(canvas, "font");
    if (fontDesc?.get && fontDesc?.set && fontDesc.configurable) {
      Object.defineProperty(canvas, "font", { ...fontDesc, set(val) {
        if (typeof val === "string") {
          val = val.replace(/\b(normal|lighter|[1-4]00)\b/ig, "").trim();
          if (!/(方正|FZZ|FZ正|FZZhengHei_Web|Microsoft YaHei)/i.test(val)) val = val.replace(/(px|pt)\s+(.+)/, `$1 ${fontStack}, $2`);
        }
        fontDesc.set.call(this, val);
      } });
    }
    for (const name of ["fillText", "strokeText"]) {
      const original = canvas?.[name];
      if (!original) continue;
      canvas[name] = function(text, ...args) {
        if (cocosRenderDepth || !japanese(text)) return original.call(this, text, ...args);
        const translated = matcher.translate(text);
        if (!translated && !matcher.isTranslated(text)) sample(text, "canvas");
        return original.call(this, translated ?? text, ...args);
      };
    }
    return { refreshScene, auditScene, install, markTranslatedStory };
  }

  // client/src/ui-textures.mjs
  var ASSETS_BASE = "https://raw.githubusercontent.com/mrrockist/angeliclink_zh_cn/assets";
  var mng = (name, width, height, uuids, ext = "png") => ({
    key: "mng_" + name,
    name,
    scenePrefix: "MNG_",
    uuids,
    width,
    height,
    url: `${ASSETS_BASE}/mng/${name}.${ext}`
  });
  var eve = (name, width, height, uuids, ext = "png") => ({
    key: "eve_" + name,
    name,
    scenePrefix: "EVE_",
    uuids,
    width,
    height,
    url: `${ASSETS_BASE}/eve/${name}.${ext}`
  });
  var ENTRIES = Object.freeze([
    {
      key: "btn_shop",
      name: "btn_shop",
      eager: true,
      uuids: [
        "d38b070b-5985-4989-96ee-8377461321d5",
        "d3iwcLWYVJiZbug3dGEyHV",
        "8f79fc3b-9a5c-42e3-bc0f-45b2355ace23",
        "8fefw7mlxC47wPRbI1Ws4j"
      ],
      width: 100,
      height: 100,
      url: `${ASSETS_BASE}/btn_shop.png`
    },
    {
      key: "btn_campaign",
      name: "btn_campaign",
      eager: true,
      uuids: [
        "ebe68759-c533-419b-9706-bf3cc0033a48",
        "eb5odZxTNBm5cGvzzAAzpI",
        "8e8112e8-1122-41bf-a76e-9b669a41cdb5",
        "8egRLoESJBv6dum2aaQc21"
      ],
      width: 100,
      height: 100,
      url: `${ASSETS_BASE}/btn_campaign.png`
    },
    mng("btn_start_front", 322, 126, ["44dcf3cc-de8a-45d1-8c94-aad3c52eac97", "443PPM3opF0YyUqtPFLqyX", "5153833a-88b8-4981-8032-cd54248d156f", "51U4M6iLhJgYAyzVQkjRVv"]),
    mng("btn_practice_front", 218, 77, ["b20a838f-3717-43fd-b5c8-af09b6e26935", "b2CoOPNxdD/bXIrwm24mk1", "81b36bba-6105-4110-9d6f-3c2b4821636a", "81s2u6YQVBEJ1vPCtIIWNq"]),
    mng("btn_skip", 160, 149, ["18de089d-af2b-428a-bd8b-6c75132c2cfa", "183gidrytCir2LbHUTLCz6", "bbe631e4-f264-4c34-ac82-8c3bf977c7bb", "bb5jHk8mRMNKyCjDv5d8e7"]),
    mng("btn_start", 176, 72, ["28b219fe-fe09-42cd-ac95-ebbd7b1006af", "28shn+/glCzayV6717EAav", "a2df2b1b-76a5-459a-b1d1-b990f8d6818a", "a23ysbdqVFmrHRuZD41oGK"]),
    mng("btn_stop", 170, 73, ["4c4b7971-2f2f-4029-8e02-b4024d885e64", "4cS3lxLy9AKY4CtAJNiF5k", "0cc58812-0764-4911-a3d6-5b135e8db157", "0cxYgSB2RJEaPWWxNejbFX"]),
    mng("btn_next", 96, 72, ["c9f39c2d-2f95-465e-9593-2024333d22de", "c985wtL5VGXpWTICQzPSLe", "eea25211-92e8-406d-9309-5491303cc8f1", "eeolIRkuhAbZMJVJEwPMjx"]),
    mng("btn_cast_txt", 80, 36, ["14579df9-fdaa-44ee-a2bc-19b91c34d3ff", "14V535/apE7qK8GbkcNNP/", "7d4a9b20-bebf-41dd-aee0-9cdc1513a785", "7dSpsgvr9B3a7gnNwVE6eF"]),
    mng("board", 766, 600, ["dd155c91-c60c-4dd2-95ac-ba22f965ffd1", "ddFVyRxgxN0pWsuiL5Zf/R", "8f109fc3-a82d-465a-86e1-74512806652a", "8fEJ/DqC1GWobhdFEoBmUq"]),
    mng("roulette_wheel", 738, 738, ["bd906689-0e1d-4276-8b63-1d6bae827d3a", "bdkGaJDh1CdotjHWuugn06", "fbaf5e8b-97a0-409f-87c6-62cc4629f0e5", "fbr16Ll6BAn4fGYsxGKfDl"]),
    mng("current_point", 464, 46, ["611e276f-b3d5-45f0-8f5c-fd5191dfa808", "61Hidvs9VF8I9c/VGR36gI", "9520d778-8341-45be-ba6a-328f450e1365", "95INd4g0FFvrpqMo9FDhNl"]),
    mng("rule_open", 204, 60, ["249bf4bc-5a63-442d-868c-1ed6ddafae58", "24m/S8WmNELYaMHtbdr65Y", "245c6d27-b26c-43b3-bf74-cc2680cb63bb", "24XG0nsmxDs790zCaAy2O7"]),
    mng("rule_close", 204, 60, ["872f2353-8089-4d91-9006-72fcc8b79f92", "87LyNTgIlNkZAGcvzIt5+S", "0009df94-880b-4dab-93de-2dcd72e1b34e", "00Cd+UiAtNq5PeLc1y4bNO"]),
    mng("rule_second", 108, 60, ["ede54cb1-c84f-4d4c-8ef0-61279ff0a416", "ed5UyxyE9NTI7wYSef8KQW", "20411e18-7b2d-4f98-9b78-e691ceba84c4", "20QR4Yey1PmJt45pHOuoTE"]),
    mng("sign_pair", 40, 28, ["5cd9f362-dd6f-4847-b652-0fa983153e25", "5c2fNi3W9IR7ZSD6mDFT4l", "c0c0ffef-6cda-4788-a89f-1eddecc2a83e", "c0wP/vbNpHiKifHt3swqg+"]),
    mng("sign_same", 56, 28, ["a00dfad7-a408-4824-b0a5-ea9dea11316e", "a0DfrXpAhIJLCl6p3qETFu", "579d09aa-814f-4c3e-9985-e1d7d264022f", "57nQmqgU9MPpmF4dfSZAIv"]),
    mng("sign_serial", 72, 28, ["2b139141-9f30-4b1b-a13c-126fbd72b101", "2bE5FBnzBLG6E8Em+9crEB", "7d570b9f-6767-4d3c-a4f6-8d10e2fdbbf4", "7dVwufZ2dNPKT2jRDi/bv0"]),
    mng("logo", 313, 192, ["b5af85be-b480-4439-9adf-2af572ab9c2f", "b5r4W+tIBEOZrfKvVyq5wv", "10478f19-8044-4582-a793-37a91db3b611", "10R48ZgERFgqeTN6kds7YR"]),
    mng("reach", 206, 84, ["2f1f3bdf-cef0-46f8-b1c7-d036ad01d4b5", "2fHzvfzvBG+LHH0DatAdS1", "ba102a2d-0be2-40af-96ad-a29b594ee0ae", "baECotC+JAr5atoptZTuCu"]),
    mng("bingo", 310, 101, ["2577484d-be88-4563-8c77-3a4e3814cacc", "25d0hNvohFY4x3Ok44FMrM", "5ff5d772-8b93-40ab-b013-d9c57c67035f", "5f9ddyi5NAq7AT2cV8ZwNf"]),
    mng("burst_logo", 394, 100, ["3d73a13e-ee8b-443b-b349-485eb41cf806", "3dc6E+7otEO7NJSF60HPgG", "7eb1c55c-efc9-4362-926a-0beafd58932b", "7escVc78lDYpJqC+r9WJMr"]),
    mng("heavensgate_logo", 760, 206, ["519b684b-0155-471a-9651-a3bf75c74e6c", "51m2hLAVVHGpZRo791x05s", "fd09a374-eacb-458c-8b59-68c8fbd52d2f", "fdCaN06stFjItZaMj71S0v"]),
    mng("icon_practice", 68, 42, ["263d8103-f2c7-4786-8f18-761f8f10f697", "26PYED8sdHho8Ydh+PEPaX", "a4fb9cb8-8677-45e2-bfe8-a675056f1bb9", "a4+5y4hndF4r/opnUFbxu5"]),
    mng("icon_practice_big", 133, 79, ["e7fbc5fc-6d6f-450b-bfac-83a358b21b03", "e7+8X8bW9FC7+sg6NYshsD", "7b177207-7a76-4601-ba21-b3f64b9ad101", "7bF3IHenZGAbohs/ZLmtEB"]),
    mng("vs_role_player", 365, 62, ["8a3c30da-3e66-487f-9bd7-70dc04f51771", "8aPDDaPmZIf5vXcNwE9Rdx", "ea6f483d-e1fb-473a-ae29-8aeb13a12672", "eab0g94ftHOq4piusToSZy"]),
    mng("tutorial_slide1", 826, 440, ["1e4b948b-532f-40d7-83d3-46a2feacea4f", "1eS5SLUy9A14PTRqL+rOpP", "1111da8a-cfaf-4b48-a74e-27e228479fe9", "11EdqKz69LSKdOJ+IoR5/p"], "jpg"),
    mng("tutorial_slide2", 826, 440, ["64ae871d-3060-48a7-9df6-05f8b688d27b", "64rocdMGBIp532Bfi2iNJ7", "de06903c-c59c-4421-9ebd-c47f1feddca6", "deBpA8xZxEIZ69xH8f7dym"], "jpg"),
    mng("tutorial_slide3", 826, 440, ["0670a132-c1c0-4451-9912-d55fe6d5f4ee", "06cKEywcBEUZkS1V/m1fTu", "0e560a80-d074-4800-8aed-2e948e7b6ea5", "0eVgqA0HRIAIrtLpSOe26l"], "jpg"),
    mng("tutorial_slide4", 826, 440, ["9229ed11-7edc-40ce-b5ef-8ab74189d11a", "92Ke0RftxAzrXvirdBidEa", "c623fe0a-7770-4673-9d85-f33fb3d96c3f", "c6I/4Kd3BGc52F8z+z2Ww/"], "jpg"),
    eve("btn_ex_event_normal", 116, 85, ["f8f24eff-1e4e-4864-9ef0-cb42686bcc7e", "f88k7/Hk5IZJ7wy0Joa8x+", "e0bc8ffd-2979-4734-b538-daac69702234", "e0vI/9KXlHNLU42qxpcCI0"]),
    eve("btn_ex_event_hard", 120, 87, ["c7a7427d-3b05-475b-8a26-df6aac1c13ea", "c7p0J9OwVHW4om32qsHBPq", "a83febb2-e707-4cae-826d-dc8f67839016", "a8P+uy5wdMroJt3I9ng5AW"]),
    eve("btn_ex_event_VeryHard", 108, 87, ["f2235da7-1387-44d0-84f0-151dce9754fe", "f2I12nE4dE0ITwFR3Ol1T+", "49120ad5-1b02-4550-abcd-eb7b78a47745", "49EgrVGwJFUKvN63t4pHdF"]),
    eve("btn_ex_Ranking", 163, 153, ["5b8c8e15-0e88-45c0-a543-f4544032a690", "5bjI4VDohFwKVD9FRAMqaQ", "fd7070ec-4c85-49f6-aada-bf2db6fc62a9", "fdcHDsTIVJ9qravy22/GKp"]),
    eve("btn_ex_Ranking_detail", 104, 32, ["25644b8e-3739-4bcf-9591-e903e5411e38", "25ZEuONzlLz5WR6QPlQR44", "b0418357-fa55-42ab-ae12-ee1ae3551621", "b0QYNX+lVCq64S7hrjVRYh"]),
    eve("btn_ex_details", 79, 28, ["9e5fa508-6289-4e76-9358-3487a1191ac9", "9eX6UIYolOdpNYNIehGRrJ", "5d32f98d-cb03-4a3b-ac31-7235dce442ff", "5dMvmNywNKO6wxcjXc5EL/"]),
    eve("btn_ex_quest", 132, 79, ["8a7849ad-e5f6-4f7f-a942-ccd85c9f1001", "8aeEmt5fZPf6lCzNhcnxAB", "9731d18e-154d-4ca7-9fda-28b5b79cc7fe", "97MdGOFU1Mp5/aKLW3nMf+"]),
    eve("btn_ex_exchange", 122, 82, ["5f95efb6-246e-407f-b051-29f55d6f34d1", "5fle+2JG5Af7BRKfVdbzTR", "cd5dd642-1b99-4e6e-bf4d-24eb369103c2", "cdXdZCG5lObr9NJOs2kQPC"]),
    eve("btn_ex_event_gacha", 158, 123, ["bbf5adb1-2ce7-4082-b1ba-482eb960895d", "bb9a2xLOdAgrG6SC65YIld", "1c1d4a13-95eb-436f-8d4d-fa9cc77a384c", "1cHUoTletDb41N+pzHejhM"]),
    eve("btn_ex_mission", 82, 75, ["34f546ac-e88c-4524-a38d-ebd82d15a80f", "349Uas6IxFJKON69gtFagP", "5d65c0ae-7c36-4dfa-b582-7a7dda350744", "5dZcCufDZN+rWCen3aNQdE"]),
    eve("btn_ex_story", 82, 74, ["7451c5fb-25ec-49d6-8d15-facf7eb8f1fe", "74UcX7JexJ1o0V+s9+uPH+", "d1b319bd-57f6-4d5e-a66f-48649d2bd8e3", "d1sxm9V/ZNXqZvSGSdK9jj"]),
    eve("btn_ex_attack", 82, 79, ["f0d88bf2-2009-430a-b4a6-8bc4e89dcfbe", "f02IvyIAlDCrSmi8Tonc++", "e1008dac-9612-4063-8c5c-6aab929a33a9", "e1AI2slhJAY4xcaquSmjOp"])
  ]);
  var manifest = Object.freeze(Object.fromEntries(ENTRIES.map((e) => [e.key, e])));
  var byUuid = /* @__PURE__ */ new Map();
  var byName = /* @__PURE__ */ new Map();
  for (const entry of ENTRIES) {
    if (!byName.has(entry.name)) byName.set(entry.name, []);
    byName.get(entry.name).push(entry);
    for (const id of entry.uuids) byUuid.set(id, entry);
  }
  var images = /* @__PURE__ */ new Map();
  var frames = /* @__PURE__ */ new Map();
  var waitingSprites = /* @__PURE__ */ new Map();
  var pendingBuild = /* @__PURE__ */ new Set();
  var retryTimer = null;
  var retryCount = 0;
  var installed = false;
  var boundCc = null;
  function isRendererReady(cc) {
    if (!cc?.Texture2D || !cc?.SpriteFrame) return false;
    if (cc.renderer && typeof cc.renderer.Texture2D !== "function") return false;
    return true;
  }
  function currentSceneName(cc = boundCc || gameWindow.cc) {
    return cc?.director?.getScene?.()?.name || "";
  }
  function matchEntry(frame) {
    if (!frame || frame.__alCustom) return null;
    const hit = byUuid.get(frame._uuid) || byUuid.get(frame._texture?._uuid);
    if (hit) return hit;
    const name = frame.name || frame._name;
    const list = name ? byName.get(name) : null;
    if (!list) return null;
    const sceneName = currentSceneName();
    const orig = typeof frame.getOriginalSize === "function" ? frame.getOriginalSize() : frame._originalSize;
    for (const cand of list) {
      if (cand.scenePrefix && !sceneName.startsWith(cand.scenePrefix)) continue;
      if (orig && (orig.width !== cand.width || orig.height !== cand.height)) continue;
      return cand;
    }
    return null;
  }
  function buildFrame(cc, entry, img) {
    if (frames.has(entry.key)) return frames.get(entry.key);
    if (!isRendererReady(cc) || !img) return null;
    try {
      const tex = new cc.Texture2D();
      if (typeof tex.initWithElement === "function") tex.initWithElement(img);
      else tex._image = img;
      const wPx = img.naturalWidth || img.width || entry.width;
      const hPx = img.naturalHeight || img.height || entry.height;
      const rect = cc.Rect ? new cc.Rect(0, 0, wPx, hPx) : { x: 0, y: 0, width: wPx, height: hPx };
      const offset = cc.Vec2 ? new cc.Vec2(0, 0) : { x: 0, y: 0 };
      const size = cc.Size ? new cc.Size(entry.width, entry.height) : { width: entry.width, height: entry.height };
      const sf = new cc.SpriteFrame(tex, rect, false, offset, size);
      sf.name = entry.name + "_zhcn";
      sf.__alCustom = true;
      frames.set(entry.key, sf);
      return sf;
    } catch {
      return null;
    }
  }
  function applyBuiltFrame(cc, entry, sf) {
    const pending = waitingSprites.get(entry.key);
    if (pending) {
      waitingSprites.delete(entry.key);
      for (const sprite of pending) {
        if (sprite && sprite.isValid !== false && matchEntry(sprite._spriteFrame)?.key === entry.key) {
          sprite.spriteFrame = sf;
        }
      }
    }
  }
  function schedulePendingBuild() {
    if (retryTimer || !pendingBuild.size || retryCount >= 60) return;
    const run = () => {
      retryTimer = null;
      retryCount++;
      flushPendingBuilds(boundCc || gameWindow.cc);
      if (pendingBuild.size && retryCount < 60) schedulePendingBuild();
    };
    retryTimer = typeof gameWindow.setTimeout === "function" ? gameWindow.setTimeout(run, 100) : null;
  }
  function flushPendingBuilds(cc) {
    if (!pendingBuild.size || !isRendererReady(cc)) return false;
    let built = false;
    for (const entry of [...pendingBuild]) {
      const img = images.get(entry.key);
      if (!img || !img.complete || !(img.naturalWidth > 0 || img.width > 0)) continue;
      const sf = buildFrame(cc, entry, img);
      if (sf) {
        pendingBuild.delete(entry.key);
        applyBuiltFrame(cc, entry, sf);
        built = true;
      }
    }
    if (built) refreshTextures(cc);
    return built;
  }
  function preloadEntry(entry) {
    if (images.has(entry.key) || typeof gameWindow.Image !== "function") return images.get(entry.key);
    const img = new gameWindow.Image();
    img.crossOrigin = "anonymous";
    images.set(entry.key, img);
    img.onload = () => {
      const cc = boundCc || gameWindow.cc;
      if (!cc) {
        pendingBuild.add(entry);
        schedulePendingBuild();
        return;
      }
      const sf = buildFrame(cc, entry, img);
      if (!sf) {
        pendingBuild.add(entry);
        schedulePendingBuild();
        return;
      }
      pendingBuild.delete(entry);
      applyBuiltFrame(cc, entry, sf);
      refreshTextures(cc);
    };
    img.onerror = () => {
      pendingBuild.delete(entry);
      images.delete(entry.key);
    };
    img.src = entry.url;
    return img;
  }
  function preloadForScene(sceneName) {
    if (!sceneName) return;
    for (const entry of ENTRIES) {
      if (entry.scenePrefix && sceneName.startsWith(entry.scenePrefix)) preloadEntry(entry);
    }
  }
  function resolveReplacement(cc, frame, sprite) {
    const entry = matchEntry(frame);
    if (!entry) return null;
    if (frames.has(entry.key)) return frames.get(entry.key);
    const img = preloadEntry(entry);
    if (img && img.complete && (img.naturalWidth > 0 || img.width > 0)) {
      return buildFrame(cc, entry, img);
    }
    if (sprite) {
      if (!waitingSprites.has(entry.key)) waitingSprites.set(entry.key, /* @__PURE__ */ new Set());
      waitingSprites.get(entry.key).add(sprite);
    }
    return null;
  }
  function refreshTextures(cc = boundCc || gameWindow.cc) {
    if (!cc?.Sprite) return;
    if (pendingBuild.size && isRendererReady(cc)) {
      for (const entry of [...pendingBuild]) {
        const img = images.get(entry.key);
        if (!img || !img.complete || !(img.naturalWidth > 0 || img.width > 0)) continue;
        const sf = buildFrame(cc, entry, img);
        if (sf) {
          pendingBuild.delete(entry);
          applyBuiltFrame(cc, entry, sf);
        }
      }
    }
    const scene = cc.director?.getScene?.();
    if (!scene) return;
    preloadForScene(scene.name);
    const stack = [scene];
    while (stack.length) {
      const node = stack.pop();
      if (!node || node.isValid === false) continue;
      for (const c of node._components || []) {
        if (c && c.isValid !== false && c instanceof cc.Sprite && c._spriteFrame) {
          const rep = resolveReplacement(cc, c._spriteFrame, c);
          if (rep && c._spriteFrame !== rep) c.spriteFrame = rep;
        }
      }
      for (const child of node.children || []) stack.push(child);
    }
  }
  function installTextures(cc) {
    if (!cc) return false;
    boundCc = cc;
    for (const entry of ENTRIES) if (entry.eager) preloadEntry(entry);
    preloadForScene(currentSceneName(cc));
    if (installed) return true;
    if (!cc.Sprite?.prototype) return true;
    const p = cc.Sprite.prototype;
    const d = Object.getOwnPropertyDescriptor(p, "spriteFrame");
    if (!d?.set || !d.configurable) return false;
    Object.defineProperty(p, "spriteFrame", {
      ...d,
      set(frame) {
        const rep = resolveReplacement(cc, frame, this);
        d.set.call(this, rep ?? frame);
      }
    });
    const apply = p._applySpriteFrame;
    if (typeof apply === "function") {
      p._applySpriteFrame = function(oldFrame) {
        const rep = resolveReplacement(cc, this._spriteFrame, this);
        if (rep && this._spriteFrame !== rep) this._spriteFrame = rep;
        return apply.call(this, oldFrame);
      };
    }
    const enable = p.onEnable;
    p.onEnable = function(...args) {
      if (this._spriteFrame) {
        const rep = resolveReplacement(cc, this._spriteFrame, this);
        if (rep && this._spriteFrame !== rep) this._spriteFrame = rep;
      }
      return enable?.apply(this, args);
    };
    installed = true;
    refreshTextures(cc);
    return true;
  }
  var textureStats = () => ({ installed, entries: ENTRIES.length, loaded: frames.size });

  // client/src/settings-ui.mjs
  var CSS = `
:host{all:initial;font-family:"FZZhengHei_Web","Microsoft YaHei UI","PingFang SC",system-ui,sans-serif;font-size:12px;line-height:1.5;color:#edf3fb}
*{box-sizing:border-box}
button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.al-trigger{position:fixed;left:0;top:56px;z-index:2147483640;width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;border:1px solid rgba(116,215,199,.48);background:rgba(16,23,35,.86);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 3px 12px rgba(0,0,0,.42);transform:translateX(-15px);opacity:.52;user-select:none;transition:transform .28s cubic-bezier(.22,1,.36,1),opacity .24s ease,background-color .24s ease,border-color .24s ease,box-shadow .24s ease}
.al-trigger:hover,.al-trigger.is-open{transform:translateX(8px);opacity:1;border-color:rgba(116,215,199,.92);background:rgba(19,30,46,.96);box-shadow:0 4px 16px rgba(116,215,199,.28),0 3px 10px rgba(0,0,0,.45)}
.al-trigger.is-running{border-color:rgba(43,184,159,.85);opacity:.78}
.al-trigger.is-hidden{display:none}
.al-gear{transition:transform .45s cubic-bezier(.22,1,.36,1);transform-origin:center}
.al-trigger:hover .al-gear,.al-trigger.is-open .al-gear{transform:rotate(60deg)}
.al-dot{position:absolute;right:1px;top:1px;width:6px;height:6px;border-radius:50%;background:#2bb89f;box-shadow:0 0 6px #2bb89f;display:none}
.al-trigger.is-running .al-dot{display:block}
.al-popover{position:fixed;left:46px;top:54px;z-index:2147483641;width:316px;max-width:calc(100vw - 58px);max-height:calc(100vh - 66px);overflow-y:auto;padding:12px;border-radius:12px;border:1px solid rgba(116,215,199,.32);background:rgba(15,22,34,.95);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#edf3fb;box-shadow:0 14px 36px rgba(0,0,0,.55);transform-origin:top left;opacity:0;transform:translateX(-6px) scale(.97);pointer-events:none;transition:opacity .2s ease,transform .22s cubic-bezier(.22,1,.36,1)}
.al-popover.is-open{opacity:1;transform:translateX(0) scale(1);pointer-events:auto}
.al-popover.no-badge{left:15px}
.row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.head{padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
.brand{display:flex;align-items:center;gap:7px;font-weight:600;color:#f1f5f9}
.status-dot{width:7px;height:7px;border-radius:50%;background:#34d399;flex-shrink:0}
.close{color:#94a3b8;padding:2px 6px;border-radius:5px}
.close:hover{color:#fff;background:rgba(255,255,255,.08)}
.sync-bar{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.1);color:#cbd5e1}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#5eead4;font-weight:600}
.btn-subtle{padding:4px 10px;border-radius:6px;background:rgba(255,255,255,.1);color:#f1f5f9;transition:background-color .15s}
.btn-subtle:hover:not(:disabled){background:rgba(255,255,255,.16)}
.btn-subtle:disabled{opacity:.45;cursor:not-allowed}
.btn-primary{padding:4px 10px;border-radius:6px;background:#2dd4bf;color:#0f172a;font-weight:600;transition:filter .15s}
.btn-primary:hover:not(:disabled){filter:brightness(1.08)}
.btn-primary:disabled{opacity:.4;cursor:not-allowed}
.section{padding-top:8px;display:flex;flex-direction:column;gap:8px}
.title{font-weight:500;color:#f1f5f9}
.sub{color:#94a3b8;margin-top:2px}
.al-switch{position:relative;width:36px;height:20px;border-radius:999px;background:#2e3b4e;transition:background-color .2s ease;flex-shrink:0}
.al-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#edf3fb;transition:transform .2s cubic-bezier(.22,1,.36,1)}
.al-switch.is-on{background:#2bb89f}
.al-switch.is-on::after{transform:translateX(16px)}
.box{border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}
.box.hidden{display:none}
.consent{border:1px solid rgba(251,113,133,.45);background:rgba(244,63,94,.11)}
.consent-title{color:#fda4af;font-weight:600}
.consent ul{margin:0;padding-left:16px;color:#e2e8f0;display:flex;flex-direction:column;gap:4px;line-height:1.42}
.danger{color:#fda4af;font-weight:600}
.agree{display:flex;align-items:center;gap:7px;color:#f1f5f9;cursor:pointer;padding-top:2px}
.agree input{accent-color:#2dd4bf;margin:0}
.actions{display:flex;justify-content:flex-end;gap:8px;padding-top:2px}
.runner{border:1px solid rgba(45,212,191,.3);background:rgba(20,184,166,.1)}
.bar-wrap{width:100%;height:6px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden}
.bar-fill{height:100%;width:0%;background:#2dd4bf;transition:width .25s ease}
.status-text{color:#5eead4;text-align:right}
.status-warn{color:#fda4af}
`;
  var HTML = `
<button id="alTrigger" type="button" class="al-trigger" title="天使链接汉化设置" aria-label="天使链接汉化设置">
  <span class="al-dot"></span>
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="alGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#74d7c7" />
        <stop offset="100%" stop-color="#acbaff" />
      </linearGradient>
    </defs>
    <circle cx="12" cy="12" r="10.2" stroke="url(#alGrad)" stroke-width="1.35" stroke-opacity="0.55" />
    <path d="M5.2 9.4C3.6 9.8 3.2 11.7 4.4 12.8C3.8 13.7 4.5 14.9 5.8 14.7" stroke="#74d7c7" stroke-width="1.35" stroke-linecap="round" />
    <path d="M18.8 9.4C20.4 9.8 20.8 11.7 19.6 12.8C20.2 13.7 19.5 14.9 18.2 14.7" stroke="#acbaff" stroke-width="1.35" stroke-linecap="round" />
    <g class="al-gear">
      <path d="M12 7.2L12.8 8.4L14.2 8.1L14.5 9.5L15.9 9.9L15.5 11.3L16.6 12L15.5 12.7L15.9 14.1L14.5 14.5L14.2 15.9L12.8 15.6L12 16.8L11.2 15.6L9.8 15.9L9.5 14.5L8.1 14.1L8.5 12.7L7.4 12L8.5 11.3L8.1 9.9L9.5 9.5L9.8 8.1L11.2 8.4L12 7.2Z" stroke="url(#alGrad)" stroke-width="1.35" stroke-linejoin="round" fill="rgba(116,215,199,0.14)" />
      <circle cx="12" cy="12" r="2.1" fill="#edf3fb" />
    </g>
  </svg>
</button>
<div id="alPopover" class="al-popover" role="dialog" aria-label="天使链接汉化设置">
  <div class="row head">
    <div class="brand"><span class="status-dot"></span><span>天使链接汉化 v${VERSION}</span></div>
    <button id="btnClose" type="button" class="close" aria-label="关闭">✕</button>
  </div>
  <div class="row sync-bar">
    <div>本地词库 <span id="dictCount" class="mono">0</span> 条</div>
    <button id="btnSync" type="button" class="btn-subtle">立即同步</button>
  </div>
  <div class="section">
    <div class="row">
      <div>
        <div class="title">补全缺失剧情（实验性）</div>
        <div class="sub">默认关闭 · 仅读取已解锁且云端缺失的剧情</div>
      </div>
      <button id="storySwitch" type="button" class="al-switch" aria-label="开启补全缺失剧情"></button>
    </div>
    <div id="consentBox" class="box consent hidden">
      <div class="consent-title">⚠️ 开启前请务必阅读风险提示</div>
      <ul>
        <li>仅读取当前账号已解锁且云端缺失的剧情文件，不修改存档、领取钻石、上传账号信息等隐私行为。</li>
        <li>虽已做请求限速并在服务器拒绝时自动暂停，但仍属于非官方自动请求，<span class="danger">存在被官方限流、风控，严重甚至封号的潜在风险</span>，请自行评估。</li>
      </ul>
      <label class="agree">
        <input id="chkAgree" type="checkbox" />
        <span>我已知晓上述风险</span>
      </label>
      <div class="actions">
        <button id="btnCancelConsent" type="button" class="btn-subtle">取消</button>
        <button id="btnConfirmConsent" type="button" class="btn-primary" disabled>确认开启</button>
      </div>
    </div>
    <div id="runnerBox" class="box runner hidden">
      <div class="row">
        <span id="missingText">等待游戏加载数据</span>
        <span id="statusText" class="status-text">待命</span>
      </div>
      <div class="bar-wrap"><div id="barFill" class="bar-fill"></div></div>
      <div class="row">
        <span id="progressText" class="sub">本轮已补齐 0 话</span>
        <button id="btnRun" type="button" class="btn-primary">开始补全</button>
      </div>
    </div>
  </div>
</div>
`;
  function installSettingsUI({ sync, harvester, onManualSync, notify }) {
    let mounted = false;
    let isOpen = false;
    let badgeHidden = Boolean(get("hide_floating_badge", false));
    let toggleMenuId = null;
    let openMenuId = null;
    let host = null;
    let els = null;
    function syncMenu(initial = false) {
      if (typeof GM_registerMenuCommand !== "function") return;
      const canUnregister = typeof GM_unregisterMenuCommand === "function";
      if (!initial && !canUnregister) return;
      if (canUnregister) {
        if (toggleMenuId != null) {
          try {
            GM_unregisterMenuCommand(toggleMenuId);
          } catch {
          }
          toggleMenuId = null;
        }
        if (openMenuId != null) {
          try {
            GM_unregisterMenuCommand(openMenuId);
          } catch {
          }
          openMenuId = null;
        }
      }
      const label = canUnregister ? badgeHidden ? "⬜ 显示悬浮球" : "✅ 显示悬浮球" : "显示/隐藏悬浮球";
      toggleMenuId = GM_registerMenuCommand(label, () => setBadgeHidden(!badgeHidden, { announce: true }));
      openMenuId = GM_registerMenuCommand("⚙️ 打开汉化设置", () => setOpen(!isOpen));
    }
    function setBadgeHidden(next, { announce = false } = {}) {
      badgeHidden = Boolean(next);
      set("hide_floating_badge", badgeHidden);
      if (badgeHidden) isOpen = false;
      syncMenu(false);
      render();
      if (announce) {
        notify?.push(
          badgeHidden ? "已隐藏悬浮球（可在油猴菜单中重新开启）" : "已显示悬浮球",
          "#03A9F4",
          2600
        );
      }
    }
    function render(state = harvester.getState()) {
      if (!els) return;
      const stats = sync.stats();
      els.dictCount.textContent = Number(stats.dictionary || 0).toLocaleString("en-US");
      els.trigger.classList.toggle("is-open", isOpen);
      els.trigger.classList.toggle("is-running", state.running);
      els.trigger.classList.toggle("is-hidden", badgeHidden);
      els.popover.classList.toggle("is-open", isOpen);
      els.popover.classList.toggle("no-badge", badgeHidden);
      els.storySwitch.classList.toggle("is-on", state.enabled);
      if (state.enabled) {
        els.consentBox.classList.add("hidden");
        els.runnerBox.classList.remove("hidden");
      } else {
        els.runnerBox.classList.add("hidden");
      }
      if (!state.ready) {
        els.missingText.textContent = "等待进入游戏加载数据";
      } else {
        els.missingText.textContent = `已解锁且云端缺失：${state.candidateCount} 话`;
      }
      els.statusText.textContent = state.statusText || "待命";
      const warn = ["cooldown", "token_expired", "error", "maintenance"].includes(state.phase);
      els.statusText.className = warn ? "status-text status-warn" : "status-text";
      const pct = state.sessionTarget > 0 ? Math.min(100, Math.round(state.sessionChecked / state.sessionTarget * 100)) : state.phase === "done" ? 100 : 0;
      els.barFill.style.width = `${pct}%`;
      els.progressText.textContent = state.sessionTarget > 0 ? `本轮已补齐 ${state.sessionFound} / ${state.sessionTarget} 话` : `本轮已补齐 ${state.sessionFound} 话`;
      if (state.running) {
        els.btnRun.textContent = "暂停";
        els.btnRun.disabled = false;
      } else if (state.phase === "cooldown") {
        els.btnRun.textContent = "冷却中";
        els.btnRun.disabled = true;
      } else if (state.phase === "done") {
        els.btnRun.textContent = "重新检测";
        els.btnRun.disabled = !state.ready;
      } else {
        els.btnRun.textContent = state.sessionFound > 0 && state.candidateCount > 0 ? "继续补全" : "开始补全";
        els.btnRun.disabled = !state.ready;
      }
    }
    function setOpen(next) {
      isOpen = !!next;
      if (isOpen && harvester.getState().enabled && harvester.getState().ready && !harvester.getState().running) {
        harvester.fetchMissingList(false).then(() => render()).catch(() => {
        });
      }
      render();
    }
    function mount() {
      if (mounted || !gameWindow.document?.body || typeof gameWindow.document.createElement !== "function") return false;
      const probe = gameWindow.document.createElement("div");
      if (typeof probe.attachShadow !== "function" || typeof probe.addEventListener !== "function") return false;
      mounted = true;
      host = probe;
      host.id = "angel-link-settings-host";
      const shadow = host.attachShadow({ mode: "open" });
      const style = gameWindow.document.createElement("style");
      style.textContent = CSS;
      const wrap = gameWindow.document.createElement("div");
      wrap.innerHTML = HTML;
      shadow.appendChild(style);
      shadow.appendChild(wrap);
      gameWindow.document.body.appendChild(host);
      const $ = (id) => shadow.getElementById(id);
      els = {
        trigger: $("alTrigger"),
        popover: $("alPopover"),
        btnClose: $("btnClose"),
        dictCount: $("dictCount"),
        btnSync: $("btnSync"),
        storySwitch: $("storySwitch"),
        consentBox: $("consentBox"),
        chkAgree: $("chkAgree"),
        btnCancelConsent: $("btnCancelConsent"),
        btnConfirmConsent: $("btnConfirmConsent"),
        runnerBox: $("runnerBox"),
        missingText: $("missingText"),
        statusText: $("statusText"),
        barFill: $("barFill"),
        progressText: $("progressText"),
        btnRun: $("btnRun")
      };
      els.trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        setOpen(!isOpen);
      });
      els.btnClose.addEventListener("click", () => setOpen(false));
      els.popover.addEventListener("click", (e) => e.stopPropagation());
      gameWindow.document.addEventListener?.("click", (e) => {
        if (isOpen && !e?.composedPath?.().includes(host)) setOpen(false);
      });
      els.btnSync.addEventListener("click", async () => {
        if (els.btnSync.disabled) return;
        els.btnSync.disabled = true;
        els.btnSync.textContent = "同步中…";
        try {
          await onManualSync?.();
          els.btnSync.textContent = "已同步 ✓";
        } catch {
          els.btnSync.textContent = "同步失败";
        } finally {
          render();
          setTimeout(() => {
            if (!els) return;
            els.btnSync.disabled = false;
            els.btnSync.textContent = "立即同步";
          }, 1400);
        }
      });
      els.storySwitch.addEventListener("click", () => {
        const st = harvester.getState();
        if (st.enabled) {
          harvester.setEnabled(false);
          els.consentBox.classList.add("hidden");
        } else {
          els.chkAgree.checked = false;
          els.btnConfirmConsent.disabled = true;
          els.consentBox.classList.toggle("hidden");
        }
        render();
      });
      els.chkAgree.addEventListener("change", () => {
        els.btnConfirmConsent.disabled = !els.chkAgree.checked;
      });
      els.btnCancelConsent.addEventListener("click", () => {
        els.consentBox.classList.add("hidden");
      });
      els.btnConfirmConsent.addEventListener("click", () => {
        if (!els.chkAgree.checked) return;
        harvester.setEnabled(true);
        render();
      });
      els.btnRun.addEventListener("click", () => {
        const st = harvester.getState();
        if (st.running) harvester.stop();
        else harvester.start({ manual: true });
      });
      harvester.subscribe(render);
      render();
      return true;
    }
    if (gameWindow.document?.readyState === "complete" || gameWindow.document?.readyState === "interactive") mount();
    else if (typeof gameWindow.addEventListener === "function") {
      gameWindow.addEventListener("DOMContentLoaded", mount);
      gameWindow.addEventListener("load", mount);
    }
    if (typeof gameWindow.addEventListener === "function") {
      gameWindow.addEventListener("keydown", (e) => {
        if (!e.ctrlKey || !e.altKey || e.repeat) return;
        if (e.code === "KeyS" || e.key?.toLowerCase() === "s") {
          e.preventDefault?.();
          setOpen(!isOpen);
        }
      });
    }
    syncMenu(true);
    return { mount, setOpen, render, setBadgeHidden, isOpen: () => isOpen, isBadgeHidden: () => badgeHidden };
  }

  // client/src/diagnostics.mjs
  function installDiagnostics(sync, stories, cocos, harvester) {
    const api = {
      getStats: () => ({ ...sync.stats(), textures: textureStats(), harvester: harvester?.getState?.() }),
      getUnverified: sync.getUnverified,
      getStoryUrls: stories.stats,
      auditScene: cocos.auditScene
    };
    gameWindow.__ANGEL_LINK_DIAGNOSTICS__ = api;
    let hud, timer;
    function draw() {
      const s = api.getStats(), story = stories.stats();
      hud.textContent = "AngelicLink " + s.version + "   " + s.syncState + "\n词典 " + s.dictionary + "   待上传 " + s.pendingSources + "\n剧情地址 " + story.sent.length + "   待确认 " + story.pending.length + "\n当前未译 " + api.auditScene().length + "   未验证 " + s.unverified;
    }
    gameWindow.addEventListener("keydown", (e) => {
      if (!e.ctrlKey || !e.altKey || e.repeat) return;
      if (e.code === "KeyU" || e.key?.toLowerCase() === "u") {
        sync.uploadRawTexts(true);
        stories.flush();
      }
      if (e.code === "KeyD" || e.key?.toLowerCase() === "d") {
        if (hud) {
          clearInterval(timer);
          hud.remove();
          hud = null;
          return;
        }
        hud = gameWindow.document.createElement("pre");
        hud.style.cssText = "position:fixed;right:14px;top:12px;background:#111e2ef0;color:#a6f4e2;z-index:2147483647;padding:14px;line-height:1.7;pointer-events:none;border-radius:10px";
        gameWindow.document.body.appendChild(hud);
        draw();
        timer = setInterval(draw, 1500);
      }
    });
  }

  // client/src/index.mjs
  function start() {
    try {
      purgeLegacyGmStorage();
    } catch {
    }
    const notify = createNotifier();
    notify.push("天使链接汉化启动中...", "#E91E63", 3e3);
    notify.push("by mrrockist", "#9C27B0", 2500);
    const dict = dictionary(), matcher = createMatcher(dict);
    let cocosRef = null, settingsRef = null;
    const dictReady = hydrateDict(dict, (loaded) => {
      matcher.reset(loaded);
      cocosRef?.refreshScene?.();
      settingsRef?.render?.();
    }).catch(() => dict);
    const sync = createSync(dict, matcher, notify, dictReady);
    const stories = createStoryCollector(request, notify);
    const catalog = createCatalogSync(request);
    let netApi = null;
    const harvester = createStoryHarvester({
      requestApi: request,
      stories,
      notify,
      rawFetch: (...args) => (netApi?.rawFetch || gameWindow.fetch).apply(gameWindow, args),
      ensureStoryMaster: () => netApi?.ensureStoryMaster?.()
    });
    const cocos = installCocos(matcher, sync.sample, installTextures, refreshTextures);
    cocosRef = cocos;
    const network = installNetwork({ matcher, stories, catalog, harvester, onStoryTranslated: cocos.markTranslatedStory, dictReady, ...sync });
    netApi = network;
    const syncWithCloud = () => sync.syncWithCloud(cocos.refreshScene);
    const settingsUI = installSettingsUI({ sync, harvester, onManualSync: syncWithCloud, notify });
    settingsRef = settingsUI;
    syncWithCloud().finally(() => settingsUI.render());
    sync.checkVersion();
    installDiagnostics(sync, stories, cocos, harvester);
    setInterval(syncWithCloud, 3e5);
    setInterval(network.recoverMessagePackResources, 3e5);
    if (gameWindow.__ANGEL_LINK_TEST_HOOKS__) Object.assign(gameWindow.__ANGEL_LINK_TEST_HOOKS__, {
      translate: matcher.translate,
      getDictionaryTranslation: matcher.translate,
      syncWithCloud,
      uploadRawTexts: sync.uploadRawTexts,
      flushStoryUrls: stories.flush,
      flushCatalogSync: catalog.flush,
      createNotifier,
      installCocosTextHooks: cocos.install,
      refreshCocosSceneText: cocos.refreshScene,
      harvester,
      settingsUI,
      ...network
    });
  }
  if (gameWindow.location.href.includes("/game/pc/start/")) start();
})();
