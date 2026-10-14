const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const esbuild = require('esbuild');

function loadRoutingService() {
  const root = path.resolve(__dirname, '..');
  const filename = path.join(root, 'routing-service-test.cjs');
  const code = esbuild.buildSync({
    entryPoints: [path.join(root, 'src/services/routingService.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    define: { 'import.meta.env.DEV': 'true' },
    external: ['react', 'electron'],
    logLevel: 'silent'
  }).outputFiles[0].text;
  const compiled = new Module(filename, module);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(root);
  compiled._compile(code, filename);
  return compiled.exports.routingService;
}

test('Routing Simulator: input validation and boundary checks', () => {
  const routingService = loadRoutingService();

  // Missing both domain and IP
  assert.throws(() => {
    routingService.predictRouteLocal({
      domain: '',
      ip: '',
      port: 443,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
  }, /A destination domain or IP is required/);

  // Invalid port (< 1)
  assert.throws(() => {
    routingService.predictRouteLocal({
      domain: 'example.com',
      ip: '',
      port: 0,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
  }, /Port must be between 1 and 65535/);

  // Invalid port (> 65535)
  assert.throws(() => {
    routingService.predictRouteLocal({
      domain: 'example.com',
      ip: '',
      port: 70000,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
  }, /Port must be between 1 and 65535/);
});

test('Routing Simulator: rule matching logic, precedence and step-by-step trace', () => {
  const routingService = loadRoutingService();

  // Setup test draft rules
  routingService.draftRules = [
    {
      id: 'rule-bypass-iran',
      priority: 1,
      name: 'Bypass Iranian Banking & Domains',
      enabled: true,
      action: 'DIRECT',
      targetOutbound: 'direct',
      conditions: {
        domains: ['geosite:ir', 'suffix:shaparak.ir', 'full:asanpardakht.ir']
      }
    },
    {
      id: 'rule-block-ads',
      priority: 2,
      name: 'Block Ad and Telemetry Trackers',
      enabled: true,
      action: 'BLOCK',
      targetOutbound: 'block',
      conditions: {
        domains: ['geosite:category-ads-all', 'suffix:doubleclick.net']
      }
    },
    {
      id: 'rule-admin-only',
      priority: 3,
      name: 'VIP Client Exit Route',
      enabled: true,
      action: 'PROXY',
      targetOutbound: 'de-frankfurt-01',
      conditions: {
        domains: ['suffix:special-access.internal'],
        clientIds: ['cli-vip-001']
      }
    },
    {
      id: 'rule-port-80-redirect',
      priority: 4,
      name: 'HTTP Port 80 Intercept',
      enabled: true,
      action: 'PROXY',
      targetOutbound: 'http-proxy',
      conditions: {
        portRanges: ['80']
      }
    }
  ];

  // 1. Full exact match test
  const resExact = routingService.predictRouteLocal({
    domain: 'asanpardakht.ir',
    ip: '',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'All Clients'
  });
  assert.equal(resExact.matchedRuleId, 'rule-bypass-iran');
  assert.equal(resExact.action, 'DIRECT');
  assert.equal(resExact.isLiveServerDecision, false);
  assert.ok(resExact.evaluatedRules.length >= 1);
  assert.equal(resExact.evaluatedRules[0].matched, true);

  // 2. Suffix domain match test
  const resSuffix = routingService.predictRouteLocal({
    domain: 'subdomain.shaparak.ir',
    ip: '',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'All Clients'
  });
  assert.equal(resSuffix.matchedRuleId, 'rule-bypass-iran');
  assert.equal(resSuffix.action, 'DIRECT');

  // 3. Ad blocking match test
  const resAds = routingService.predictRouteLocal({
    domain: 'adservice.doubleclick.net',
    ip: '',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'All Clients'
  });
  assert.equal(resAds.matchedRuleId, 'rule-block-ads');
  assert.equal(resAds.action, 'BLOCK');
  assert.equal(resAds.evaluatedRules[0].matched, false, 'Rule 1 should not match ads');
  assert.equal(resAds.evaluatedRules[1].matched, true, 'Rule 2 should match ads');

  // 4. Client-restricted rule match test
  const resClientDenied = routingService.predictRouteLocal({
    domain: 'special-access.internal',
    ip: '',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'cli-regular-999'
  });
  assert.notEqual(resClientDenied.matchedRuleId, 'rule-admin-only', 'Client mismatch should skip rule');

  const resClientAllowed = routingService.predictRouteLocal({
    domain: 'special-access.internal',
    ip: '',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'cli-vip-001'
  });
  assert.equal(resClientAllowed.matchedRuleId, 'rule-admin-only');

  // 5. Port range matching
  const resHttp = routingService.predictRouteLocal({
    domain: 'unmatched-domain.com',
    ip: '',
    port: 80,
    network: 'tcp',
    protocol: 'http',
    clientId: 'All Clients'
  });
  assert.equal(resHttp.matchedRuleId, 'rule-port-80-redirect');

  // 6. Default Fallback
  const resFallback = routingService.predictRouteLocal({
    domain: 'github.com',
    ip: '140.82.121.4',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    clientId: 'All Clients'
  });
  assert.equal(resFallback.matchedRuleId, null);
  assert.equal(resFallback.matchedRuleName, 'Default System Direct Egress');
  assert.equal(resFallback.action, 'DIRECT');
  assert.equal(resFallback.finalOutbound, 'direct');
});

test('Routing Simulator: live server vs local engine honesty and fallback', async () => {
  const previousWindow = global.window;
  const routingService = loadRoutingService();

  try {
    // A. Offline / no server connected -> isLiveServerDecision must be false
    delete global.window;
    const offlineRes = await routingService.simulateRoute({
      domain: 'wikipedia.org',
      ip: '',
      port: 443,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
    assert.equal(offlineRes.isLiveServerDecision, false, 'Offline simulation must be local, never claiming live server');

    // B. Live server connected and RPC succeeds -> isLiveServerDecision must be true
    global.window = {
      sornaDesktop: {
        rpc: async (method, args) => {
          if (method === 'isLiveServer') return true;
          if (method === 'simulateInstalledRoute') {
            return {
              matchedRuleId: null,
              matchedRuleName: 'Installed Xray routing decision',
              priority: 0,
              action: 'DIRECT',
              target: 'direct',
              reason: 'Result returned by live Xray core',
              evaluatedRules: [],
              finalOutbound: 'direct',
              timestamp: new Date().toISOString(),
              simulatedLatencyMs: 0,
              latencyAvailable: false,
              traceAvailable: false
            };
          }
          throw new Error('Unexpected RPC method ' + method);
        }
      }
    };

    const liveRes = await routingService.simulateRoute({
      domain: 'wikipedia.org',
      ip: '',
      port: 443,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
    assert.equal(liveRes.isLiveServerDecision, true, 'Must report live decision when queried from live server');
    assert.equal(liveRes.target, 'direct');

    // C. Live server connected but RPC fails -> fallback to local engine with honest explanation
    global.window = {
      sornaDesktop: {
        rpc: async (method, args) => {
          if (method === 'isLiveServer') return true;
          if (method === 'simulateInstalledRoute') {
            throw new Error('Xray routing API unavailable');
          }
          throw new Error('Unexpected RPC method ' + method);
        }
      }
    };

    const fallbackRes = await routingService.simulateRoute({
      domain: 'wikipedia.org',
      ip: '',
      port: 443,
      network: 'tcp',
      protocol: 'tls',
      clientId: 'All Clients'
    });
    assert.equal(fallbackRes.isLiveServerDecision, false, 'Fallback must indicate local prediction');
    assert.ok(fallbackRes.reason.includes('Local rule engine prediction'), 'Reason must document fallback');
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});
