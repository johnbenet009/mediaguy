const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const tests=fs.readdirSync(__dirname).filter(name=>/\.test\.(?:js|cjs)$/.test(name));
if(!tests.length)throw new Error('No regression tests found.');
const result=spawnSync(process.execPath,['--test',...tests],{cwd:__dirname,stdio:'inherit'});
process.exitCode=result.status??1;
