import * as assert from 'assert';
import { findIds, metaPathOf, referencePattern, takesAssetId } from '../assetIds';

suite('Asset IDs', () => {
    test('finds the IDs in a line', () => {
        const line = 'a(ASSET_ID_TAG( 43 ), ASSET_ID_TAG(5829301847562913)); {"id":7} {"id" : "8"}';
        const found = findIds(line);
        assert.deepStrictEqual(found.map(f => f.id), ['43', '5829301847562913', '7', '8']);
        assert.strictEqual(line.slice(found[0].start, found[0].end), 'ASSET_ID_TAG( 43 )');
        assert.strictEqual(line.slice(found[2].start, found[2].end), '"id":7');
        assert.deepStrictEqual(findIds('"uid": 4, "id": x, ASSET_ID_TAG(kId)'), []);
    });

    test('completes where an ID goes', () => {
        assert.ok(takesAssetId('auto id = ASSET_ID_TAG(', 'main.cpp'));
        assert.ok(takesAssetId('ASSET_ID_TAG( cube', 'main.cpp'));
        for (const file of ['a.json', 'a.level', 'a.prefab', 'a.particles', 'a.curve', 'game.config']) {
            assert.ok(takesAssetId('  "mesh": {"id":', file), file);
            assert.ok(takesAssetId('  "id": ', file), file);
        }
        assert.ok(!takesAssetId('"id": ', 'cube.glb.meta'), 'a .meta holds its own ID');
        assert.ok(!takesAssetId('"id": ', 'main.cpp'));
        assert.ok(!takesAssetId('"id": 43, ', 'a.json'));
        assert.ok(!takesAssetId('"name": ', 'a.json'));
        assert.ok(!takesAssetId('ASSET_ID_TAG(43)', 'main.cpp'));
    });

    test('searches for that ID only', () => {
        const pattern = new RegExp(referencePattern('43'));
        for (const line of ['ASSET_ID_TAG(43)', 'ASSET_ID_TAG( 43 )', '"id":43}', '"id" : 43,', '"id": 43']) {
            assert.ok(pattern.test(line), line);
        }
        for (const line of ['ASSET_ID_TAG(430)', 'ASSET_ID_TAG(143)', '"id": 430', '"id": 143', '"uid": 43', '43']) {
            assert.ok(!pattern.test(line), line);
        }
    });

    test('knows where the ID of a file is', () => {
        assert.strictEqual(metaPathOf('/a/cube.glb'), '/a/cube.glb.meta');
        assert.strictEqual(metaPathOf('/a/cube.glb.meta'), '/a/cube.glb.meta');
        assert.strictEqual(metaPathOf('/a/red.filamat'), '/a/red.mat.meta');
        assert.strictEqual(metaPathOf('/a/red.mat'), '/a/red.mat.meta');
    });
});
