const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const remoteServer = require('../remote-server');

const root = path.resolve(__dirname, '..');
const publicDirectory = path.join(root, 'public');
const screenshotDirectory = path.join(__dirname, 'screenshots');
const guideAssetsDirectory = path.join(root, 'vite-core', 'public', 'guide');
const chromePath = [
	process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
	process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
	process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
].find(candidate => candidate && fs.existsSync(candidate));
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

if (!chromePath) throw new Error('Google Chrome was not found. Install Chrome to capture guide screenshots.');
fs.mkdirSync(screenshotDirectory, { recursive: true });
fs.mkdirSync(guideAssetsDirectory, { recursive: true });

const capture = async () => {
	const remoteStatus = await remoteServer.start({ directory: publicDirectory, port: 9174 });
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mediaguy-help-'));

	const browser = await puppeteer.launch({
		executablePath: chromePath,
		headless: true,
		userDataDir,
		args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'],
	});
	try {
		const page = await browser.newPage();
		page.on('console', message => console.log(`Chrome ${message.type()}: ${message.text()}`));
		page.on('pageerror', error => console.error(`App page error: ${error.message}`));
		await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
		await page.evaluateOnNewDocument(() => {
			if (location.protocol === 'file:') localStorage.setItem('projectDisplay', '2');
			localStorage.setItem('stageTimerTranscript', 'Today we will read John 3:16 and remember that love is shown through patient care for one another.');
			localStorage.setItem('stageTimerAutoProjectBible', 'false');
			localStorage.setItem('stageTimerBibleAutoDetect', 'true');
			localStorage.setItem('bibleSongsLibrary', JSON.stringify([{
				id: 'guide-sample-song',
				title: 'Morning Mercy',
				lyrics: 'Your mercy meets the morning\nYour steady love will lead us\nWe lift our hearts in gratitude\nAnd walk in hope today\n\nThrough every changing season\nYour faithful light is with us\nWe sing with joy and confidence\nYour love will never fade',
				updatedAt: Date.now(),
			}]));
			localStorage.setItem('songEditorSelectedId', 'guide-sample-song');
			window.electronAPI = {
				checkInternetConnection: async () => ({ online: true, checkedAt: Date.now(), checks: [] }),
				getCopilotTokenStatus: async () => ({ configured: true, encryptionAvailable: true }),
				getAiProviderStatus: async () => ({ copilot: false, encryptionAvailable: true }),
				getDisplays: async () => [{ id: 2, label: 'Presentation display', isPrimary: false, isUsedByMainTimer: false }],
				requestStartupDisplay: async () => null,
				onDisplaysChanged: () => () => undefined,
				onBibleProjectionClosed: () => () => undefined,
				onSpeechRecognitionEvent: () => () => undefined,
				onRemoteCommand: () => () => undefined,
				dbGet: async () => null,
				dbSet: async () => ({ ok: true }),
				remotePublish: () => undefined,
			};
		});
		await page.goto(pathToFileURL(path.join(publicDirectory, 'index.html')).href);
		try {
			await page.waitForSelector('button[aria-label="Timer, draggable navigation tab"]', { timeout: 15000 });
		} catch (error) {
			console.error('App content did not load:', (await page.locator('body').innerText()).slice(0, 1000));
			throw error;
		}

		await page.locator('button[aria-label="Timer, draggable navigation tab"]').click();
		await pause(500);
		await page.screenshot({ path: path.join(screenshotDirectory, 'timer-dashboard.png') });

		await page.locator('button[aria-label="Bible/Songs, draggable navigation tab"]').click();
		await pause(500);
		await page.screenshot({ path: path.join(screenshotDirectory, 'bible.png') });
		await page.locator('button[aria-label="Songs workspace tab"]').click();
		await pause(500);
		await page.screenshot({ path: path.join(screenshotDirectory, 'songs.png') });
		await page.locator('button[aria-label="Bible workspace tab"]').click();
		await pause(300);
		await page.locator('button[aria-label="Open Auto Detect and transcription panel"]').click();
		await pause(700);
		await page.evaluate(() => window.dispatchEvent(new CustomEvent('stage-timer-transcription-state', { detail: { isListening: true } })));
		await pause(200);
		await page.screenshot({ path: path.join(screenshotDirectory, 'transcribe.png') });
		await page.locator('button[aria-label="Close auto detect panel"]').click();
		await pause(300);
		await page.evaluate(() => window.dispatchEvent(new CustomEvent('stage-timer-transcription-state', { detail: { isListening: true } })));
		await pause(200);
		await page.locator('button[aria-label="Enable Auto Project"]').click();
		await pause(200);
		await page.evaluate(() => window.dispatchEvent(new CustomEvent('stage-timer-bible-suggestion', {
			detail: { book: 'John', chapter: 3, verse: 16, label: 'John 3:16' },
		})));
		await pause(250);
		await page.screenshot({ path: path.join(screenshotDirectory, 'auto-project.png') });
		await page.locator('button[aria-label="Dismiss Scripture suggestion"]').click();
		await page.locator('button[aria-label="Disable Auto Project"]').click();
		await page.locator('button[aria-label="Open Auto Detect and transcription panel"]').click();
		await pause(500);
		await page.locator('button[aria-label="AI provider settings"]').click();
		await pause(500);
		await page.screenshot({ path: path.join(screenshotDirectory, 'ai-settings.png') });
		await page.locator('button[aria-label="Close settings"]').click();
		await page.locator('button[aria-label="Close auto detect panel"]').click();

		await page.locator('button[aria-label="Display & Background, draggable navigation tab"]').click();
		await pause(700);
		await page.screenshot({ path: path.join(screenshotDirectory, 'cameras.png') });
		await page.locator('button[aria-label="Open display settings"]').click();
		await pause(500);
		await page.screenshot({ path: path.join(screenshotDirectory, 'display-settings.png') });
		await page.locator('button[aria-label="Close display settings"]').click();

		const mobilePage = await browser.newPage();
		await mobilePage.setViewport({ width: 430, height: 932, deviceScaleFactor: 1 });
		mobilePage.on('console', message => console.log(`Remote Chrome ${message.type()}: ${message.text()}`));
		mobilePage.on('pageerror', error => console.error(`Remote page error: ${error.message}`));
		await mobilePage.evaluateOnNewDocument(() => {
			const reference = { book: 'John', chapter: 3, verse: 16, label: 'John 3:16' };
			class ScreenshotSocket {
				static CONNECTING = 0;
				static OPEN = 1;
				static CLOSING = 2;
				static CLOSED = 3;
				readyState = ScreenshotSocket.CONNECTING;
				onopen = null;
				onmessage = null;
				onclose = null;
				onerror = null;
				constructor() {
					setTimeout(() => {
						this.readyState = ScreenshotSocket.OPEN;
						this.onopen?.({ target: this });
						this.onmessage?.({ data: JSON.stringify({ type: 'auth', required: false, ok: true, role: 'remote', clientId: 'guide-screenshot' }), target: this });
						this.onmessage?.({ data: JSON.stringify({ type: 'state', state: { serverTime: Date.now(), transcribe: { transcript: 'The Lord is my shepherd; I shall not want.', interim: '', isListening: true, status: 'Listening', bibleReference: reference }, bible: { books: [], bookId: 43, chapter: 3, verse: 16, presented: '', isShowing: false } } }), target: this });
					}, 25);
				}
				send() {}
				close() { this.readyState = ScreenshotSocket.CLOSED; this.onclose?.({ target: this }); }
			}
			window.WebSocket = ScreenshotSocket;
		});
		await mobilePage.goto(`http://127.0.0.1:${remoteStatus.port}/#/remote/bible/control`);
		let remoteCueCaptured = false;
		try {
			await mobilePage.waitForFunction(() => document.body.innerText.toLowerCase().includes('scripture heard'), { timeout: 15000 });
			await pause(500);
			await mobilePage.screenshot({ path: path.join(screenshotDirectory, 'remote-bible-cue.png'), fullPage: true });
			remoteCueCaptured = true;
		} catch {
			console.error('Remote cue did not render:', (await mobilePage.evaluate(() => document.body.innerText)).slice(0, 1800));
			await mobilePage.screenshot({ path: path.join(screenshotDirectory, 'remote-bible-cue-debug.png'), fullPage: true });
		}
		await mobilePage.close();

		for (const screenshot of [
			'timer-dashboard.png',
			'bible.png',
			'songs.png',
			'transcribe.png',
			'auto-project.png',
			'ai-settings.png',
			'cameras.png',
			'display-settings.png',
			...(remoteCueCaptured ? ['remote-bible-cue.png'] : []),
		]) {
			fs.copyFileSync(path.join(screenshotDirectory, screenshot), path.join(guideAssetsDirectory, screenshot));
		}
	} finally {
		await browser.close();
		await remoteServer.stop();
		fs.rmSync(userDataDir, { recursive: true, force: true });
	}
};

capture().catch(error => {
	console.error(error);
	process.exitCode = 1;
});