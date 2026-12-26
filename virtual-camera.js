const { spawn } = require('child_process');
const net = require('net');

const FRAME_MAGIC = 0x4D474659;
const FRAME_WIDTH = 640;
const FRAME_HEIGHT = 480;
const FRAME_SIZE = FRAME_WIDTH * FRAME_HEIGHT * 4;

function buildFramePacket(frame, width = FRAME_WIDTH, height = FRAME_HEIGHT) {
    const size = width * height * 4;
    if (!Buffer.isBuffer(frame) || frame.length !== size) throw new Error('Invalid virtual camera frame size.');
    const header = Buffer.alloc(16);
    header.writeUInt32LE(FRAME_MAGIC, 0);
    header.writeUInt32LE(width, 4);
    header.writeUInt32LE(height, 8);
    header.writeUInt32LE(size, 12);
    return [header, frame];
}

function createVirtualCameraController({
    helperPath,
    sourceDllPath,
    sourceClsid,
    getOutputWindow,
}) {
    let helperProcess = null;
    let pipeSocket = null;
    let captureTimer = null;
    let startPromise = null;
    let running = false;

    const connectPipe = () => {
        if (pipeSocket && !pipeSocket.destroyed) return;
        const socket = net.createConnection('\\\\?\\pipe\\MediaGuyVirtualCamera');
        socket.on('error', () => {
            if (pipeSocket === socket) pipeSocket = null;
        });
        socket.on('close', () => {
            if (pipeSocket === socket) pipeSocket = null;
        });
        pipeSocket = socket;
    };

    const captureFrame = async () => {
        const outputWindow = getOutputWindow();
        if (!outputWindow || outputWindow.isDestroyed() || !pipeSocket || pipeSocket.destroyed) {
            connectPipe();
            return;
        }
        try {
            const image = await outputWindow.capturePage();
            const resized = image.resize({ width: FRAME_WIDTH, height: FRAME_HEIGHT, quality: 'better' });
            const frame = resized.toBitmap();
            if (frame.length !== FRAME_SIZE) return;
            const [header, packetFrame] = buildFramePacket(frame);
            pipeSocket.write(header);
            pipeSocket.write(packetFrame);
        } catch (error) {
            console.error('Could not capture the virtual camera frame:', error);
        }
    };

    const start = () => {
        if (running) return Promise.resolve({ ok: true, running: true });
        if (startPromise) return startPromise;
        startPromise = new Promise((resolve, reject) => {
            const helper = spawn(helperPath, [
                '--source-dll', sourceDllPath,
                '--source-clsid', sourceClsid,
            ], {
                stdio: ['pipe', 'pipe', 'pipe'],
                windowsHide: true,
            });
            helperProcess = helper;
            let output = '';
            let settled = false;
            const timeout = setTimeout(() => {
                if (settled) return;
                settled = true;
                helper.kill();
                reject(new Error('MediaGuy virtual camera did not start within 15 seconds.'));
            }, 15000);
            helper.stdout.on('data', chunk => {
                output += chunk.toString();
                if (!settled && output.includes('READY')) {
                    settled = true;
                    clearTimeout(timeout);
                    running = true;
                    connectPipe();
                    captureTimer = setInterval(() => void captureFrame(), 250);
                    resolve({ ok: true, running: true });
                }
            });
            helper.stderr.on('data', chunk => {
                output += chunk.toString();
            });
            helper.once('error', error => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                reject(error);
            });
            helper.once('exit', code => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timeout);
                    reject(new Error(`MediaGuy virtual camera exited before starting (${code}). ${output.slice(-400)}`));
                }
                running = false;
                if (captureTimer) clearInterval(captureTimer);
                captureTimer = null;
                if (pipeSocket) pipeSocket.destroy();
                pipeSocket = null;
            });
        }).finally(() => {
            startPromise = null;
        });
        return startPromise;
    };

    const stop = () => {
        if (captureTimer) clearInterval(captureTimer);
        captureTimer = null;
        if (pipeSocket) pipeSocket.destroy();
        pipeSocket = null;
        if (helperProcess && !helperProcess.killed) {
            helperProcess.stdin.write('stop\n');
            setTimeout(() => {
                if (helperProcess && !helperProcess.killed) helperProcess.kill();
            }, 3000).unref();
        }
        helperProcess = null;
        running = false;
        return { ok: true, running: false };
    };

    return {
        start,
        stop,
        status: () => ({ ok: true, running }),
    };
}

module.exports = { createVirtualCameraController, buildFramePacket };
