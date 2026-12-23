import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static invariant verification for FoodFuse firestore.rules against security_spec.md.
 * (Run live emulator tests with `@firebase/rules-unit-testing` in CI when Firebase Emulator is available.)
 */
const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));

// 1. Default-deny catch-all at top
assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

// 2. Every blueprint path has a matching rules block
for (const collectionPath of Object.keys(blueprint.firestore)) {
  const leaf = collectionPath.split('/').pop();
  assert.ok(rules.includes(leaf!), `Missing rule block for blueprint path ${collectionPath}`);
}

// 3. Eight Pillars checks
assert.ok(rules.includes('function isValidId(id)'), 'Missing isValidId guard');
assert.ok(rules.includes('request.auth.token.email_verified == true'), 'Missing email_verified gate');
assert.ok(rules.includes('incoming().email == request.auth.token.email'), 'Missing email match gate');
assert.ok(rules.includes('incoming().role == \'customer\' || isAdmin()'), 'Missing role escalation block');
assert.ok(rules.includes('existing().status != \'archived\''), 'Missing terminal state lock');
assert.ok(rules.includes('incoming().createdAt == request.time'), 'Missing server timestamp check on create');
assert.ok(rules.includes('incoming().updatedAt == request.time'), 'Missing server timestamp check on update');
assert.ok(rules.includes('affectedKeys().hasOnly('), 'Missing affectedKeys allowlist on update');
assert.ok(rules.includes('exists(/databases/$(database)/documents/feature_checks/$(reportId))'), 'Missing parent exists() Master Gate');
assert.ok(!rules.includes('allow read: if isSignedIn();'), 'Forbidden blanket signed-in read detected');
assert.ok(!rules.includes('allow list: if isSignedIn();'), 'Forbidden unbounded list query detected');

console.log('FoodFuse firestore.rules invariant tests passed (all 12 checks).');
