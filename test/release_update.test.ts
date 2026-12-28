import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { prepareUpdate, publishUpdate } from '../scripts/update-latest-json.ts';

const tag = 'v0.10.0';
const sha = 'a'.repeat(40);
const installer = 'Comparetica_0.10.0_x64.msi';
const signature = Buffer.from('firma de prueba').toString('base64');
const digest = (data: string | Buffer) => 'sha256:' + createHash('sha256').update(data).digest('hex');

type GitHub = Parameters<typeof prepareUpdate>[3];
interface Fixture {
  root: string;
  feed: string;
  bundle: string;
  head: string;
  tagged: string;
  latest: string;
  proposed: string;
  approved: string;
  writes: string[];
  release: {
    tagName: string;
    isDraft: boolean | string;
    isPrerelease: boolean;
    assets: { name: string; state: string; digest: string; size: number }[];
  };
  gh: GitHub;
  prepare(): string;
  publish(): void;
}
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'comparetica-update-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bundle = join(root, 'src-tauri/target/release/bundle/msi');
  const feed = join(root, 'updates/latest.json');
  mkdirSync(bundle, { recursive: true });
  mkdirSync(join(root, 'updates'));
  writeFileSync(feed, JSON.stringify({ version: '0.9.9' }));
  writeFileSync(join(root, 'src-tauri/tauri.conf.json'), JSON.stringify({ version: '0.10.0' }));
  writeFileSync(join(root, 'RELEASE_NOTES.md'), '# Cambios\n\nMejoras de prueba.');
  writeFileSync(join(bundle, installer), 'MSI ficticio');
  writeFileSync(join(bundle, installer + '.sig'), signature + '\n');

  // Todas las operaciones de GitHub se resuelven aquí, incluso al ejecutar las pruebas en Actions.
  const state: Fixture = {
    root,
    feed,
    bundle,
    head: sha,
    tagged: sha,
    latest: 'v0.9.9',
    writes: [],
    proposed: '',
    approved: '',
    release: { tagName: tag, isDraft: true, isPrerelease: false, assets: [] },
    prepare: () => prepareUpdate(root, tag, sha, state.gh),
    publish: () => publishUpdate(root, 'updates/' + tag, state.gh),
    gh: (args, body) => {
      const [command, operation] = args;
      if (command === 'api') {
        const route = operation.replace('repos/MrTech0/Comparetica/', '');
        if (route === 'commits/refs/heads/main')
          return JSON.stringify({ sha: state.head, commit: { tree: { sha: 'base' } } });
        if (route === 'commits/refs/tags/' + tag) return JSON.stringify({ sha: state.tagged });
        if (route === 'releases/latest') return JSON.stringify({ tag_name: state.latest });
        if (route === 'contents/updates/latest.json?ref=main') {
          return JSON.stringify({ content: Buffer.from(state.approved || '').toString('base64') });
        }
        assert.ok(body);
        assert.ok(args.includes('--input'));
        state.writes.push(route);
        if (route === 'git/trees') {
          assert.equal(body.base_tree, 'base');
          assert.ok(Array.isArray(body.tree));
          assert.equal(body.tree.length, 1);
          const entry: unknown = body.tree[0];
          assert.ok(
            entry &&
              typeof entry === 'object' &&
              'path' in entry &&
              'content' in entry &&
              typeof entry.content === 'string',
          );
          assert.equal(entry.path, 'updates/latest.json');
          state.proposed = entry.content;
          return '{"sha":"tree"}';
        }
        if (route === 'git/commits') {
          assert.deepEqual(body.parents, [sha]);
          assert.equal(body.tree, 'tree');
          return '{"sha":"proposal"}';
        }
        if (route === 'git/refs') {
          assert.deepEqual(body, { ref: 'refs/heads/updates/' + tag, sha: 'proposal' });
          return '{}';
        }
      }
      assert.equal(command, 'release');
      assert.equal(args[2], tag);
      if (operation === 'view') return JSON.stringify(state.release);
      assert.ok(args.includes('--verify-tag'));
      state.writes.push(operation);
      if (operation === 'create') {
        assert.ok(args.includes('--draft'));
        state.release.assets = args.slice(3, 6).map(file => {
          const bytes = readFileSync(file);
          return { name: basename(file), state: 'uploaded', digest: digest(bytes), size: bytes.length };
        });
      } else {
        assert.equal(operation, 'edit');
        assert.ok(args.includes('--tag'));
        assert.equal(args[args.indexOf('--tag') + 1], tag);
        assert.ok(args.includes('--draft=false') && args.includes('--latest'));
        state.release.isDraft = false;
        state.latest = tag;
      }
      return '';
    },
  };
  return state;
}

test('el catálogo del repositorio ofrece el mismo MSI y la misma firma a los tres destinos de Windows', () => {
  const { version, platforms } = JSON.parse(readFileSync('updates/latest.json', 'utf8'));
  const { signature: published } = platforms['windows-x86_64'];
  assert.ok(published);
  assert.equal(Buffer.from(published, 'base64').toString('base64'), published);
  const url = `https://github.com/MrTech0/Comparetica/releases/download/v${version}/Comparetica_${version}_x64.msi`;
  const target = { url, signature: published };
  assert.deepEqual(platforms, { 'windows-x86_64': target, 'windows-x86_64-msvc': target, win64: target });
});

test('la etiqueta solo prepara un borrador y una rama de revisión para el actualizador', t => {
  const s = fixture(t);
  const review = s.prepare();
  assert.ok(review.includes('compare/main...updates/v0.10.0'));
  assert.deepEqual(s.writes, ['create', 'git/trees', 'git/commits', 'git/refs']);
  assert.equal(s.release.isDraft, true);
  assert.deepEqual(
    s.release.assets.map(a => a.name),
    [installer, installer + '.sig', 'latest.json'],
  );
  const json = JSON.parse(s.proposed);
  assert.equal(json.version, '0.10.0');
  assert.equal(json.notes, 'Mejoras de prueba.');
  assert.equal(json.msi_sha256, digest('MSI ficticio').slice(7));
  assert.ok(Number.isFinite(Date.parse(json.pub_date)));
  assert.deepEqual(Object.keys(json.platforms).sort(), ['win64', 'windows-x86_64', 'windows-x86_64-msvc']);
  for (const target of Object.values<unknown>(json.platforms)) {
    assert.ok(target && typeof target === 'object' && 'signature' in target && 'url' in target);
    assert.equal(target.signature, signature);
    assert.equal(target.url, 'https://github.com/MrTech0/Comparetica/releases/download/' + tag + '/' + installer);
  }
  assert.throws(s.publish, /main/);
  assert.equal(s.release.isDraft, true);
});

test('la integración publica el mismo borrador una sola vez, incluso con CRLF y reintentos', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed;
  writeFileSync(s.feed, s.proposed.replaceAll('\n', '\r\n'));
  s.publish();
  s.publish();
  assert.equal(s.release.isDraft, false);
  assert.equal(s.writes.filter(w => w === 'edit').length, 1);
});

test('rechaza etiquetas incoherentes, una base distinta y versiones que no avanzan antes de escribir', t => {
  const s = fixture(t);
  for (const bad of ['v0.9.0', 'v0.10.0-beta', 'v0.10.0/otro']) {
    assert.throws(() => prepareUpdate(s.root, bad, sha, s.gh), /etiqueta/i);
  }
  s.head = 'b'.repeat(40);
  assert.throws(s.prepare, /main/);
  s.head = sha;
  s.latest = tag;
  assert.throws(s.prepare, /versión/i);
  s.latest = 'v0.9.9';
  writeFileSync(s.feed, JSON.stringify({ version: '1.0.0' }));
  assert.throws(s.prepare, /versión/i);
  assert.deepEqual(s.writes, []);
});

test('no se prepara nada sin instalador o firma válidos', t => {
  const s = fixture(t);
  const sig = join(s.bundle, installer + '.sig');
  for (const bad of ['', '  ', 'no es una firma']) {
    writeFileSync(sig, bad);
    assert.throws(s.prepare, /firma/i);
  }
  writeFileSync(sig, signature);
  writeFileSync(join(s.bundle, installer), '');
  assert.throws(s.prepare, /MSI/);
  assert.deepEqual(s.writes, []);
});

// El JSON ha pasado la revisión y su huella en el borrador coincide. El contenido debe ser coherente por sí mismo.
for (const [problem, key, change] of [
  ['firma distinta en MSVC', 'windows-x86_64-msvc', { signature: Buffer.from('otra firma').toString('base64') }],
  ['URL distinta en win64', 'win64', { url: 'https://example.invalid/otro.msi' }],
  ['ausencia de MSVC', 'windows-x86_64-msvc', undefined],
  [
    'destino MSI preferente sin verificar',
    'windows-x86_64-msi',
    { url: 'https://example.invalid/otro.msi', signature },
  ],
] as const) {
  test('rechaza un catálogo revisado con ' + problem, t => {
    const s = fixture(t);
    s.prepare();
    const manifest = JSON.parse(s.proposed);
    manifest.platforms[key] = change && { ...manifest.platforms[key], ...change };
    approveDraft(s, manifest);
    assert.throws(s.publish, /firma|destino|URL/i);
    assert.ok(!s.writes.includes('edit'));
  });
}

function approveDraft(s: Fixture, manifest: unknown) {
  s.approved = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(s.feed, s.approved);
  const metadata = s.release.assets.find(a => a.name === 'latest.json');
  assert.ok(metadata);
  metadata.digest = digest(s.approved);
  metadata.size = Buffer.byteLength(s.approved);
}

test('rechaza una URL de otra versión aunque sea idéntica en los tres destinos', t => {
  const s = fixture(t);
  s.prepare();
  const manifest = JSON.parse(s.proposed);
  for (const target of Object.values<{ url: string }>(manifest.platforms)) {
    target.url = 'https://github.com/MrTech0/Comparetica/releases/download/v0.9.9/Comparetica_0.9.9_x64.msi';
  }
  approveDraft(s, manifest);
  assert.throws(s.publish, /URL/i);
  assert.ok(!s.writes.includes('edit'));
});

test('impide publicar una firma sin base64 válido aunque coincidan los destinos y las huellas', t => {
  const s = fixture(t);
  s.prepare();
  const manifest = JSON.parse(s.proposed);
  const invalid = 'no es base64';
  for (const target of Object.values<{ signature: string }>(manifest.platforms)) {
    target.signature = invalid;
  }
  approveDraft(s, manifest);
  const asset = s.release.assets.find(a => a.name === installer + '.sig');
  assert.ok(asset);
  asset.digest = digest(invalid);
  asset.size = Buffer.byteLength(invalid);
  assert.throws(s.publish, /firma/i);
  assert.ok(!s.writes.includes('edit'));
});

test('si cambia el MSI, la firma o el JSON del borrador, se detiene la publicación', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed;
  for (const asset of s.release.assets) {
    const original = asset.digest;
    asset.digest = digest('alterado');
    assert.throws(s.publish, /archivo|huella/i);
    asset.digest = original;
  }
  s.release.assets.pop();
  assert.throws(s.publish, /archivo|huella/i);
  assert.equal(s.release.isDraft, true);
});

test('impide publicar un manifiesto editado, una etiqueta movida o una versión obsoleta', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed.replace('Mejoras de prueba.', 'Modificado');
  writeFileSync(s.feed, s.approved);
  assert.throws(s.publish, /archivo|huella/i);
  s.approved = s.proposed;
  writeFileSync(s.feed, s.proposed);
  s.tagged = 'b'.repeat(40);
  assert.throws(s.publish, /etiqueta/i);
  s.tagged = sha;
  s.latest = 'v0.11.0';
  assert.throws(s.publish, /versión/i);
  assert.equal(s.release.isDraft, true);
});

test('usa el mismo nombre de MSI y firma cuando Tauri añade el sufijo de idioma', t => {
  const s = fixture(t);
  const original = join(s.bundle, installer);
  const localized = original.replace('.msi', '_en-US.msi');
  renameSync(original, localized);
  renameSync(original + '.sig', localized + '.sig');
  s.prepare();
  assert.equal(s.release.assets[0].name, installer);
  assert.equal(s.release.assets[1].name, installer + '.sig');
  assert.equal(s.release.assets[1].digest, digest(signature));
});

test('una subida parcial del borrador no genera una propuesta que se pueda integrar', t => {
  const s = fixture(t);
  const gh: GitHub = (args, body) => {
    if (args[1] === 'view') s.release.assets[0].state = 'open';
    return s.gh(args, body);
  };
  assert.throws(() => prepareUpdate(s.root, tag, sha, gh), /archivo|huella/i);
  assert.deepEqual(s.writes, ['create']);
  assert.equal(s.release.isDraft, true);
});

test('un fallo de GitHub al crear la rama deja el borrador sin publicar', t => {
  const s = fixture(t);
  const gh: GitHub = (args, body) => {
    if (args[1].endsWith('git/refs')) throw new Error('rama ya existente');
    return s.gh(args, body);
  };
  assert.throws(() => prepareUpdate(s.root, tag, sha, gh), /rama ya existente/);
  assert.deepEqual(s.writes, ['create', 'git/trees', 'git/commits']);
  assert.equal(s.release.isDraft, true);
});

test('aunque el contenido coincida, solo la rama de revisión de esa versión puede publicarla', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed;
  for (const branch of ['main', 'updates/v0.9.9', 'otra-rama', undefined]) {
    const publishFromActions = publishUpdate as (root: string, branch: string | undefined, gh: GitHub) => void;
    assert.throws(() => publishFromActions(s.root, branch, s.gh), /rama integrada/);
  }
  assert.equal(s.release.isDraft, true);
});

test('un fallo temporal al publicar permite reintentar sin volver a generar los archivos', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed;
  const gh: GitHub = (args, body) => {
    if (args[1] === 'edit') throw new Error('red no disponible');
    return s.gh(args, body);
  };
  assert.throws(() => publishUpdate(s.root, 'updates/' + tag, gh), /red no disponible/);
  assert.equal(s.release.isDraft, true);
  s.publish();
  assert.equal(s.release.isDraft, false);
  assert.equal(s.writes.filter(w => w === 'create').length, 1);
});

test('un estado de borrador ilegible impide publicar aunque las huellas coincidan', t => {
  const s = fixture(t);
  s.prepare();
  s.approved = s.proposed;
  s.release.isDraft = 'false';
  assert.throws(s.publish, /borrador/i);
  assert.ok(!s.writes.includes('edit'));
});

test('la automatización usa el script TypeScript y rechaza su ejecución fuera del repositorio de Actions', () => {
  const workflow = readFileSync('.github/workflows/publish.yml', 'utf8');
  for (const mode of ['prepare', 'publish']) {
    const script = 'scripts/update-latest-json.ts';
    assert.ok(workflow.includes('run: node ' + script + ' ' + mode));
    const result = spawnSync(process.execPath, [script, mode], {
      env: { ...process.env, GITHUB_ACTIONS: 'false', GITHUB_REPOSITORY: 'prueba/local' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Se requiere una ejecución de publicación/);
  }
});
