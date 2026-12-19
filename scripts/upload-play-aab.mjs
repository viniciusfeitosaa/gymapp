#!/usr/bin/env node
/**
 * Upload AAB para Google Play (teste interno, fechado ou produção).
 *
 * Requer secrets/google-play-service-account.json com permissão de release
 * no Play Console (Configurações → Acesso à API).
 *
 * Uso:
 *   node scripts/upload-play-aab.mjs
 *   node scripts/upload-play-aab.mjs --track production --notes "Push FCM + SSO aluno"
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSign } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaults = {
  aab: resolve(root, 'releases/GymCode-release.aab'),
  mapping: resolve(root, 'releases/GymCode-release-mapping.txt'),
  package: 'com.mygymcode.app',
  track: 'internal',
  json: resolve(root, 'secrets/google-play-service-account.json'),
  notes: 'Gym Code 1.0.7 — push FCM nativo, SSO aluno Google, correções gerais.',
};

function parseArgs(argv) {
  const opts = { ...defaults };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--aab') opts.aab = resolve(argv[++i]);
    else if (arg === '--mapping') opts.mapping = resolve(argv[++i]);
    else if (arg === '--track') opts.track = argv[++i];
    else if (arg === '--json') opts.json = resolve(argv[++i]);
    else if (arg === '--notes') opts.notes = argv[++i];
    else if (arg === '--package') opts.package = argv[++i];
    else if (arg === '--help' || arg === '-h') {
      console.log(`Uso: node scripts/upload-play-aab.mjs [--track internal|alpha|beta|production] [--notes "..."]`);
      process.exit(0);
    }
  }
  return opts;
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const sign = createSign('RSA-SHA256');
  sign.update(unsigned);
  sign.end();
  const signature = sign
    .sign(sa.private_key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const jwt = `${unsigned}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`OAuth falhou: ${data.error_description || data.error || res.status}`);
  }
  return data.access_token;
}

async function api(token, url, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...headers,
    },
    body,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg = json?.error?.message || json?.raw || res.statusText;
    throw new Error(`${method} ${url} → ${res.status}: ${msg}`);
  }
  return json;
}

async function main() {
  const opts = parseArgs(process.argv);

  if (!existsSync(opts.json)) {
    console.error(`❌ Service account não encontrada: ${opts.json}`);
    console.error('');
    console.error('Para upload automático:');
    console.error('  1. Google Cloud → IAM → Conta de serviço → baixar JSON');
    console.error('  2. Play Console → Configurações → Acesso à API → vincular projeto');
    console.error('  3. Convidar o e-mail da service account com permissão de release');
    console.error('  4. ./scripts/setup-google-play-billing.sh /caminho/chave.json');
    console.error('  5. node scripts/upload-play-aab.mjs');
    process.exit(1);
  }

  if (!existsSync(opts.aab)) {
    console.error(`❌ AAB não encontrado: ${opts.aab}`);
    console.error('Rode: cd frontend && npm run mobile:bundle:android');
    process.exit(1);
  }

  const sa = JSON.parse(readFileSync(opts.json, 'utf8'));
  console.log(`→ Service account: ${sa.client_email}`);
  console.log(`→ Package: ${opts.package}`);
  console.log(`→ AAB: ${opts.aab}`);
  console.log(`→ Track: ${opts.track}`);

  const token = await getAccessToken(sa);
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${opts.package}`;

  const edit = await api(token, `${base}/edits`, { method: 'POST' });
  const editId = edit.id;
  console.log(`→ Edit criado: ${editId}`);

  const aabBuffer = readFileSync(opts.aab);

  const bundleRes = await api(
    token,
    `${base}/edits/${editId}/bundles?uploadType=media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: aabBuffer,
    }
  );
  const versionCode = bundleRes.versionCode;
  console.log(`→ Bundle enviado: versionCode ${versionCode}`);

  if (existsSync(opts.mapping)) {
    const mappingBuffer = readFileSync(opts.mapping);
    await api(
      token,
      `${base}/edits/${editId}/deobfuscationFiles/${versionCode}?uploadType=media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: mappingBuffer,
      }
    );
    console.log('→ mapping.txt enviado');
  }

  const release = {
    status: 'completed',
    versionCodes: [Number(versionCode)],
    releaseNotes: [{ language: 'pt-BR', text: opts.notes }],
  };

  await api(token, `${base}/edits/${editId}/tracks/${opts.track}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track: opts.track, releases: [release] }),
  });
  console.log(`→ Track "${opts.track}" atualizado`);

  await api(token, `${base}/edits/${editId}:commit`, { method: 'POST' });
  console.log('');
  console.log(`✓ Versão ${versionCode} publicada no track "${opts.track}".`);
  console.log('  Play Console → Teste e lançamento → aguarde processamento (~5–15 min).');
}

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  process.exit(1);
});
