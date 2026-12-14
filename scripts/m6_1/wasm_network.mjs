/** Inspect shared linear memory initialized by the pinned upstream WASM. */
import {readFileSync} from 'node:fs';

const [binary, glue, network] = process.argv.slice(2);
const module = new WebAssembly.Module(readFileSync(binary));
const source = readFileSync(glue, 'utf8');
const memoryConfig = source.match(/new WebAssembly\.Memory\(\{initial:(\d+),maximum:(\d+),shared:!0\}\)/);
if (!memoryConfig) throw new Error('SHARED_MEMORY_CONFIG_UNKNOWN');
const memory = new WebAssembly.Memory({initial: Number(memoryConfig[1]), maximum: Number(memoryConfig[2]), shared:true});
const imports = {};
for (const item of WebAssembly.Module.imports(module)) {
    imports[item.module] ??= {};
    if (item.kind === 'memory') imports[item.module][item.name] = memory;
    else if (item.kind === 'function') imports[item.module][item.name] = () => { throw new Error('UNEXPECTED_WASM_HOST_CALL'); };
    else throw new Error('UNEXPECTED_WASM_IMPORT');
}
new WebAssembly.Instance(module, imports);
const offset = Buffer.from(memory.buffer).indexOf(readFileSync(network));
if (offset < 0) throw new Error('SHARED_NETWORK_PAYLOAD_NOT_FOUND');
console.log(offset);
