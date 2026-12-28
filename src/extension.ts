import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { findIds, metaPathOf, referencePattern, takesAssetId } from './assetIds';

interface Asset {
    id: string;
    name: string;
    fullPath: string;
}
let assets: Asset[] = [];

function loadCache() {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!root) return;

    const cachePath = path.join(root, 'assetInfoCache.json');
    if (fs.existsSync(cachePath)) {
        try {
            const raw = fs.readFileSync(cachePath, 'utf8');
            const data = JSON.parse(raw) as { path: string; id: number }[];
            assets = data.map(item => ({
                id: item.id.toString(),
                name: path.basename(item.path),
                fullPath: item.path
            }));
        } catch (e) {
            console.error("S3D: Cache load failed", e);
        }
    }
}

/** The asset ID from the file's `.meta`; says so when there is none. */
async function idOfFile(file: vscode.Uri): Promise<string | undefined> {
    const meta = file.with({ path: metaPathOf(file.path) });
    try {
        const id: unknown = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(meta))).id;
        if (typeof id === 'number') {
            return String(id);
        }
    } catch {
        // No .meta, or not JSON: the message below.
    }
    vscode.window.showWarningMessage(
        `S3D: ${path.basename(file.fsPath)} has no asset ID (no "id" in ${path.basename(meta.fsPath)}).`);
    return undefined;
}

// The explorer passes the file; from the Command Palette it is the open one.
async function copyId(file = vscode.window.activeTextEditor?.document.uri) {
    const id = file && await idOfFile(file);
    if (id) {
        await vscode.env.clipboard.writeText(id);
        vscode.window.setStatusBarMessage(`S3D: copied asset ID ${id}`, 5000);
    }
}

async function search(id: string | undefined) {
    if (!id) {
        return;
    }
    await vscode.commands.executeCommand('workbench.action.findInFiles', {
        query: referencePattern(id),
        isRegex: true,
        isCaseSensitive: true,
        matchWholeWord: false,
        triggerSearch: true,
        useExcludeSettingsAndIgnoreFiles: true,
        filesToInclude: '',
        // The asset's own .meta and the generated list of all assets are not references.
        filesToExclude: '*.meta, assetInfoCache.json, assetHashCache.json',
    });
}

// The engine's .meta schemas, read from the workspace: `engine/` in a game, the
// root in the engine's own repo. package.json maps the .meta files to them.
const schemaScheme = 's3d-schema';
const schemaChanged = new vscode.EventEmitter<vscode.Uri>();
const schemaProvider: vscode.TextDocumentContentProvider = {
    onDidChange: schemaChanged.event,
    async provideTextDocumentContent(uri) {
        const root = vscode.workspace.workspaceFolders?.[0]?.uri;
        for (const dir of root ? ['engine/schemas/meta', 'schemas/meta'] : []) {
            try {
                const file = vscode.Uri.joinPath(root!, dir, path.posix.basename(uri.path));
                return new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
            } catch {
                // Not there.
            }
        }
        return '{}'; // not an S3D workspace: check nothing
    }
};

// Adds `**/*.meta` to the workspace's files.exclude, or takes that one entry out.
async function applyHideMetaFiles(context: vscode.ExtensionContext, changed: boolean) {
    const hide = vscode.workspace.getConfiguration('s3d').get<boolean>('hideMetaFiles', false);
    // Off and never on here: leave an entry of the user's own alone.
    const added = context.workspaceState.get<boolean>('hidMetaFiles', false);
    if (!vscode.workspace.workspaceFolders || !(hide || changed || added)) {
        return;
    }
    const files = vscode.workspace.getConfiguration('files');
    const exclude = { ...files.inspect<Record<string, boolean>>('exclude')?.workspaceValue };
    if (hide !== (exclude['**/*.meta'] === true)) {
        if (hide) {
            exclude['**/*.meta'] = true;
        } else {
            delete exclude['**/*.meta'];
        }
        await files.update('exclude', Object.keys(exclude).length ? exclude : undefined,
            vscode.ConfigurationTarget.Workspace);
    }
    await context.workspaceState.update('hidMetaFiles', hide);
}

export function activate(context: vscode.ExtensionContext) {
    loadCache();

    const getAssetIdAtPosition = (document: vscode.TextDocument, position: vscode.Position): string | undefined =>
        findIds(document.lineAt(position.line).text)
            .find(found => position.character >= found.start && position.character <= found.end)?.id;

    const watcher = vscode.workspace.createFileSystemWatcher('**/assetInfoCache.json');
    watcher.onDidChange(loadCache);
    watcher.onDidCreate(loadCache);
    context.subscriptions.push(watcher);

    // 1. INLAY HINTS
    const hintProvider = vscode.languages.registerInlayHintsProvider({ scheme: 'file' }, {
        provideInlayHints(document, range) {
            const hints: vscode.InlayHint[] = [];
            const text = document.getText(range);
            const rangeOffset = document.offsetAt(range.start);

            for (const found of findIds(text)) {
                const asset = assets.find(a => a.id === found.id);
                if (asset) {
                    const pos = document.positionAt(rangeOffset + found.end);
                    hints.push(new vscode.InlayHint(pos, ` ➞ ${asset.name}`));
                }
            }

            return hints;
        }
    });

    // 2. AUTOCOMPLETE
    const completionProvider = vscode.languages.registerCompletionItemProvider({ scheme: 'file' }, {
        provideCompletionItems(document, position) {
            const linePrefix = document.lineAt(position).text.substr(0, position.character);
            if (!takesAssetId(linePrefix, document.fileName)) {
                return undefined;
            }
            return assets.map(asset => {
                const item = new vscode.CompletionItem(asset.name, vscode.CompletionItemKind.File);
                item.detail = `ID: ${asset.id}`;
                item.insertText = asset.id;
                return item;
            });
        }
    }, '(', ':', ' ');

    // 3. HOVER
    const hoverProvider = vscode.languages.registerHoverProvider({ scheme: 'file' }, {
        provideHover(document, position) {
            const assetId = getAssetIdAtPosition(document, position);
            if (!assetId) return;

            const asset = assets.find(a => a.id === assetId);

            if (asset) {
                const md = new vscode.MarkdownString();
                md.appendMarkdown(`### S3D Asset Details\n\n`);
                md.appendMarkdown(`**File:** \`${asset.name}\`  \n`);
                md.appendMarkdown(`**ID:** \`${asset.id}\`  \n`);
                md.appendMarkdown(`**Path:** \`${asset.fullPath}\``);
                return new vscode.Hover(md);
            }
        }
    });

		// 4. GO TO DEFINITION (Ctrl+Click)
		const definitionProvider = vscode.languages.registerDefinitionProvider({ scheme: 'file' }, {
				provideDefinition(document, position) {
                        const assetId = getAssetIdAtPosition(document, position);
                        if (!assetId) return;

                        const asset = assets.find(a => a.id === assetId);

						if (asset) {
								const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
								if (!root) return;

								// Resolve the full path relative to the workspace root
								const fullPath = path.isAbsolute(asset.fullPath) 
										? asset.fullPath 
										: path.join(root, asset.fullPath);

								const fileUri = vscode.Uri.file(fullPath);
								// Points to the start of the file (0,0)
								return new vscode.Location(fileUri, new vscode.Position(0, 0));
						}
				}
		});

		context.subscriptions.push(hintProvider, completionProvider, hoverProvider, definitionProvider);

    const schemaWatcher = vscode.workspace.createFileSystemWatcher('**/schemas/meta/*.json');
    const reloadSchema = (file: vscode.Uri) => schemaChanged.fire(
        vscode.Uri.from({ scheme: schemaScheme, path: '/' + path.posix.basename(file.path) }));
    schemaWatcher.onDidChange(reloadSchema);
    schemaWatcher.onDidCreate(reloadSchema);
    schemaWatcher.onDidDelete(reloadSchema);

    context.subscriptions.push(
        schemaWatcher,
        vscode.workspace.registerTextDocumentContentProvider(schemaScheme, schemaProvider),
        vscode.commands.registerCommand('s3d.copyAssetId', copyId),
        // In the explorer: the asset that was clicked.
        vscode.commands.registerCommand('s3d.findReferences',
            async (file: vscode.Uri) => search(await idOfFile(file))),
        // In the editor and the palette: the ID under the cursor, else the open asset.
        vscode.commands.registerCommand('s3d.findReferencesToId', async () => {
            const editor = vscode.window.activeTextEditor;
            if (editor) {
                await search(getAssetIdAtPosition(editor.document, editor.selection.active)
                    ?? await idOfFile(editor.document.uri));
            }
        }),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('s3d.hideMetaFiles')) {
                applyHideMetaFiles(context, true);
            }
        }),
    );
    applyHideMetaFiles(context, false);
}
