import test from 'node:test';import assert from 'node:assert/strict';
import {foregroundKind} from '../src/lib/foreground.mjs';
test('前景随主题但保留显式选择，包括关闭',()=>{
 assert.equal(foregroundKind({}),'petals');assert.equal(foregroundKind({appearance:{theme:'christmas'}}),'snow');
 for(const foreground of ['none','petals','snow'])for(const theme of ['default','christmas'])assert.equal(foregroundKind({foreground,appearance:{theme}}),foreground);
 assert.equal(foregroundKind({foreground:'auto',appearance:{theme:'christmas'}}),'snow');
});
