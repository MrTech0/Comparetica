import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = 'MrTech0/Comparetica';
const feed = 'updates/latest.json';
const targets = ['windows-x86_64', 'windows-x86_64-msvc', 'win64'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function versionParts(version) {
  check(
    typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version),
    'Versión estable no válida.',
  );
  return version.split('.').map(BigInt);
}

function requireNewer(version, previous) {
  const prior = versionParts(previous);
  const next = versionParts(version);
  const index = next.findIndex((value, i) => value !== prior[i]);
  check(index !== -1 && next[index] > prior[index], 'La versión debe superar a la anterior.');
}

function api(gh, route, body) {
  const args = ['api', 'repos/' + repo + '/' + route];
  if (body) args.push('--method', 'POST', '--input', '-');
  return JSON.parse(gh(args, body));
}

function checkLatestVersion(gh, version) {
  const previous = api(gh, 'releases/latest').tag_name;
  check(previous.startsWith('v'), 'Etiqueta anterior no válida.');
  requireNewer(version, previous.slice(1));
}

function installerName(version) {
  return `Comparetica_${version}_x64.msi`;
}

function verifyAssets(gh, text) {
  const { version, source_commit, msi_sha256, platforms } = JSON.parse(text);
  const tag = 'v' + version;
  const installer = installerName(version);
  check(api(gh, 'commits/refs/tags/' + tag).sha === source_commit, 'La etiqueta ha cambiado desde la compilación.');
  const release = JSON.parse(gh(['release', 'view', tag, '--json', 'tagName,isDraft,isPrerelease,assets']));
  check(release.tagName === tag && !release.isPrerelease, 'El borrador no corresponde a la etiqueta.');
  const expected = new Map([
    [installer, msi_sha256],
    [installer + '.sig', sha256(platforms['windows-x86_64'].signature)],
    ['latest.json', sha256(text)],
  ]);
  for (const [name, hash] of expected) {
    const asset = release.assets.find(item => item.name === name);
    check(
      asset?.state === 'uploaded' && asset.size > 0 && asset.digest === 'sha256:' + hash,
      'Falta el archivo o no coincide su huella SHA-256: ' + name,
    );
  }
  return release;
}

// Crear la referencia es el último paso. La propuesta solo contiene el JSON y nunca sobrescribe una rama.
function propose(gh, base, tag, content) {
  const branch = 'updates/' + tag;
  const tree = api(gh, 'git/trees', {
    base_tree: base.commit.tree.sha,
    tree: [{ path: feed, mode: '100644', type: 'blob', content }],
  });
  const commit = api(gh, 'git/commits', {
    message: 'chore: update signed installer metadata for ' + tag,
    tree: tree.sha,
    parents: [base.sha],
  });
  api(gh, 'git/refs', { ref: 'refs/heads/' + branch, sha: commit.sha });
  return `https://github.com/${repo}/compare/main...${branch}?expand=1`;
}

export function prepareUpdate(root, tag, commit, gh) {
  const { version } = JSON.parse(read(join(root, 'src-tauri/tauri.conf.json')));
  check(tag === 'v' + version, 'La etiqueta no coincide con la versión de Tauri.');
  const path = join(root, feed);
  requireNewer(version, JSON.parse(read(path)).version);
  checkLatestVersion(gh, version);
  const base = api(gh, 'commits/refs/heads/main');
  check(base.sha === commit, 'La compilación debe corresponder al último commit de main.');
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
  const signature = read(msi + '.sig').trim();
  check(signature && Buffer.from(signature, 'base64').toString('base64') === signature, 'Firma ausente o inválida.');
  const notes = read(join(root, 'RELEASE_NOTES.md'))
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .join(' ');
  check(notes, 'Faltan las notas de la versión.');
  const url = `https://github.com/${repo}/releases/download/${tag}/${installer}`;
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
  return propose(gh, base, tag, text);
}

export function publishUpdate(root, branch, gh) {
  const text = read(join(root, feed));
  const { version } = JSON.parse(text);
  versionParts(version);
  const tag = 'v' + version;
  check(branch === 'updates/' + tag, 'La rama integrada no corresponde a esta versión.');
  const current = api(gh, 'contents/' + feed + '?ref=main');
  check(
    Buffer.from(current.content, 'base64').toString('utf8') === text,
    'El archivo no coincide con el vigente en main.',
  );
  const release = verifyAssets(gh, text);
  if (!release.isDraft) return;
  checkLatestVersion(gh, version);
  gh(['release', 'edit', tag, '--tag', tag, '--verify-tag', '--draft=false', '--latest']);
}

function github(args, body) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    env: { ...process.env, GH_REPO: repo },
    input: JSON.stringify(body),
    maxBuffer: 8 * 1024 * 1024,
  });
}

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
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const link = prepareUpdate(process.cwd(), GITHUB_REF_NAME, commit, github);
    appendFileSync(
      GITHUB_STEP_SUMMARY,
      `Borrador verificado. [Abrir la solicitud de integración de ${GITHUB_REF_NAME}](${link}) y solicitar revisión. La publicación espera la integración en main.\n`,
    );
  } else if (mode === 'publish' && GITHUB_EVENT_NAME === 'pull_request' && GITHUB_REF === 'refs/heads/main') {
    publishUpdate(process.cwd(), GITHUB_HEAD_REF, github);
  } else {
    throw new Error('Operación o referencia de publicación no válida.');
  }
}
