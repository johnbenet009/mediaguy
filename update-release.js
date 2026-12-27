function isNewerStableVersion(latest, current) {
    const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
    const a = pattern.exec(String(latest));
    const b = pattern.exec(String(current));
    if (!a || !b) return false;
    for (let i = 1; i <= 3; i++) {
        const left = BigInt(a[i]);
        const right = BigInt(b[i]);
        if (left !== right) return left > right;
    }
    return false;
}
module.exports = { isNewerStableVersion };
