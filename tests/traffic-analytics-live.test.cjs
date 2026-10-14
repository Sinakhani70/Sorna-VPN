const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const esbuild=require('esbuild');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');

test('live chart renders supplied measurements and excludes preview numbers and filters',()=>{
  const root=path.resolve(__dirname,'..');
  const code=esbuild.buildSync({entryPoints:[path.join(root,'src/components/common/TrafficChart.tsx')],bundle:true,write:false,platform:'node',format:'cjs',external:['react'],logLevel:'silent'}).outputFiles[0].text;
  const filename=path.join(root,'traffic-chart-test.cjs');
  const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
  const view=renderToStaticMarkup(React.createElement(compiled.exports.TrafficChart,{live:true,showTimeFilter:false,samples:[{rx:1,tx:2,label:'11:00 UTC'},{rx:3,tx:4,label:'12:00 UTC'}]}));
  assert.match(view,/Observed Hourly Xray Throughput/);
  assert.match(view,/3\.000/);assert.match(view,/4\.000/);
  assert.doesNotMatch(view,/14\.8|4\.2|<button|-15m/);
  const empty=renderToStaticMarkup(React.createElement(compiled.exports.TrafficChart,{live:true,showTimeFilter:false,samples:[]}));
  assert.match(empty,/No measured history available/);
  assert.doesNotMatch(empty,/NaN|undefined/);
});

test('desktop traffic adapter rejects disconnected empty inventories instead of rendering them as measurements',async()=>{
  const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/trafficAnalytics.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  const calls=[];
  const context={module:{exports:{}},window:{sornaDesktop:{rpc:async(method,args)=>{calls.push({method,args});return [];}}}};
  vm.runInNewContext(code,context);
  await assert.rejects(context.module.exports.readTrafficAnalytics('24h'),/connect to an updated server/);
  assert.equal(calls[0].method,'getTrafficAnalytics');
});
