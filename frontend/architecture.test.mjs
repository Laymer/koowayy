import assert from 'node:assert/strict';
import { join, relative, sep } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = import.meta.dirname;
const project = ts.getParsedCommandLineOfConfigFile(
  join(root, 'tsconfig.app.json'),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) {
      throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
    },
  },
);
assert.deepEqual(
  project.errors.map((error) => error.messageText),
  [],
);

const local = (file) => relative(join(root, 'src'), file).split(sep).join('/');
const helpers = new Set([
  'app/rendering/testing/joint-scene.ts',
  'app/rendering/testing/station-scene.ts',
  'app/rendering/geometry/generators/testing.ts',
  'app/rendering/geometry/generators/equipment-testing.ts',
]);
const testOnly = (file) => helpers.has(file) || /\.(spec|test)\.ts$/.test(file);
const files = new Set(project.fileNames.map(local).filter((file) => !testOnly(file)));

// ADR 0003. The contracts and toError are usable from both sides of the viewer boundary.
function layer(file) {
  if (file.startsWith('app/core/contracts/') || file === 'app/shared/to-error.ts')
    return 'portable';
  if (file === 'main.ts' || /^app\/[^/]+\.ts$/.test(file)) return 'shell';
  if (/^app\/(core|shared|features|rendering)\//.test(file)) return file.split('/')[1];
}

const dependencies = {
  shell: ['shell', 'core', 'features', 'shared'],
  core: ['core'],
  shared: ['shared', 'core'],
  features: ['features', 'shared', 'core', 'rendering'],
  rendering: ['rendering'],
  portable: [],
};

function allowed(source, target) {
  const from = layer(source);
  const to = layer(target);
  if (from === 'features' && to === 'features') {
    return (
      source.split('/')[2] === target.split('/')[2] ||
      (source.startsWith('app/features/plants/') &&
        target === 'app/features/explorer/prepare-facility.ts')
    );
  }
  return to === 'portable' || dependencies[from].includes(to);
}

function check(source, content, options = project.options) {
  const file = join(root, 'src', source);
  const tree = ts.createSourceFile(file, content, options.target, true);
  const from = layer(source);
  assert(Object.hasOwn(dependencies, from), 'Unassigned module ' + source);
  const violations = [];
  let imports = 0;
  for (const reference of [...tree.referencedFiles, ...tree.typeReferenceDirectives]) {
    const line = tree.getLineAndCharacterOfPosition(reference.pos).line + 1;
    violations.push(`${source}:${line} → ${reference.fileName} (use an explicit import)`);
  }

  function inspect(specifier) {
    imports++;
    const line = tree.getLineAndCharacterOfPosition(specifier.getStart(tree)).line + 1;
    const reject = (reason) =>
      violations.push(`${source}:${line} → ${specifier.getText(tree)} (${reason})`);
    if (!ts.isStringLiteralLike(specifier)) return reject('expected a literal module name');
    const { resolvedModule } = ts.resolveModuleName(specifier.text, file, options, ts.sys);
    if (!resolvedModule) return reject('unresolved import');
    if (resolvedModule.isExternalLibraryImport) {
      const pkg = resolvedModule.packageId?.name ?? specifier.text;
      if (pkg === 'vitest') return reject('test library');
      if (pkg.startsWith('@angular/') && (from === 'rendering' || from === 'portable')) {
        return reject('Angular dependency');
      }
      if ((pkg === 'three' || pkg === '@types/three') && from !== 'rendering') {
        return reject('Three.js outside rendering');
      }
      return;
    }
    const target = local(resolvedModule.resolvedFileName);
    if (!files.has(target)) return reject('outside production code');
    if (!allowed(source, target)) reject(target);
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) inspect(node.moduleSpecifier);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      inspect(node.argument.literal);
    } else if (ts.isExternalModuleReference(node)) {
      inspect(node.expression);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      inspect(node.arguments[0]);
    } else if (ts.isIdentifier(node) && node.text === 'require') {
      // Check the reference itself, including a parenthesized or aliased loader.
      const parent = node.parent;
      if (
        (ts.isFunctionDeclaration(parent) || ts.isPropertyAccessExpression(parent)) &&
        parent.name === node
      )
        return;
      const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      violations.push(`${source}:${line} → require (use an explicit import)`);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return { violations, imports };
}

test('the application respects the frontend module boundaries', (t) => {
  const violations = [];
  let imports = 0;
  assert.deepEqual(new Set([...files].map(layer)), new Set(Object.keys(dependencies)));
  for (const source of files) {
    const result = check(source, ts.sys.readFile(join(root, 'src', source)));
    violations.push(...result.violations);
    imports += result.imports;
  }
  t.diagnostic(`${files.size} production files, ${imports} imports and re-exports`);
  assert.deepEqual(violations, []);
});

test('the compiler resolves aliases, re-exports, type references and lazy imports before checking', () => {
  const { violations } = check(
    'app/rendering/probe.ts',
    [
      "export * from '@app/core/http/api-client';",
      "type Session = import('../core/auth/auth-session').AuthSession;",
      "const ui = () => import('../features/login/login-page');",
      "import type { Component } from '@angular/core';",
      "import './testing/joint-scene';",
      "import '@app/core/contracts/api';",
      "import '../shared/to-error';",
      "import 'three';",
      "// import '@angular/core';",
    ].join('\n'),
    { ...project.options, paths: { '@app/*': [join(root, 'src/app/*')] } },
  );
  assert.deepEqual(violations, [
    "app/rendering/probe.ts:1 → '@app/core/http/api-client' (app/core/http/api-client.ts)",
    "app/rendering/probe.ts:2 → '../core/auth/auth-session' (app/core/auth/auth-session.ts)",
    "app/rendering/probe.ts:3 → '../features/login/login-page' (app/features/login/login-page.ts)",
    "app/rendering/probe.ts:4 → '@angular/core' (Angular dependency)",
    "app/rendering/probe.ts:5 → './testing/joint-scene' (outside production code)",
  ]);
});

function rejectsImport(source, target, reason) {
  const { violations } = check(source, `import '${target}';`);
  assert.deepEqual(violations, [`${source}:1 → '${target}' (${reason})`]);
}

test('features can warm the explorer without importing another page or Three.js', () => {
  const source = 'app/features/plants/probe.ts';
  assert.deepEqual(check(source, "import '../explorer/prepare-facility';").violations, []);
  rejectsImport(source, '../explorer/explorer-page', 'app/features/explorer/explorer-page.ts');
  rejectsImport(source, 'three', 'Three.js outside rendering');
  rejectsImport(source, 'three/addons/loaders/GLTFLoader.js', 'Three.js outside rendering');
});

test('contracts and helpers stay portable and lower layers cannot import the UI', () => {
  for (const source of ['app/core/contracts/api.ts', 'app/shared/to-error.ts']) {
    rejectsImport(source, '@angular/core', 'Angular dependency');
    rejectsImport(source, 'three', 'Three.js outside rendering');
  }
  rejectsImport(
    'app/core/layout/app-shell.ts',
    '../../features/login/login-page',
    'app/features/login/login-page.ts',
  );
  rejectsImport(
    'app/shared/pagination.ts',
    '../rendering/scene-viewer',
    'app/rendering/scene-viewer.ts',
  );
});

test('a missing module or computed import cannot silently bypass inspection', () => {
  const source = 'app/rendering/probe.ts';
  rejectsImport(source, './missing-module', 'unresolved import');
  assert.deepEqual(check(source, 'import(name);').violations, [
    'app/rendering/probe.ts:1 → name (expected a literal module name)',
  ]);
});

test('ambient references and CommonJS calls cannot bypass the production import rules', () => {
  const source = 'app/rendering/probe.ts';
  const content = [
    '/// <reference types="@angular/core" />',
    '/// <reference path="../app.ts" />',
    'declare function require(module: string): unknown;',
    "require('@angular/core');",
  ].join('\n');
  assert.deepEqual(check(source, content).violations.sort(), [
    `${source}:1 → @angular/core (use an explicit import)`,
    `${source}:2 → ../app.ts (use an explicit import)`,
    `${source}:4 → require (use an explicit import)`,
  ]);
  for (const expression of ["(require)('@angular/core')", "const load = require; load('three')"]) {
    assert.deepEqual(check(source, expression).violations, [
      `${source}:1 → require (use an explicit import)`,
    ]);
  }
  assert.deepEqual(check(source, 'rules.require(value)').violations, []);
  assert.throws(() => check('app/portable/probe.ts', ''), /Unassigned module/);
});
