const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const esbuild = require('esbuild');
const React = require('react');
const { renderToString } = require('react-dom/server');

test('Help Center diagnostics uses real/bounded diagnostics contract and avoids fake ACKs', async () => {
  const root = path.resolve(__dirname, '..');
  
  // Build and load apiService
  const apiOutput = esbuild.buildSync({
    entryPoints: [path.join(root, 'src/services/apiService.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    define: { 'import.meta.env.DEV': 'true' },
    external: ['react', 'electron'],
    logLevel: 'silent'
  }).outputFiles[0].text;

  const apiFilename = path.join(root, 'api-service-test.cjs');
  const apiModule = new Module(apiFilename, module);
  apiModule.filename = apiFilename;
  apiModule.paths = Module._nodeModulePaths(root);
  apiModule._compile(apiOutput, apiFilename);
  const { apiService } = apiModule.exports;

  // 1. In offline/preview mode, runDiagnostics must return an honest unavailable report
  const previewReport = await apiService.runDiagnostics();
  assert.equal(previewReport.overallStatus, 'unavailable', 'Offline preview report must be unavailable, never fabricated pass');
  assert.ok(Array.isArray(previewReport.items), 'Report must contain structured items');
  assert.equal(previewReport.items.length, 4, 'Must contain 4 structured diagnostic checkpoints');
  for (const item of previewReport.items) {
    assert.equal(item.status, 'unavailable', `Item ${item.id} must be unavailable in offline preview`);
    assert.equal(item.latencyMs, undefined, `Item ${item.id} must not have fake latency`);
    assert.ok(item.explanation.includes('Offline preview mode') || item.explanation.includes('not connected'), 'Must provide clear honest explanation');
  }

  // 2. When bridge RPC is available, apiService routes to runDiagnostics
  const rpcCalls = [];
  const mockReport = {
    timestamp: Date.now(),
    overallStatus: 'pass',
    items: [
      { id: 'tcp-inbound', name: 'Port 443 TCP Handshake (REALITY)', target: '127.0.0.1:443', status: 'pass', latencyMs: 18, explanation: 'Real handshake OK' },
      { id: 'udp-wireguard', name: 'WireGuard UDP Roundtrip', target: '127.0.0.1:51820', status: 'pass', latencyMs: 12, explanation: 'UDP verified' },
      { id: 'sni-fallback', name: 'SNI Fallback Camouflage', target: 'yahoo.com:443', status: 'pass', latencyMs: 34, explanation: 'TLS OK' },
      { id: 'dns-resolution', name: 'DNS Resolution Check', target: 'github.com:443', status: 'pass', latencyMs: 15, explanation: 'DNS OK' }
    ],
    logs: ['Check completed']
  };

  const prevWindow = global.window;
  global.window = {
    sornaDesktop: {
      rpc: async (method, args) => {
        rpcCalls.push({ method, args });
        if (method === 'runDiagnostics') return mockReport;
        throw new Error('Unexpected RPC call: ' + method);
      }
    }
  };

  try {
    const liveReport = await apiService.runDiagnostics();
    assert.deepEqual(rpcCalls, [{ method: 'runDiagnostics', args: [] }]);
    assert.equal(liveReport.overallStatus, 'pass');
    assert.equal(liveReport.items[0].latencyMs, 18);
  } finally {
    if (prevWindow === undefined) delete global.window;
    else global.window = prevWindow;
  }
});

test('HelpCenterScreen renders honest initial pending state without fabricated 28ms strings', async () => {
  const root = path.resolve(__dirname, '..');
  const prevWindow = global.window;
  const prevStorage = global.localStorage;
  global.window = {};
  global.localStorage = { getItem: () => null, setItem: () => {} };

  try {
    const output = esbuild.buildSync({
      entryPoints: [path.join(root, 'src/components/screens/HelpCenterScreen.tsx')],
      bundle: true,
      write: false,
      platform: 'node',
      format: 'cjs',
      external: ['react', 'lucide-react'],
      logLevel: 'silent'
    }).outputFiles[0].text;

    const filename = path.join(root, 'help-center-screen-test.cjs');
    const compModule = new Module(filename, module);
    compModule.filename = filename;
    compModule.paths = Module._nodeModulePaths(root);
    compModule._compile(output, filename);
    const { HelpCenterScreen } = compModule.exports;

    // Load AppContext
    const ctxOutput = esbuild.buildSync({
      entryPoints: [path.join(root, 'src/context/AppContext.tsx')],
      bundle: true,
      write: false,
      platform: 'node',
      format: 'cjs',
      external: ['react'],
      logLevel: 'silent'
    }).outputFiles[0].text;
    const ctxFilename = path.join(root, 'app-ctx-test.cjs');
    const ctxModule = new Module(ctxFilename, module);
    ctxModule.filename = ctxFilename;
    ctxModule.paths = Module._nodeModulePaths(root);
    ctxModule._compile(ctxOutput, ctxFilename);
    const { AppProvider } = ctxModule.exports;

    const html = renderToString(React.createElement(AppProvider, null, React.createElement(HelpCenterScreen)));
    // In initial rendered state, no fake ACK in 28ms or fake measurements should be displayed
    assert.ok(!html.includes('ACK in 28ms'), 'Initial render must not include hardcoded fake 28ms ACK');
    assert.ok(!html.includes('۲۸ میلی‌ثانیه'), 'Initial render must not include hardcoded fake Persian 28ms ACK');
  } finally {
    if (prevWindow === undefined) delete global.window;
    else global.window = prevWindow;
    if (prevStorage === undefined) delete global.localStorage;
    else global.localStorage = prevStorage;
  }
});
