const fs = require('node:fs');
const path = require('node:path');
module.exports = dir => {
  const version = require('../../package.json').version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable release version');
  const lines = [];
  let bytes = 0;
  function visit(relative) {
    for (const item of fs.readdirSync(path.join(dir,relative), {withFileTypes:true})) {
      const name = path.join(relative,item.name);
      if (item.isSymbolicLink() || /["$\r\n]/.test(name)) throw Error(name);
      if (item.isDirectory()) {
        visit(name);
        lines.push('RMDir "$INSTDIR\\'+name+'"');
      } else {
        bytes += fs.statSync(path.join(dir,name)).size;
        lines.push('Delete "$INSTDIR\\'+name+'"');
      }
    }
  }
  visit('');
  for(const name of ['MediaGuy.exe','app/bridge.js','app/services.cjs','desktop/services.cjs','runtime/node.exe','app/public/index.html',...require('../target/ui-files.json').map(n=>'app/public/'+n)]) {
    if(!fs.existsSync(path.join(dir,name))) throw Error('Missing '+name);
  }
  fs.writeFileSync(path.join(dir,'../uninstall-files.nsh'), '\ufeff'+lines.join('\r\n'));
  fs.writeFileSync(path.join(dir,'../payload.nsh'), '\ufeff!define PAYLOAD "..\\target\\'+path.basename(dir)+'"\r\n!define VERSION "'+version+'"\r\n!define SIZE '+Math.ceil(bytes/1024)+'\r\n');
};
