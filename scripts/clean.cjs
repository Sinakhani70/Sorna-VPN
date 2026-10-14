const fs = require('node:fs');
const path = require('node:path');

const workspace = fs.realpathSync(path.join(__dirname, '..'));
for (const name of ['dist', 'server.js']) {
  const target = path.resolve(workspace, name);
  if (path.dirname(target) !== workspace) throw Error('Cleanup target is outside the workspace');
  if (!fs.existsSync(target)) continue;
  const stat = fs.lstatSync(target);
  // Do not traverse a build directory redirected outside this checkout.
  if (stat.isSymbolicLink()) throw Error('Cleanup target is a symbolic link: ' + name);
  const resolved = fs.realpathSync(target);
  if (path.dirname(resolved) !== workspace) throw Error('Resolved cleanup target is outside the workspace');
  fs.rmSync(target, {recursive: name === 'dist', force: true});
}
