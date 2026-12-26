function createBibleStore(db) {
    db.exec('CREATE TABLE IF NOT EXISTS bible_translations (id TEXT PRIMARY KEY, name TEXT NOT NULL, bundled INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS bible_verses (translation_id TEXT NOT NULL, book INTEGER NOT NULL, book_name TEXT NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (translation_id,book,chapter,verse));');
    const list = () => db.prepare('SELECT id,name FROM bible_translations WHERE bundled=0 ORDER BY name').all();
    const read = id => {
        const translation = db.prepare('SELECT id,name FROM bible_translations WHERE id=?').get(id);
        return translation ? { ...translation, verses: db.prepare('SELECT book,book_name,chapter,verse,text FROM bible_verses WHERE translation_id=? ORDER BY book,chapter,verse').all(id) } : null;
    };
    const write = db.transaction((translation, bundled = false) => {
        if (!translation || typeof translation.id !== 'string' || !translation.id || translation.id.length > 128 || typeof translation.name !== 'string' || translation.name.length > 200 || !Array.isArray(translation.verses) || translation.verses.length > 100000 || !translation.verses.length) throw new Error('Invalid Bible translation.');
        const existing = db.prepare('SELECT bundled FROM bible_translations WHERE id=?').get(translation.id);
        if (existing?.bundled && !bundled) throw new Error('Cannot replace a bundled translation.');
        db.prepare('DELETE FROM bible_verses WHERE translation_id=?').run(translation.id);
        db.prepare('INSERT OR REPLACE INTO bible_translations(id,name,bundled) VALUES (?,?,?)').run(translation.id, translation.name, Number(bundled));
        const add = db.prepare('INSERT INTO bible_verses VALUES (?,?,?,?,?,?)');
        for (const v of translation.verses) {
            if (!v || !Number.isInteger(v.book) || v.book < 1 || v.book > 66 || !Number.isInteger(v.chapter) || v.chapter < 1 || !Number.isInteger(v.verse) || v.verse < 1 || typeof v.book_name !== 'string' || typeof v.text !== 'string' || v.text.length > 20000) throw new Error('Invalid Bible verse.');
            add.run(translation.id,v.book,v.book_name,v.chapter,v.verse,v.text);
        }
        return true;
    });
    return { list, read, write };
}
module.exports = { createBibleStore };
