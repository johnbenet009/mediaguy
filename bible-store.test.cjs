const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createBibleStore } = require('./bible-store');
test('stores imported verses in normalized order and rolls back invalid imports', () => {
    const db = new DatabaseSync(':memory:');
    db.transaction = fn => (...args) => { db.exec('BEGIN'); try { const result = fn(...args); db.exec('COMMIT'); return result; } catch (e) { db.exec('ROLLBACK'); throw e; } };
    const store = createBibleStore(db);
    const verse = {book:1,book_name:'Genesis',chapter:1,verse:2,text:'Example text'};
    store.write({id:'test',name:'Test',verses:[verse,{...verse,verse:1}]});
    assert.deepEqual(store.list().map(row => row.id), ['test']);
    assert.deepEqual(store.read('test').verses.map(row => row.verse), [1,2]);
    assert.throws(() => store.write({id:'test',name:'Test',verses:[{...verse,book:99}]}), /Invalid Bible verse/);
    assert.equal(store.read('test').verses.length, 2);
    store.write({id:'bundled',name:'Bundled',verses:[verse]},true);
    assert.throws(() => store.write({id:'bundled',name:'Changed',verses:[verse]}), /Cannot replace/);
    assert.equal(store.list().length,1);
    db.close();
});
