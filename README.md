# s3d-asset-helper

Asset IDs and `.meta` files of the [S3D engine](https://github.com/ReDDarKwh/shady3d) in VS Code.

Open the game's (or the engine's) folder as the workspace. Names come from `assetInfoCache.json` at its root, which every build and the engine's asset watcher rewrite.

- **Name hints, hover, go to definition** on `ASSET_ID_TAG(<id>)` and `"id": <id>`.
- **Completion** of asset IDs inside `ASSET_ID_TAG(`, and after `"id":` in the engine's JSON files (`.json`, `.config`, `.prefab`, `.particles`, `.curve`, ...; not `.meta`).
- **S3D: Copy asset ID** (explorer context menu, on an asset or its `.meta`; also in the Command Palette for the open file).
- **S3D: Find references to asset** (the same menu, or on an ID in the editor): searches `ASSET_ID_TAG(<id>)` and `"id": <id>`.
- **`.meta` checks and completion** from the engine's `schemas/meta/` (`engine/schemas/meta/` in a game): textures, audio, prefabs and levels. `.meta` files open as JSON in every workspace; in a project where they are something else (Unity's are YAML), set `"files.associations": {"*.meta": "yaml"}` there.
- **`s3d.hideMetaFiles`** (default off): adds `**/*.meta` to the workspace's `files.exclude`; turning it off removes that entry, unless it was already there before. Hidden files are also left out of VS Code's search and Quick Open.

## Install

```bash
npm install && npx --yes @vscode/vsce package
code --install-extension s3d-asset-helper-*.vsix
```

## Develop

`npm test` runs the tests in a downloaded VS Code, after compiling and linting.
