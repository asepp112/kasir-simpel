import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KasirWargaStore } from './db.ts';
import { DEFAULT_PLATFORM_DANA_ACCOUNT } from '../utils/posLogic.ts';

function createIsolatedDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasir-simpel-test-'));
  const dbFilePath = path.join(dir, 'test-db.json');
  const store = new KasirWargaStore({ dbFilePath });
  return {
    store,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('multi-tenant isolation blocks cross-tenant product access and keeps store snapshots separated', async () => {
  const { store, cleanup } = createIsolatedDb();
  try {
    const budiSnap = store.getStoreSnapshot('store-warmindo-budi');
    const sitiSnap = store.getStoreSnapshot('store-warung-siti');

    assert.equal(budiSnap.store.tenantId, 'store-warmindo-budi');
    assert.equal(sitiSnap.store.tenantId, 'store-warung-siti');
    assert.ok(
      budiSnap.products.every((p) => p.storeId === 'store-warmindo-budi'),
    );
    assert.ok(
      sitiSnap.transactions.every((t) => t.storeId === 'store-warung-siti'),
    );

    const sitiProduct = sitiSnap.products[0];
    await assert.rejects(
      () =>
        store.createTransaction(
          'store-warmindo-budi',
          {
            id: 'user-owner-budi',
            name: 'Mas Budi',
            email: 'demo-owner@kasirwarga.id',
            role: 'owner',
            storeId: 'store-warmindo-budi',
            createdAt: new Date().toISOString(),
          },
          {
            items: [{ productId: sitiProduct.id, qty: 1 }],
            paymentMethod: 'Tunai',
            cashReceived: 20000,
          },
        ),
      /Produk tidak ditemukan di warung ini/,
    );
  } finally {
    cleanup();
  }
});

test('1.000 parallel transactions + duplicate idempotencyKey retries maintain unique IDs, exact omzet, and accurate DANA 081226364620 deductions', async () => {
  const { store, cleanup } = createIsolatedDb();
  try {
    const budiAuth = await store.createDemoSession('owner');
    const regResult = await store.registerOwner({
      name: 'Pak Joko',
      email: 'joko@warungtest.id',
      password: 'password123',
      storeName: 'Warung Kopi Joko',
      address: 'Bandung',
      whatsapp: '081299988877',
    });

    const budiSnapBefore = store.getStoreSnapshot(budiAuth.store.id);
    const jokoSnapBefore = store.getStoreSnapshot(regResult.store.id);

    const budiIndomie = budiSnapBefore.products.find(
      (p) => p.name === 'Indomie Goreng',
    )!;
    const budiEsTeh = budiSnapBefore.products.find(
      (p) => p.name === 'Es Teh Manis',
    )!;
    const jokoIndomie = jokoSnapBefore.products.find(
      (p) => p.name === 'Indomie Goreng',
    )!;
    const jokoEsTeh = jokoSnapBefore.products.find(
      (p) => p.name === 'Es Teh Manis',
    )!;

    const initialBudiRevenue = budiSnapBefore.report.totalRevenue;
    const initialBudiSettled = budiSnapBefore.report.totalFeeSettled;
    const initialBudiTxCount = budiSnapBefore.transactions.length;

    const totalParallelTx = 1000;
    let expectedBudiAddedRevenue = 0;
    let expectedBudiAddedFee = 0;
    let expectedJokoAddedRevenue = 0;
    let expectedJokoAddedFee = 0;

    // Launch 1,000 concurrent parallel transactions across 2 tenants
    const parallelPromises = Array.from({ length: totalParallelTx }, (_, i) => {
      const useBudi = i % 2 === 0;
      const isEligible = i % 3 !== 0; // Mix of >= Rp 20.000 (fee Rp 500) and < Rp 20.000 (fee Rp 0)
      const idempotencyKey = `stress-idk-${i}`;

      if (useBudi) {
        const items = isEligible
          ? [
              { productId: budiIndomie.id, qty: 2 }, // 24.000 -> fee 500
            ]
          : [
              { productId: budiEsTeh.id, qty: 2 }, // 10.000 -> fee 0
            ];
        const subtotal = isEligible ? 24000 : 10000;
        const fee = isEligible ? 500 : 0;
        expectedBudiAddedRevenue += subtotal;
        expectedBudiAddedFee += fee;
        return store.createTransaction(budiAuth.store.id, budiAuth.user, {
          items,
          paymentMethod: i % 4 === 0 ? 'QRIS' : 'Tunai',
          cashReceived: subtotal + fee,
          idempotencyKey,
        });
      } else {
        const items = isEligible
          ? [
              { productId: jokoIndomie.id, qty: 2 }, // 24.000 -> fee 500
            ]
          : [
              { productId: jokoEsTeh.id, qty: 2 }, // 10.000 -> fee 0
            ];
        const subtotal = isEligible ? 24000 : 10000;
        const fee = isEligible ? 500 : 0;
        expectedJokoAddedRevenue += subtotal;
        expectedJokoAddedFee += fee;
        return store.createTransaction(regResult.store.id, regResult.user, {
          items,
          paymentMethod: 'Tunai',
          cashReceived: subtotal + fee,
          idempotencyKey,
        });
      }
    });

    const createdResults = await Promise.all(parallelPromises);
    assert.equal(createdResults.length, 1000);
    assert.ok(createdResults.every((r) => !r.deduplicated));

    // Fire 50 duplicate concurrent retries reusing existing idempotencyKeys
    const duplicateRetries = await Promise.all(
      Array.from({ length: 50 }, (_, idx) => {
        const targetIdx = idx * 2; // Budi transactions
        return store.createTransaction(budiAuth.store.id, budiAuth.user, {
          items: [{ productId: budiIndomie.id, qty: 2 }],
          paymentMethod: 'Tunai',
          cashReceived: 24500,
          idempotencyKey: `stress-idk-${targetIdx}`,
        });
      }),
    );

    assert.ok(duplicateRetries.every((r) => r.deduplicated === true));
    for (let idx = 0; idx < 50; idx += 1) {
      assert.equal(
        duplicateRetries[idx].transaction.id,
        createdResults[idx * 2].transaction.id,
      );
      assert.equal(
        duplicateRetries[idx].transaction.receiptNumber,
        createdResults[idx * 2].transaction.receiptNumber,
      );
    }

    // Verify all 1,000 IDs and receipt numbers are strictly unique
    const idSet = new Set(createdResults.map((r) => r.transaction.id));
    const receiptSet = new Set(
      createdResults.map((r) => r.transaction.receiptNumber),
    );
    assert.equal(idSet.size, 1000);
    assert.equal(receiptSet.size, 1000);

    // Verify exact store totals & DANA 081226364620 settlement accuracy
    const budiAfter = store.getStoreSnapshot(budiAuth.store.id);
    const jokoAfter = store.getStoreSnapshot(regResult.store.id);

    assert.equal(budiAfter.transactions.length, initialBudiTxCount + 500);
    assert.equal(
      budiAfter.report.totalRevenue,
      initialBudiRevenue + expectedBudiAddedRevenue,
    );
    assert.equal(
      budiAfter.report.totalFeeSettled,
      initialBudiSettled + expectedBudiAddedFee,
    );
    assert.equal(budiAfter.report.unpaidFeeBalance, 0);

    assert.equal(jokoAfter.transactions.length, 500);
    assert.equal(jokoAfter.report.totalRevenue, expectedJokoAddedRevenue);
    assert.equal(jokoAfter.report.totalFeeSettled, expectedJokoAddedFee);
    assert.equal(jokoAfter.report.unpaidFeeBalance, 0);

    // Verify DANA target account on auto-deducted settlements
    assert.ok(
      jokoAfter.settlements.every(
        (s) =>
          s.targetAccount === DEFAULT_PLATFORM_DANA_ACCOUNT &&
          s.autoDeducted === true,
      ),
    );

    // Verify server pagination across 500 transactions
    const page1 = store.getPaginatedTransactions(regResult.store.id, {
      period: 'all',
      page: 1,
      pageSize: 20,
    });
    assert.equal(page1.total, 500);
    assert.equal(page1.totalPages, 25);
    assert.equal(page1.items.length, 20);

    const adminPage = store.getPaginatedAdminStores({
      page: 1,
      pageSize: 2,
      statusFilter: 'auto_settled',
    });
    assert.equal(adminPage.total, 3);
    assert.equal(adminPage.totalPages, 2);
    assert.equal(adminPage.items.length, 2);
  } finally {
    cleanup();
  }
});

test('deleting a Rp 20.000 transaction automatically reverses store omzet and Rp 500 DANA 081226364620 settlement', async () => {
  const { store, cleanup } = createIsolatedDb();
  try {
    const auth = await store.createDemoSession('owner');
    const before = store.getStoreSnapshot(auth.store.id);
    const indomieRebus = before.products.find(
      (p) => p.name === 'Indomie Rebus Telur',
    )!; // Rp 15.000
    const esTeh = before.products.find((p) => p.name === 'Es Teh Manis')!; // Rp 5.000

    // Exact Rp 20.000 subtotal -> +Rp 500 DANA settlement
    const created = await store.createTransaction(auth.store.id, auth.user, {
      items: [
        { productId: indomieRebus.id, qty: 1 },
        { productId: esTeh.id, qty: 1 },
      ],
      paymentMethod: 'Tunai',
      cashReceived: 25000,
      idempotencyKey: 'tx-delete-rollback-test',
    });

    assert.equal(created.transaction.storeNetRevenue, 20000);
    assert.equal(created.transaction.platformFee, 500);
    assert.equal(created.transaction.buyerTotal, 20500);

    const mid = store.getStoreSnapshot(auth.store.id);
    assert.equal(mid.report.totalRevenue, before.report.totalRevenue + 20000);
    assert.equal(
      mid.report.totalFeeSettled,
      before.report.totalFeeSettled + 500,
    );

    // Delete the transaction and verify exact rollback of both omzet and Rp 500 DANA settlement
    const deleteRes = await store.deleteTransaction(
      auth.store.id,
      created.transaction.id,
    );
    assert.equal(deleteRes.removedSettlementAmount, 500);
    assert.equal(deleteRes.report.totalRevenue, before.report.totalRevenue);
    assert.equal(
      deleteRes.report.totalFeeAccrued,
      before.report.totalFeeAccrued,
    );
    assert.equal(
      deleteRes.report.totalFeeSettled,
      before.report.totalFeeSettled,
    );
    assert.equal(deleteRes.report.unpaidFeeBalance, 0);

    const after = store.getStoreSnapshot(auth.store.id);
    assert.equal(after.transactions.length, before.transactions.length);
    assert.equal(after.settlements.length, before.settlements.length);
  } finally {
    cleanup();
  }
});
