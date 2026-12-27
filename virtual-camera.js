const FRAME_MAGIC = 0x4D474659;
const FRAME_WIDTH = 640;
const FRAME_HEIGHT = 480;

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

function createVirtualCameraController() {
    return {
        start: async () => ({ ok: false, running: false, message: 'Virtual webcam output is unavailable in this build.' }),
        stop: () => ({ ok: true, running: false }),
        status: () => ({ ok: true, running: false, available: false }),
    };
}

module.exports = { createVirtualCameraController, buildFramePacket };
