import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  hashPassword,
  issueTokenPair,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken,
  verifyWebhookSignature,
} from '../server/auth';
import { store } from '../server/store';

function runTests() {
  // 1. Password hashing & timing-safe verification
  const plain = 'Sup3rSafe!Pass';
  const hashed = hashPassword(plain);
  assert.ok(hashed.includes(':'), 'Hashed password should contain salt:hash separator');
  assert.equal(verifyPassword(plain, hashed), true, 'Valid password must verify');
  assert.equal(verifyPassword('wrong-password', hashed), false, 'Invalid password must fail');
  assert.notEqual(hashPassword(plain), hashed, 'Each hash should use a unique random salt');

  // 2. JWT access & refresh tokens
  const pair = issueTokenPair({ id: 'usr_test', email: 'test@foodfuse.local', role: 'customer' });
  const accessPayload = verifyAccessToken(pair.accessToken);
  const refreshPayload = verifyRefreshToken(pair.refreshToken);
  assert.equal(accessPayload?.sub, 'usr_test');
  assert.equal(accessPayload?.role, 'customer');
  assert.equal(refreshPayload?.typ, 'refresh');
  assert.equal(verifyAccessToken(pair.refreshToken), null, 'Refresh token must not pass as access token');
  assert.equal(verifyRefreshToken(pair.accessToken), null, 'Access token must not pass as refresh token');

  // 3. Payment webhook HMAC verification
  const secret = 'whsec_test_secret_123';
  const rawBody = JSON.stringify({ providerRef: 'FFPAY-TEST', status: 'paid' });
  const validSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifyWebhookSignature(rawBody, validSig, secret), true, 'Valid webhook signature must verify');
  assert.equal(verifyWebhookSignature(rawBody, 'deadbeef', secret), false, 'Invalid webhook signature must fail');

  // 4. Order status progression step mapping
  assert.equal(store.getProgressStep('pending'), 0);
  assert.equal(store.getProgressStep('confirmed'), 1);
  assert.equal(store.getProgressStep('preparing'), 2);
  assert.equal(store.getProgressStep('ready'), 3);
  assert.equal(store.getProgressStep('picked_up'), 4);
  assert.equal(store.getProgressStep('out_for_delivery'), 5);
  assert.equal(store.getProgressStep('delivered'), 6);
  assert.equal(store.getProgressStep('cancelled'), -1);

  // 5. Seeded catalog integrity checks
  assert.ok(store.data.categories.length >= 5, 'Should have at least 5 food categories');
  assert.ok(store.data.restaurants.length >= 5, 'Should have seeded restaurants');
  assert.ok(store.data.products.length >= 10, 'Should have seeded menu items');
  assert.ok(store.data.coupons.some((c) => c.code === 'FUSE20'), 'FUSE20 coupon should be seeded');

  console.log('FoodFuse unit tests passed (5/5 groups).');
}

runTests();
