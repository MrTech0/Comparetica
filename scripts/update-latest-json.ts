import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type JsonObject = Record<string, unknown>;
type GitHub = (args: string[], body?: JsonObject) => string;

const repo = 'MrTech0/Comparetica';
const feed = 'updates/latest.json';
const targets = ['windows-x86_64', 'windows-x86_64-msvc', 'win64'];
const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown) {
  check(isRecord(value), 'Se esperaba un objeto JSON.');
  return value;
}

function parseObject(text: string) {
  return record(JSON.parse(text));
}

function requiredText(value: unknown, field: string) {
  check(typeof value === 'string' && value.length > 0, 'Falta un valor válido para ' + field + '.');
  return value;
}

function stableVersion(version: unknown) {
  check(
    typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version),
    'Versión estable no válida.',
  );
  return version;
}

function requireNewer(version: string, previous: unknown) {
  const prior = stableVersion(previous).split('.').map(BigInt);
  const next = stableVersion(version).split('.').map(BigInt);
  const index = next.findIndex((value, i) => value !== prior[i]);
  const before = prior[index];
  const after = next[index];
  check(before !== undefined && after !== undefined && after > before, 'La versión debe superar a la anterior.');
}

function api(gh: GitHub, route: string, body?: JsonObject) {
  const args = ['api', 'repos/' + repo + '/' + route];
  if (body) args.push('--method', 'POST', '--input', '-');
  return parseObject(gh(args, body));
}

function checkLatestVersion(gh: GitHub, version: string) {
  const previous = api(gh, 'releases/latest').tag_name;
  check(typeof previous === 'string' && previous.startsWith('v'), 'Etiqueta anterior no válida.');
  requireNewer(version, previous.slice(1));
}

function installerName(version: string) {
  return `Comparetica_${version}_x64.msi`;
}

function installerUrl(version: string) {
  return `https://github.com/${repo}/releases/download/v${version}/${installerName(version)}`;
}

function signatureText(value: unknown) {
  const signature = requiredText(value, 'firma');
  check(Buffer.from(signature, 'base64').toString('base64') === signature, 'Firma en base64 no válida.');
  return signature;
}

function windowsSignature(value: unknown, version: string) {
  const platforms = record(value);
  // Un destino adicional, como windows-x86_64-msi, podría tener prioridad sobre el que se ha comprobado.
  check(Object.keys(platforms).length === targets.length, 'Destinos de actualización inesperados.');
  const signature = signatureText(record(platforms['windows-x86_64']).signature);
  const url = installerUrl(version);
  for (const target of targets) {
    const entry = platforms[target];
    check(isRecord(entry), 'Falta el destino ' + target + '.');
    check(entry.url === url, 'URL del instalador incorrecta para ' + target + '.');
    check(entry.signature === signature, 'La firma de ' + target + ' difiere de windows-x86_64.');
  }
  return signature;
}

function verifyAssets(gh: GitHub, text: string) {
  const manifest = parseObject(text);
  const version = stableVersion(manifest.version);
  const source = requiredText(manifest.source_commit, 'source_commit');
  const installerHash = requiredText(manifest.msi_sha256, 'msi_sha256');
  const signature = windowsSignature(manifest.platforms, version);
  const tag = 'v' + version;
  const installer = installerName(version);
  check(api(gh, 'commits/refs/tags/' + tag).sha === source, 'La etiqueta ha cambiado desde la compilación.');
  const release = parseObject(gh(['release', 'view', tag, '--json', 'tagName,isDraft,isPrerelease,assets']));
  check(release.tagName === tag && release.isPrerelease === false, 'El borrador no corresponde a la etiqueta.');
  check(typeof release.isDraft === 'boolean', 'Estado de borrador no válido.');
  check(Array.isArray(release.assets), 'Falta la lista de archivos.');
  const assets = release.assets.map(record);
  const expected = new Map([
    [installer, installerHash],
    [installer + '.sig', sha256(signature)],
    ['latest.json', sha256(text)],
  ]);
  for (const [name, hash] of expected) {
    const asset = assets.find(item => item.name === name);
    check(
      asset?.state === 'uploaded' &&
        typeof asset.size === 'number' &&
        asset.size > 0 &&
        asset.digest === 'sha256:' + hash,
      'Falta el archivo o no coincide su huella SHA-256: ' + name,
    );
  }
  return { isDraft: release.isDraft };
}

// Crear la referencia es el último paso. La propuesta solo contiene el JSON y nunca sobrescribe una rama.
function propose(gh: GitHub, base: { sha: string; tree: string }, tag: string, content: string) {
  const branch = 'updates/' + tag;
  const tree = api(gh, 'git/trees', {
    base_tree: base.tree,
    tree: [{ path: feed, mode: '100644', type: 'blob', content }],
  });
  const commit = api(gh, 'git/commits', {
    message: 'chore: update signed installer metadata for ' + tag,
    tree: requiredText(tree.sha, 'tree.sha'),
    parents: [base.sha],
  });
  api(gh, 'git/refs', { ref: 'refs/heads/' + branch, sha: requiredText(commit.sha, 'commit.sha') });
  return `https://github.com/${repo}/compare/main...${branch}?expand=1`;
}

export function prepareUpdate(root: string, tag: string, commit: string, gh: GitHub) {
  const version = stableVersion(parseObject(read(join(root, 'src-tauri/tauri.conf.json'))).version);
  check(tag === 'v' + version, 'La etiqueta no coincide con la versión de Tauri.');
  const path = join(root, feed);
  requireNewer(version, parseObject(read(path)).version);
  checkLatestVersion(gh, version);
  const base = api(gh, 'commits/refs/heads/main');
  check(base.sha === commit, 'La compilación debe corresponder al último commit de main.');
  const tree = requiredText(record(record(base.commit).tree).sha, 'commit.tree.sha');
  check(api(gh, 'commits/refs/tags/' + tag).sha === commit, 'La etiqueta no corresponde a la compilación.');

  const installer = installerName(version);
  const msi = join(root, 'src-tauri/target/release/bundle/msi', installer);
  const localized = msi.slice(0, -4) + '_en-US.msi';
  if (existsSync(localized)) {
    check(!existsSync(msi) && !existsSync(msi + '.sig') && existsSync(localized + '.sig'), 'MSI ambiguo o sin firma.');
    renameSync(localized, msi);
    renameSync(localized + '.sig', msi + '.sig');
  }
  const bytes = readFileSync(msi);
  check(bytes.length > 0, 'El MSI está vacío.');
  const signature = signatureText(read(msi + '.sig').trim());
  const notes = read(join(root, 'RELEASE_NOTES.md'))
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .join(' ');
  check(notes, 'Faltan las notas de la versión.');
  const url = installerUrl(version);
  const manifest = {
    version,
    notes: notes.length > 200 ? notes.slice(0, 197) + '...' : notes,
    pub_date: new Date().toISOString(),
    platforms: Object.fromEntries(targets.map(target => [target, { signature, url }])),
    source_commit: commit,
    msi_sha256: sha256(bytes),
  };
  const text = JSON.stringify(manifest, null, 2) + '\n';
  // La firma distribuida y la que usa Tauri deben tener exactamente los mismos bytes.
  writeFileSync(msi + '.sig', signature);
  writeFileSync(path, text);
  gh([
    'release',
    'create',
    tag,
    msi,
    msi + '.sig',
    path,
    '--draft',
    '--verify-tag',
    '--title',
    'Comparetica ' + tag,
    '--notes-file',
    join(root, 'RELEASE_NOTES.md'),
  ]);
  check(verifyAssets(gh, text).isDraft, 'La publicación ya no es un borrador.');
  return propose(gh, { sha: commit, tree }, tag, text);
}

export function publishUpdate(root: string, branch: string, gh: GitHub) {
  const text = read(join(root, feed));
  const version = stableVersion(parseObject(text).version);
  const tag = 'v' + version;
  check(branch === 'updates/' + tag, 'La rama integrada no corresponde a esta versión.');
  const current = api(gh, 'contents/' + feed + '?ref=main');
  check(
    typeof current.content === 'string' && Buffer.from(current.content, 'base64').toString('utf8') === text,
    'El archivo no coincide con el vigente en main.',
  );
  const release = verifyAssets(gh, text);
  if (!release.isDraft) return;
  checkLatestVersion(gh, version);
  gh(['release', 'edit', tag, '--tag', tag, '--verify-tag', '--draft=false', '--latest']);
}

const github: GitHub = (args, body) => {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    env: { ...process.env, GH_REPO: repo },
    input: JSON.stringify(body),
    maxBuffer: 8 * 1024 * 1024,
  });
};

if (import.meta.main) {
  const {
    GITHUB_ACTIONS,
    GITHUB_EVENT_NAME,
    GITHUB_REPOSITORY,
    GITHUB_REF,
    GITHUB_REF_NAME,
    GITHUB_HEAD_REF,
    GITHUB_STEP_SUMMARY,
  } = process.env;
  check(
    GITHUB_ACTIONS === 'true' && GITHUB_REPOSITORY === repo,
    'Se requiere una ejecución de publicación del repositorio.',
  );
  const mode = process.argv[2];
  if (mode === 'prepare' && GITHUB_EVENT_NAME === 'push' && GITHUB_REF === 'refs/tags/' + GITHUB_REF_NAME) {
    check(GITHUB_REF_NAME && GITHUB_STEP_SUMMARY, 'Faltan la etiqueta o el destino del resumen de Actions.');
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const link = prepareUpdate(process.cwd(), GITHUB_REF_NAME, commit, github);
    appendFileSync(
      GITHUB_STEP_SUMMARY,
      `Borrador verificado. [Abrir la solicitud de integración de ${GITHUB_REF_NAME}](${link}) y solicitar revisión. La publicación espera la integración en main.\n`,
    );
  } else if (mode === 'publish' && GITHUB_EVENT_NAME === 'pull_request' && GITHUB_REF === 'refs/heads/main') {
    check(GITHUB_HEAD_REF, 'Falta la rama integrada.');
    publishUpdate(process.cwd(), GITHUB_HEAD_REF, github);
  } else {
    throw new Error('Operación o referencia de publicación no válida.');
  }
}
