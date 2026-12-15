/** Observe allocations of the pinned engine in a dedicated Node process. */
const {readFileSync} = require('node:fs');
const candidate = readFileSync('.cache/m6-1/nn-61e7af4bb97d.nnue');
const allocations = new Set();
const OriginalBuffer = globalThis.ArrayBuffer;
globalThis.ArrayBuffer = new Proxy(OriginalBuffer, {
    construct(Target, args) {
        const buffer = Reflect.construct(Target, args);
        if (buffer.byteLength >= candidate.length) allocations.add(buffer);
        return buffer;
    },
});
const write = process.stdout.write;
let verified = false;
process.stdout.write = function observe(chunk, ...args) {
    if (!verified && String(chunk).includes('bestmove')) {
        verified = true;
        for (const memory of allocations) {
            const offset = Buffer.from(memory).indexOf(candidate);
            if (offset >= 0) {
                write.call(this, 'verified_nnue_memory_offset ' + offset + '\n');
                break;
            }
        }
    }
    if (verified && String(chunk).includes('bestmove')) {
        const result = write.call(this, chunk, ...args);
        setTimeout(() => process.exit(0), 25);
        return result;
    }
    return write.call(this, chunk, ...args);
};
