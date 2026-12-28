// The logic that needs no VS Code, so the tests can call it.

/** The engine's JSON files. Not `.meta`: its "id" is the file's own asset. */
const jsonFile = /\.(json|config|prefab|level|matinst|particles|curve|input|model|signal|animgraph)$/i;

/** Every `ASSET_ID_TAG(<id>)` and `"id": <id>` in the text, with its range. */
export function findIds(text: string): { id: string; start: number; end: number }[] {
    return Array.from(text.matchAll(/ASSET_ID_TAG\(\s*(\d+)\s*\)|"id"\s*:\s*"?(\d+)"?/g), m => (
        { id: m[1] ?? m[2], start: m.index, end: m.index + m[0].length }
    ));
}

/** Whether an asset ID goes where the line, cut at the cursor, ends. */
export function takesAssetId(linePrefix: string, fileName: string): boolean {
    return /ASSET_ID_TAG\(\s*\w*$/.test(linePrefix)
        || (jsonFile.test(fileName) && /"id"\s*:\s*\w*$/.test(linePrefix));
}

/** A search pattern for the references to an ID, not to longer IDs that start the same. */
export function referencePattern(id: string): string {
    return `ASSET_ID_TAG\\(\\s*${id}\\s*\\)|"id"\\s*:\\s*${id}\\b`;
}

/** The sidecar with the file's asset ID. A `.filamat` has none of its own: the `.mat`'s names it. */
export function metaPathOf(file: string): string {
    return file.endsWith('.meta') ? file : `${file.replace(/\.filamat$/i, '.mat')}.meta`;
}
