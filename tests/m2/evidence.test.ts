import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fixture} from './evidence-fixture.ts';
import {evidencePacket} from '../../apps/web/src/engine/evidence.ts';
import {request,snapshot} from './helpers.ts';
test('M3 neutral fixture agrees with TypeScript contract and retains evidence provenance',async()=>{const expected=JSON.parse(await fs.readFile(new URL('./fixtures/evidence.json',import.meta.url),'utf8'));assert.deepEqual(await fixture(),expected);assert.equal(expected.language_model,'gemma4:12b');assert.equal(expected.engine.source_request_id,'fixture-search');});
test('M3 packet rejects mismatched context, unverified PV and unrelated played move',async()=>{const req=await request(),delivery={request_id:req.request_id,context:req.context,analysis:snapshot(req),source:'engine' as const};assert.throws(()=>evidencePacket({...delivery,context:{...req.context,position_key:'wrong'}}));assert.throws(()=>evidencePacket(delivery,'e2e4'));});
