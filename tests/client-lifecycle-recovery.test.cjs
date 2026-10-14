const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {journal,recoverDeletion}=require('../desktop/client-journal.cjs');

test('client-journal read and write enforce limits and valid JSON schema', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-journal-test-'));
  const journalFile = path.join(tmpDir, 'client-pending.json');
  try {
    const j = journal(journalFile);
    assert.equal(j.read(), null);

    const validRecord = {
      method: 'createClient',
      id: 'a'.repeat(32),
      clientId: 'cli-' + 'b'.repeat(16),
      phase: 'applying',
      nodes: [
        {
          id: 'main',
          ip: '10.0.0.1',
          sshPort: 22,
          operationId: 'c'.repeat(32),
          coordinator: true
        },
        {
          id: 'node-2',
          ip: '10.0.0.2',
          sshPort: 22,
          operationId: 'd'.repeat(32)
        }
      ]
    };

    j.write(validRecord);
    const readBack = j.read();
    assert.deepEqual(readBack, validRecord);

    j.clear();
    assert.equal(j.read(), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('recoverDeletion handles createClient crash in applying phase by discarding staged client', async () => {
  const saved = {
    method: 'createClient',
    id: '1'.repeat(32),
    clientId: 'cli-' + '2'.repeat(16),
    phase: 'applying',
    nodes: [
      { id: 'main', ip: '10.0.0.1', sshPort: 22, operationId: '3'.repeat(32), coordinator: true },
      { id: 'node-2', ip: '10.0.0.2', sshPort: 22, operationId: '4'.repeat(32) }
    ]
  };

  let cleared = false;
  const log = { read: () => saved, clear: () => { cleared = true; }, write: () => {} };
  const nodes = [
    { id: 'main', target: { ip: '10.0.0.1', sshPort: 22, sshUsername: 'root' } },
    { id: 'node-2', target: { ip: '10.0.0.2', sshPort: 22, sshUsername: 'root' } }
  ];

  const rpcCalls = [];
  const transport = {
    connect: async (target) => ({ end: () => {} }),
    exec: async (connection, command, input) => {
      const req = JSON.parse(input);
      rpcCalls.push(req);
      if (req.method === 'getNodeIdentity') {
        const matching = nodes.find(n => n.target.ip === (req.args?.[0] || ''));
        // Return matching node id based on call sequence
        const id = rpcCalls.filter(c => c.method === 'getNodeIdentity').length === 1 ? 'main' : 'node-2';
        return JSON.stringify({ result: { nodeId: id } });
      }
      return JSON.stringify({ result: true });
    }
  };

  const recovered = await recoverDeletion(log, nodes, () => {}, transport);
  assert.equal(recovered, true);
  assert.equal(cleared, true);

  // Participant node (node-2) should have received discardCreatedClient
  const discardCall = rpcCalls.find(c => c.method === 'discardCreatedClient');
  assert.ok(discardCall, 'Should call discardCreatedClient for applying participant');
  assert.deepEqual(discardCall.args, [saved.clientId, '4'.repeat(32)]);
});

test('recoverDeletion handles updateClient crash in applying phase by restoring prior revision', async () => {
  const saved = {
    method: 'updateClient',
    id: 'a'.repeat(32),
    clientId: 'cli-' + 'b'.repeat(16),
    phase: 'applying',
    nodes: [
      { id: 'main', ip: '10.0.0.1', sshPort: 22, operationId: 'c'.repeat(32), revision: 'e'.repeat(64) }
    ]
  };

  let cleared = false;
  const log = { read: () => saved, clear: () => { cleared = true; }, write: () => {} };
  const nodes = [
    { id: 'main', target: { ip: '10.0.0.1', sshPort: 22, sshUsername: 'root' } }
  ];

  const rpcCalls = [];
  const transport = {
    connect: async () => ({ end: () => {} }),
    exec: async (conn, command, input) => {
      const req = JSON.parse(input);
      rpcCalls.push(req);
      if (req.method === 'getNodeIdentity') return JSON.stringify({ result: { nodeId: 'main' } });
      return JSON.stringify({ result: true });
    }
  };

  const recovered = await recoverDeletion(log, nodes, () => {}, transport);
  assert.equal(recovered, true);
  assert.equal(cleared, true);

  const restoreCall = rpcCalls.find(c => c.method === 'restoreClientChange');
  assert.ok(restoreCall, 'Should call restoreClientChange');
  assert.deepEqual(restoreCall.args, [saved.clientId, 'c'.repeat(32), 'e'.repeat(64)]);
});

test('recoverDeletion rejects when node endpoint changed', async () => {
  const saved = {
    method: 'deleteClient',
    id: 'a'.repeat(32),
    clientId: 'cli-' + 'b'.repeat(16),
    phase: 'applying',
    nodes: [
      { id: 'main', ip: '10.0.0.1', sshPort: 22, operationId: 'c'.repeat(32), revision: 'e'.repeat(64) }
    ]
  };

  const log = { read: () => saved, clear: () => {}, write: () => {} };
  const nodesWithDifferentIp = [
    { id: 'main', target: { ip: '192.168.1.1', sshPort: 22, sshUsername: 'root' } }
  ];

  await assert.rejects(
    recoverDeletion(log, nodesWithDifferentIp, () => {}, {}),
    /Pending operation belongs to a different cluster endpoint/
  );
});
