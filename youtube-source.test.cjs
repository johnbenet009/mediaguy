const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseYouTubeSource, buildYouTubeEmbedUrl } = require('./vite-core/src/components/youtubeSource.js');

test('parses YouTube video, short, and playlist URLs', () => {
    assert.deepEqual(parseYouTubeSource('https://youtu.be/AbCd_123-Xyz'), {
        videoId: 'AbCd_123-Xyz',
        playlistId: '',
    });
    assert.deepEqual(parseYouTubeSource('https://youtube.com/watch?v=AbCd_123-Xyz&list=PL123456789'), {
        videoId: 'AbCd_123-Xyz',
        playlistId: 'PL123456789',
    });
    assert.deepEqual(parseYouTubeSource('https://youtube.com/playlist?list=PL123456789'), {
        videoId: '',
        playlistId: 'PL123456789',
    });
});

test('builds muted looping YouTube embeds', () => {
    const embed = buildYouTubeEmbedUrl('https://youtu.be/AbCd_123-Xyz', 'one', true);
    assert.match(embed, /^https:\/\/www\.youtube\.com\/embed\/AbCd_123-Xyz\?/);
    assert.match(embed, /origin=https%3A%2F%2Fmediaguy\.app/);
    assert.match(embed, /autoplay=1/);
    assert.match(embed, /mute=1/);
    assert.match(embed, /loop=1/);
    assert.match(embed, /playlist=AbCd_123-Xyz/);
});
