#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGzip, gunzipSync } from 'node:zlib';

const DEFAULT_API_BASE = 'https://api.cloudflare.com/client/v4';

function parseBool(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  return !new Set(['false', '0', 'off', 'no']).has(String(value).trim().toLowerCase());
}

function parsePositiveInt(value, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function requiredEnv(env, name) {
  const v = String(env[name] ?? '').trim();
  if (!v) throw new Error(`缺少必填环境变量：${name}`);
  return v;
}

function formatCst(unixSec) {
  return new Date((unixSec + 8 * 3600) * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' CST';
}

function formatMiB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MiB';
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url, init, { fetchImpl = fetch, maxAttempts = 4, timeoutMs = 45000 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      if (res.ok && json && json.success !== false) return json;
      const retryable = res.status === 429 || res.status >= 500;
      const detail = json?.errors?.map(e => `${e.code ?? ''}:${e.message ?? ''}`).join('; ') || text.slice(0, 300);
      const err = new Error(`Cloudflare API HTTP ${res.status}: ${detail}`);
      if (!retryable || attempt === maxAttempts) throw err;
      lastErr = err;
    } catch (err) {
      if (attempt === maxAttempts || /Cloudflare API HTTP 4(?!29)/.test(String(err?.message || ''))) throw err;
      lastErr = err;
    }
    await sleep(Math.min(10000, 1000 * 2 ** (attempt - 1)));
  }
  throw lastErr;
}

async function d1Query({ apiBase, accountId, databaseId, token, sql, params = [], fetchImpl = fetch }) {
  const url = `${apiBase}/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;
  const payload = await fetchJsonWithRetry(
    url,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sql, params }),
    },
    { fetchImpl }
  );
  const first = Array.isArray(payload.result) ? payload.result[0] : payload.result;
  if (!first || first.success === false || !Array.isArray(first.results)) {
    throw new Error(`D1 查询返回异常结构（database=${databaseId}）`);
  }
  return first.results;
}

async function kvPut({ apiBase, accountId, namespaceId, token, key, body, contentType, fetchImpl = fetch }) {
  const url = `${apiBase}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/values/${encodeURIComponent(key)}`;
  const maxAttempts = 4;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': contentType,
        },
        body,
        signal: AbortSignal.timeout(120000),
      });
      if (res.ok) return;
      const detail = (await res.text()).slice(0, 300);
      const err = new Error(`KV PUT ${key} HTTP ${res.status}: ${detail}`);
      if ((res.status !== 429 && res.status < 500) || attempt === maxAttempts) throw err;
      lastErr = err;
    } catch (err) {
      if (attempt === maxAttempts || /HTTP 4(?!29)/.test(String(err?.message || ''))) throw err;
      lastErr = err;
    }
    await sleep(Math.min(10000, 1000 * 2 ** (attempt - 1)));
  }
  throw lastErr;
}

function writeChunk(stream, chunk) {
  return new Promise((resolve, reject) => {
    const ok = stream.write(chunk, err => {
      if (err) reject(err);
    });
    if (ok) resolve();
    else stream.once('drain', resolve);
  });
}

export async function buildSnapshot(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const apiBase = String(options.apiBase || env.CF_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const token = options.token || requiredEnv(env, 'CF_API_TOKEN');
  const accountId = options.accountId || requiredEnv(env, 'CF_ACCOUNT_ID');
  const v2DbId = options.v2DbId || requiredEnv(env, 'CF_D1_V2_DATABASE_ID');
  const v1DbId = options.v1DbId ?? String(env.CF_D1_V1_DATABASE_ID || '').trim();
  const includeV1Fallback = options.includeV1Fallback ?? parseBool(env.INCLUDE_V1_FALLBACK, true);
  const publishToKv = options.publishToKv ?? parseBool(env.PUBLISH_TO_KV, false);
  const kvNamespaceId = options.kvNamespaceId ?? String(env.CF_KV_NAMESPACE_ID || '').trim();
  const outDir = path.resolve(options.outDir || env.OUT_DIR || 'dist');
  const pageSize = parsePositiveInt(options.pageSize ?? env.PAGE_SIZE, 5000);
  const minEntries = parsePositiveInt(options.minEntries ?? env.MIN_ENTRIES, 100000);
  const gzipLevel = Math.min(9, Math.max(1, parsePositiveInt(options.gzipLevel ?? env.GZIP_LEVEL, 9)));
  const ts = options.nowSec ?? Math.floor(Date.now() / 1000);

  if (publishToKv && !kvNamespaceId) {
    throw new Error('启用 PUBLISH_TO_KV 时必须提供 CF_KV_NAMESPACE_ID');
  }

  await mkdir(outDir, { recursive: true });
  const gzPath = path.join(outDir, 'snapshot.json.gz');
  const metaPath = path.join(outDir, 'snapshot-meta.json');
  const notesPath = path.join(outDir, 'release-notes.md');

  const gzip = createGzip({ level: gzipLevel });
  const out = createWriteStream(gzPath);
  const rawHash = createHash('sha256');
  const finished = new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
    gzip.on('error', reject);
  });
  gzip.pipe(out);

  let rawBytes = 0;
  let first = true;
  let buf = '';

  async function writeRaw(text) {
    const chunk = Buffer.from(text, 'utf8');
    rawBytes += chunk.length;
    rawHash.update(chunk);
    await writeChunk(gzip, chunk);
  }

  async function flushBuf(force = false) {
    if ((!force && buf.length < 65536) || !buf) return;
    const chunk = buf;
    buf = '';
    await writeRaw(chunk);
  }

  let v2Entries = 0;
  let v1FallbackEntries = 0;
  let tombstones = 0;
  let deletions = 0;
  const seen = new Set();

  async function emit(jp, cn) {
    buf += (first ? '' : ',') + JSON.stringify(jp) + ':' + JSON.stringify(cn);
    first = false;
    if (buf.length >= 65536) await flushBuf(true);
  }

  await writeRaw(`{"_update_time":${ts},"data":{`);

  // Pass 1: V2 active translations + status=-2 tombstones (identical to angel-link-api/src/v2/sync.mjs).
  let lastId = 0;
  for (;;) {
    const rows = await d1Query({
      apiBase,
      accountId,
      databaseId: v2DbId,
      token,
      sql: 'SELECT id, jp_text, cn_text, status FROM translations WHERE id > ? AND (status >= 1 OR status = -2) ORDER BY id LIMIT ?',
      params: [lastId, pageSize],
      fetchImpl,
    });
    for (const row of rows) {
      if (row.status === -2) {
        if (typeof row.jp_text === 'string') {
          seen.add(row.jp_text);
          tombstones++;
        }
      } else if (typeof row.jp_text === 'string' && typeof row.cn_text === 'string' && row.cn_text) {
        if (!seen.has(row.jp_text)) {
          seen.add(row.jp_text);
          await emit(row.jp_text, row.cn_text);
          v2Entries++;
        }
      }
      lastId = Number(row.id);
    }
    if (rows.length < pageSize) break;
  }

  // Pass 2: optional V1 fallback entries absent from V2 and tombstones/deletions.
  const effectiveV1Fallback = Boolean(includeV1Fallback && v1DbId);
  if (effectiveV1Fallback) {
    const delRows = await d1Query({
      apiBase,
      accountId,
      databaseId: v2DbId,
      token,
      sql: 'SELECT jp_text FROM translation_deletions',
      fetchImpl,
    });
    for (const row of delRows) {
      if (typeof row.jp_text === 'string') {
        seen.add(row.jp_text);
        deletions++;
      }
    }

    let v1Id = 0;
    for (;;) {
      const rows = await d1Query({
        apiBase,
        accountId,
        databaseId: v1DbId,
        token,
        sql: "SELECT id, jp_text, cn_text FROM translations WHERE id > ? AND status >= 1 AND cn_text IS NOT NULL AND trim(cn_text) != '' ORDER BY id LIMIT ?",
        params: [v1Id, pageSize],
        fetchImpl,
      });
      for (const row of rows) {
        if (typeof row.jp_text === 'string' && typeof row.cn_text === 'string' && row.cn_text && !seen.has(row.jp_text)) {
          seen.add(row.jp_text);
          await emit(row.jp_text, row.cn_text);
          v1FallbackEntries++;
        }
        v1Id = Number(row.id);
      }
      if (rows.length < pageSize) break;
    }
  }

  buf += '}}';
  await flushBuf(true);
  gzip.end();
  await finished;

  const totalEntries = v2Entries + v1FallbackEntries;
  if (totalEntries < minEntries) {
    throw new Error(`导出词条数过少（${totalEntries} < 最低保护阈值 ${minEntries}），已中止发布以防覆盖坏包`);
  }

  // Read back and verify gzip + JSON integrity before publishing anywhere.
  const gzBuf = await readFile(gzPath);
  const gzStat = await stat(gzPath);
  const gzHash = createHash('sha256').update(gzBuf).digest('hex');
  const rawBuf = gunzipSync(gzBuf);
  if (rawBuf.length !== rawBytes) {
    throw new Error(`解压字节数校验失败：预期 ${rawBytes}，实测 ${rawBuf.length}`);
  }
  const parsed = JSON.parse(rawBuf.toString('utf8'));
  if (parsed._update_time !== ts || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('回读快照 JSON 结构校验失败');
  }
  const parsedCount = Object.keys(parsed.data).length;
  if (parsedCount !== totalEntries) {
    throw new Error(`回读词条数校验失败：预期 ${totalEntries}，实测 ${parsedCount}`);
  }

  let publishedToKv = false;
  if (publishToKv) {
    await kvPut({
      apiBase,
      accountId,
      namespaceId: kvNamespaceId,
      token,
      key: 'v2_snapshot_data_gz',
      body: gzBuf,
      contentType: 'application/octet-stream',
      fetchImpl,
    });
    await kvPut({
      apiBase,
      accountId,
      namespaceId: kvNamespaceId,
      token,
      key: 'v2_snapshot_version',
      body: String(ts),
      contentType: 'text/plain; charset=utf-8',
      fetchImpl,
    });
    publishedToKv = true;
  }

  const meta = {
    schema_version: 2,
    snapshot_version: ts,
    built_at_utc: new Date(ts * 1000).toISOString(),
    built_at_cst: formatCst(ts),
    include_v1_fallback: effectiveV1Fallback,
    entries: totalEntries,
    v2_entries: v2Entries,
    v1_fallback_entries: v1FallbackEntries,
    tombstones,
    deletions,
    raw_bytes: rawBytes,
    gzip_bytes: gzStat.size,
    sha256_gz: gzHash,
    sha256_raw: rawHash.digest('hex'),
    published_to_kv: publishedToKv,
    format: 'gzip(json:{"_update_time":number,"data":Record<string,string>})',
  };

  await writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');

  const releaseNotes = [
    '## AngelicLink 2.0 词库最新快照',
    '',
    `- **快照版本（\`_update_time\`）**：\`${meta.snapshot_version}\``,
    `- **构建时间**：${meta.built_at_cst}（\`${meta.built_at_utc}\`）`,
    `- **总词条数**：**${meta.entries.toLocaleString('en-US')}**（2.0 主库 ${meta.v2_entries.toLocaleString('en-US')} 条${meta.include_v1_fallback ? ` + 1.0 兜底 ${meta.v1_fallback_entries.toLocaleString('en-US')} 条` : '，未合并 1.0 兜底'}）`,
    `- **压缩包大小（\`snapshot.json.gz\`）**：${formatMiB(meta.gzip_bytes)}（\`${meta.gzip_bytes.toLocaleString('en-US')} B\`）`,
    `- **解压后 JSON 大小**：${formatMiB(meta.raw_bytes)}（\`${meta.raw_bytes.toLocaleString('en-US')} B\`）`,
    `- **\`snapshot.json.gz\` SHA-256**：\`${meta.sha256_gz}\``,
    `- **同步写入线上 Cloudflare KV**：${meta.published_to_kv ? '是' : '否（仅备份至 GitHub Release，线上基础包仍由 Worker 维护）'}`,
    '',
    '### 附件说明',
    '- `snapshot.json.gz`：完整 Gzip 压缩词库 JSON（结构与线上 `/api/v2/snapshot` 一致）。',
    '- `snapshot-meta.json`：本次构建的元数据与校验哈希。',
    '',
  ].join('\n');

  await writeFile(notesPath, releaseNotes, 'utf8');
  return { meta, gzPath, metaPath, notesPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  buildSnapshot()
    .then(({ meta }) => {
      console.log(JSON.stringify(meta, null, 2));
    })
    .catch(err => {
      console.error('Snapshot build failed:', err?.message || err);
      process.exitCode = 1;
    });
}
