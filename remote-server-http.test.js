const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const remoteServer = require('./remote-server');

const findAvailablePort = async () => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
    return port;
};

test('remote server rejects traversal, unsupported methods, and serves HEAD without a body', async t => {
    const port = await findAvailablePort();
    await remoteServer.start({ directory: path.join(__dirname, 'public'), port });
    t.after(() => remoteServer.stop());

    const traversal = await fetch(`http://127.0.0.1:${port}/..%2f..%2fpackage.json`, {
        redirect: 'manual',
    });
    assert.equal(traversal.status, 403);

    const post = await fetch(`http://127.0.0.1:${port}/index.html`, { method: 'POST' });
    assert.equal(post.status, 405);

    const head = await fetch(`http://127.0.0.1:${port}/index.html`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal((await head.text()).length, 0);
});
