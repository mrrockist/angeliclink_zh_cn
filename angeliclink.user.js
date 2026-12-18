// ==UserScript==
// @name         angeliclink translate zhcn
// @name:zh-CN   天使链接简体中文汉化
// @name:zh-TW   天使鏈接簡體中文漢化
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  DMM Game エンジェリックリンク (天使链接) 汉化脚本
// @description:zh-CN DMM Game エンジェリックリンク (天使链接) 汉化脚本
// @description:zh-TW DMM Game エンジェリックリンク (天使鏈接) 漢化腳本
// @author       mrrockist
// @match        https://ancl.jp/*
// @icon         https://p.dmm.com/p/general/favicon.ico
// @grant        GM_setValue
// @grant        GM_getValue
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
  var VERSION = "2.0.0";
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
  function get(key, fallback) {
    return typeof GM_getValue === "function" ? GM_getValue(PREFIX + key, fallback) : fallback;
  }
  function set(key, value) {
    if (typeof GM_setValue === "function") GM_setValue(PREFIX + key, value);
  }
  function dictionary() {
    let dict = get("local_dict", {});
    if (!get("bootstrapped", false)) {
      if (!Object.keys(dict).length && typeof GM_getValue === "function") {
        const legacy = GM_getValue("angel_link_local_dict", {});
        if (legacy && typeof legacy === "object" && !Array.isArray(legacy)) {
          dict = { ...legacy };
          set("local_dict", dict);
        }
      }
      set("bootstrapped", true);
    }
    return Object.assign(/* @__PURE__ */ Object.create(null), dict);
  }

  // client/src/matcher.mjs
  var normalize = (s) => s.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[ \t\u00a0\u3000]+$/gm, "");
  var variant = (s) => normalize(s).replace(/^[ \u3000\u00a0]+/gm, "").replace(/[ \u00a0\u3000]+/g, " ").replace(/[~〜]/g, "～").replace(/\?/g, "？").replace(/!/g, "！").replace(/：/g, ":");
  var tag = /(<\/?(?:color|c|b|i|u|size|outline|br)(?:[=\s][^<>]*)?\/?>)/ig;
  function template(key, cn) {
    const groups = /* @__PURE__ */ new Map();
    const pattern = key.split(/(\$\d+)/g).map((part) => {
      if (!/^\$\d+$/.test(part)) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (groups.has(part)) return "(?:\\" + groups.get(part) + ")";
      groups.set(part, groups.size + 1);
      return "([\\s\\S]+?)";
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
  function createSync(dict, matcher, notify) {
    const pushMsg = (text, color, duration) => notify?.push(text, color, duration);
    const submitted = new Set(get("submitted", []).slice(-8e3)), queue = /* @__PURE__ */ new Map();
    const samples = new Map(get("unverified", []).filter((r) => r?.kind !== "local-json").slice(-500).map((r) => [r.text, r]));
    let lastSync = get("last_sync", 0), persistedSync = lastSync, lastDictPersistAt = Date.now(), dirtyDictCount = 0, firstSyncDone = false;
    let syncing = false, uploading = false, timer, sampleTimer, dirty = false, retry = 0, batchCap = 80;
    let syncState = "idle", uploadState = "idle", droppedInvalid = 0;
    function flushDict(force = false) {
      if (!force && !dirtyDictCount) return;
      set("local_dict", dict);
      if (lastSync > persistedSync) {
        persistedSync = lastSync;
        set("last_sync", lastSync);
      }
      dirtyDictCount = 0;
      lastDictPersistAt = Date.now();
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
        if (submitted.size > 8e3) {
          const keep = [...submitted].slice(-8e3);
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
          if (loaded || matcher.size() < 5e3 || dirtyDictCount >= 200 || Date.now() - lastDictPersistAt >= 18e5) flushDict(true);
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
    function persist() {
      set("story_urls_queue", [...queue.values()]);
    }
    function schedule() {
      if (!busy && !timer && queue.size) timer = setTimeout(() => {
        timer = null;
        flush();
      }, Math.min(3e5, 2e3 * 2 ** failures));
    }
    async function flush() {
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
        if (data.inserted > 0) notify?.push(data.inserted > 1 ? `✨ 发现 ${data.inserted} 话新剧情，稍后自动翻译` : "✨ 发现新剧情，稍后自动翻译", "#4CAF50", 3500);
      } catch {
        failures = Math.min(failures + 1, 8);
      } finally {
        busy = false;
        schedule();
      }
    }
    schedule();
    return { inspect, remember, flush, stats: () => ({ sent: [...sent], pending: [...queue.values()].map((r) => ({ ...r })), failures }) };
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
  function installNetwork({ matcher, stories, catalog, collect, persist }) {
    const seen = /* @__PURE__ */ new WeakSet(), xhrInfo = /* @__PURE__ */ new WeakMap(), buffers = /* @__PURE__ */ new WeakSet();
    const storyTexts = /* @__PURE__ */ new Map();
    let storyTextBytes = 0;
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
          if (translated !== void 0) row[field] = translated;
        }
      }
    }
    function walkMaster(root, source) {
      if (!root || typeof root !== "object") return;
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
    function responseData(result, url, transport, info = {}, replace = true, rawText = null) {
      if (!result || typeof result !== "object" || seen.has(result)) return;
      seen.add(result);
      if (info?.st_id || result.result?.story_id) {
        stories.remember(info?.st_id ?? result.params?.st_id ?? result.result?.st_id ?? result.st_id, result.result?.story_id);
      }
      if (url.pathname.startsWith("/game/api/")) return;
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
        for (const [r, h] of Object.entries(value.result?.resources || {})) {
          if (MSGPACK_RESOURCES.has(r) && /^[a-f0-9]{48}$/.test(h)) manifest2.set(r, h);
        }
        if (manifest2.size && !retry) retry = setTimeout(() => {
          retry = null;
          recoverMessagePackResources();
        }, 15e3);
      } else {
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
          if (storyLocation(url) && gameWindow.TextDecoder) {
            const decodedText = new gameWindow.TextDecoder().decode(result);
            responseData(nativeParse(decodedText), url, transport.replace("msgpack", "text"), info, false, decodedText);
          } else binary(result, url, contentType, transport, info);
        } else if (typeof result === "string") {
          if (!storyLocation(url) && !url.pathname.startsWith("/game/api/")) return;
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
      let st_id;
      try {
        const raw = typeof input === "string" ? input : input?.url ?? String(input);
        const url = allowed(raw);
        const headers = init?.headers || input?.headers;
        const header = (key) => headers?.get?.(key) ?? headers?.[key] ?? headers?.[key.toLowerCase()];
        if (url && (/Story[./]getStoryId/i.test(url.pathname) || header("X-Class") === "Story" && header("X-Func") === "getStoryId")) {
          st_id = decode(init?.body)?.params?.st_id;
        }
      } catch {
      }
      const res = await originalFetch.apply(this, arguments);
      if (st_id) fetchInfo.set(res, { st_id });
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
    if (!xhr) return { recoverMessagePackResources };
    const { open, send, setRequestHeader } = xhr;
    xhr.open = function(method, url, ...args) {
      xhrInfo.set(this, { url: String(url) });
      return open.call(this, method, url, ...args);
    };
    if (setRequestHeader) xhr.setRequestHeader = function(key, value) {
      const info = xhrInfo.get(this);
      if (info && /^x-(class|func)$/i.test(key)) info[key.toLowerCase()] = value;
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
    return { recoverMessagePackResources };
  }

  // client/src/cocos-hook.mjs
  var MNG_OVERRIDES = Object.freeze({ "メイン": "字组", "レッド": "红宝牌", "ボーナス": "明宝牌", "ゲーム": "局", "用語": "术语" });
  function isOpponentNameComponent(component) {
    let node = component.node;
    for (const name of ["TxtDetail", "TitName", "Background", "QST_match_Enemy"]) {
      if (node?.name !== name) return false;
      node = node.parent;
    }
    for (let depth = 0; node && depth < 32; depth++, node = node.parent) if (node.name === "QST_match") return true;
    return false;
  }
  function installCocos(matcher, sample, installTextures2, refreshTextures2) {
    const sources = /* @__PURE__ */ new WeakMap(), installed2 = /* @__PURE__ */ new WeakSet(), assemblers = /* @__PURE__ */ new WeakSet();
    let cocosRenderDepth = 0, listening = false;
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
      if (typeof source !== "string" || isOpponentNameComponent(component)) {
        sources.delete(component);
        return guarded(setter, component, [source]);
      }
      const sceneName = gameWindow.cc?.director?.getScene?.()?.name || "";
      const rendered = (sceneName.startsWith("MNG_") && Object.hasOwn(MNG_OVERRIDES, source) ? MNG_OVERRIDES[source] : matcher.translate(source)) ?? source;
      sources.set(component, { source, rendered });
      return guarded(setter, component, [rendered]);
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
    const fontName = "FZZhengHei_Web";
    const fontUrl = "https://raw.githubusercontent.com/mrrockist/angeliclink_zh_cn/assets/方正正中黑_GBK.ttf";
    const fontBackupUrl = "https://raw.githubusercontent.com/jiecaobai/backup/main/方正正中黑_GBK.ttf";
    const fontStack = `"${fontName}", "方正正中黑_GBK", "方正正中黑简体", "SimHei", "黑体", "Microsoft YaHei", sans-serif`;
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
    return { refreshScene, auditScene, install };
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
    mng("tutorial_slide4", 826, 440, ["9229ed11-7edc-40ce-b5ef-8ab74189d11a", "92Ke0RftxAzrXvirdBidEa", "c623fe0a-7770-4673-9d85-f33fb3d96c3f", "c6I/4Kd3BGc52F8z+z2Ww/"], "jpg")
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
  var installed = false;
  var boundCc = null;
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
    if (!cc?.Texture2D || !cc?.SpriteFrame || !img) return null;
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
  }
  function preloadEntry(entry) {
    if (images.has(entry.key) || typeof gameWindow.Image !== "function") return images.get(entry.key);
    const img = new gameWindow.Image();
    img.crossOrigin = "anonymous";
    images.set(entry.key, img);
    img.onload = () => {
      if (!boundCc) return;
      const sf = buildFrame(boundCc, entry, img);
      if (!sf) return;
      const pending = waitingSprites.get(entry.key);
      if (pending) {
        waitingSprites.delete(entry.key);
        for (const sprite of pending) {
          if (sprite && sprite.isValid !== false && matchEntry(sprite._spriteFrame)?.key === entry.key) {
            sprite.spriteFrame = sf;
          }
        }
      }
      refreshTextures(boundCc);
    };
    img.onerror = () => {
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

  // client/src/diagnostics.mjs
  function installDiagnostics(sync, stories, cocos) {
    const api = {
      getStats: () => ({ ...sync.stats(), textures: textureStats() }),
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
    const notify = createNotifier();
    notify.push("天使链接汉化启动中...", "#E91E63", 3e3);
    notify.push("by mrrockist", "#9C27B0", 2500);
    const dict = dictionary(), matcher = createMatcher(dict), sync = createSync(dict, matcher, notify);
    const stories = createStoryCollector(request, notify);
    const catalog = createCatalogSync(request);
    const cocos = installCocos(matcher, sync.sample, installTextures, refreshTextures);
    const network = installNetwork({ matcher, stories, catalog, ...sync });
    const syncWithCloud = () => sync.syncWithCloud(cocos.refreshScene);
    syncWithCloud();
    sync.checkVersion();
    installDiagnostics(sync, stories, cocos);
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
      ...network
    });
  }
  if (gameWindow.location.href.includes("/game/pc/start/")) start();
})();
