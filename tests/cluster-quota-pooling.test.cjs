const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clusterClients, mergeClients, syncClusterQuotas } = require('../desktop/cluster-clients.cjs');

function clusterFixture(opts = {}) {
  const nodes = ['main', 'srv-de', 'srv-us'].map((id, index) => ({
    id,
    target: { ip: `192.0.2.${index + 10}`, sshUsername: 'root' }
  }));

  // Initial client state with a 10 GB shared quota (10,000,000,000 bytes)
  const clientBase = {
    id: 'cli-0123456789abcdef',
    name: 'Multi-Node VIP Subscriber',
    status: 'ACTIVE',
    trafficLimitGb: 10,
    trafficMetricsAvailable: true,
    clientRevision: 'rev-01',
    protocols: ['vless-reality']
  };

  // Node 1 used 6 GB (6,000,000,000 bytes), Node 2 used 5 GB (5,000,000,000 bytes) -> Total 11 GB (over quota)
  const nodeUsages = opts.usages || {
    main: { bytes: '6000000000', gb: 6.0 },
    'srv-de': { bytes: '5000000000', gb: 5.0 },
    'srv-us': { bytes: '0', gb: 0.0 }
  };

  const rows = new Map(nodes.map(node => {
    const u = nodeUsages[node.id] || { bytes: '0', gb: 0 };
    return [
      node.id,
      {
        ...clientBase,
        trafficUsedBytes: u.bytes,
        trafficUsedGb: u.gb
      }
    ];
  }));

  const calls = [];
  const journalLog = [];
  const mockJournal = {
    read: () => null,
    write: record => journalLog.push({ ...record }),
    clear: () => journalLog.push({ cleared: true })
  };

  const transport = {
    connect: async target => ({
      node: nodes.find(node => node.target.ip === target.ip),
      end() {}
    }),
    exec: async (connection, command, input) => {
      const { method, args } = JSON.parse(input);
      const id = connection.node.id;
      calls.push({ id, method, args });
      let result;

      if (method === 'getNodeIdentity') {
        result = { nodeId: id };
      } else if (method === 'getClients') {
        result = [{ ...rows.get(id) }];
      } else if (method === 'getClusterSubscriptionUrls') {
        result = {};
      } else if (method === 'updateClientStatus') {
        const [clientId, newStatus, guard] = args;
        const current = rows.get(id);
        current.status = newStatus;
        result = { success: true, operationId: guard.operationId, clientRevision: 'rev-updated' };
      } else if (method === 'commitClientChange') {
        result = true;
      } else if (method === 'resetClientTraffic') {
        if (opts.failNodeReset === id) {
          return JSON.stringify({ error: `Injected reset failure on ${id}` });
        }
        const current = rows.get(id);
        current.trafficUsedBytes = '0';
        current.trafficUsedGb = 0;
        result = true;
      } else {
        throw new Error('Unexpected RPC method: ' + method);
      }
      return JSON.stringify({ result });
    }
  };

  return { nodes, rows, calls, journalLog, mockJournal, transport };
}

test('Multi-Node Quota Pooling: mergeClients aggregates byte counters accurately across nodes', () => {
  const groups = [
    {
      node: { id: 'main', target: { ip: '192.0.2.1' } },
      rows: [
        {
          id: 'cli-0123456789abcdef',
          name: 'Subscriber',
          status: 'ACTIVE',
          trafficLimitGb: 10,
          trafficUsedGb: 4.5,
          trafficUsedBytes: '4500000000',
          trafficMetricsAvailable: true
        }
      ]
    },
    {
      node: { id: 'srv-de', target: { ip: '192.0.2.2' } },
      rows: [
        {
          id: 'cli-0123456789abcdef',
          name: 'Subscriber',
          status: 'ACTIVE',
          trafficLimitGb: 10,
          trafficUsedGb: 6.0,
          trafficUsedBytes: '6000000000',
          trafficMetricsAvailable: true
        }
      ]
    }
  ];

  const merged = mergeClients(groups);
  assert.equal(merged.length, 1);
  const client = merged[0];
  assert.equal(client.trafficUsedBytes, '10500000000', 'Sum of bytes (4.5GB + 6.0GB) must be 10,500,000,000 bytes');
  assert.equal(client.trafficUsedGb, 10.5);
  assert.equal(client.clusterQuotaExceeded, true, '10.5 GB usage exceeds 10 GB quota');
  assert.equal(client.clusterSyncStatus, 'quota-exhausted-pending-sync');
  assert.deepEqual(client.assignedServerIds, ['main', 'srv-de']);
});

test('Multi-Node Quota Pooling: syncClusterQuotas suspends over-quota clients across all assigned nodes', async () => {
  const f = clusterFixture({
    usages: {
      main: { bytes: '6000000000', gb: 6.0 },
      'srv-de': { bytes: '5000000000', gb: 5.0 },
      'srv-us': { bytes: '0', gb: 0.0 }
    }
  });

  const res = await syncClusterQuotas(f.nodes, () => true, f.transport, f.mockJournal);
  assert.equal(res.checkedCount, 1);
  assert.equal(res.suspendedCount, 1);
  assert.equal(res.suspendedClientIds[0], 'cli-0123456789abcdef');

  // Verify that both main and srv-de nodes had their status updated to SUSPENDED
  assert.equal(f.rows.get('main').status, 'SUSPENDED');
  assert.equal(f.rows.get('srv-de').status, 'SUSPENDED');
});

test('Multi-Node Quota Pooling: coordinated resetClientTraffic zeroes counters across all affected nodes', async () => {
  const f = clusterFixture({
    usages: {
      main: { bytes: '3000000000', gb: 3.0 },
      'srv-de': { bytes: '2000000000', gb: 2.0 },
      'srv-us': { bytes: '0', gb: 0.0 }
    }
  });

  const success = await clusterClients(
    {
      method: 'resetClientTraffic',
      args: ['cli-0123456789abcdef']
    },
    f.nodes,
    () => true,
    f.transport,
    f.mockJournal
  );

  assert.equal(success, true);
  // Verify both hosting nodes were reset
  assert.equal(f.rows.get('main').trafficUsedBytes, '0');
  assert.equal(f.rows.get('srv-de').trafficUsedBytes, '0');
  assert.equal(f.rows.get('srv-us').trafficUsedBytes, '0');

  // Verify journal was written before execution and cleared after
  assert.ok(f.journalLog.length >= 2);
  assert.equal(f.journalLog[0].method, 'resetClientTraffic');
  assert.equal(f.journalLog[f.journalLog.length - 1].cleared, true);
});

test('Multi-Node Quota Pooling: reset failure on one node throws and retains journal', async () => {
  const f = clusterFixture({
    failNodeReset: 'srv-de'
  });

  await assert.rejects(
    clusterClients(
      {
        method: 'resetClientTraffic',
        args: ['cli-0123456789abcdef']
      },
      f.nodes,
      () => true,
      f.transport,
      f.mockJournal
    ),
    /Injected reset failure on srv-de/
  );

  // Journal must not have been cleared so recovery can reconcile
  const lastEntry = f.journalLog[f.journalLog.length - 1];
  assert.notEqual(lastEntry.cleared, true, 'Journal must be retained upon failure');
});
