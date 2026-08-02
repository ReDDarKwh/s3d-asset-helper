import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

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

export function activate(context: vscode.ExtensionContext) {
    loadCache();

    const getAssetIdAtPosition = (document: vscode.TextDocument, position: vscode.Position): string | undefined => {
        const lineText = document.lineAt(position.line).text;
        const patterns = [/ASSET_ID_TAG\((\d+)\)/g, /"id"\s*:\s*"?(\d+)"?/g];

        for (const pattern of patterns) {
            let match: RegExpExecArray | null;
            while ((match = pattern.exec(lineText)) !== null) {
                const matchedId = match[1];
                if (!matchedId) {
                    continue;
                }

                const start = match.index;
                const end = start + match[0].length;
                if (position.character >= start && position.character <= end) {
                    return matchedId;
                }
            }
        }

        return undefined;
    };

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

            const addHintsFromPattern = (pattern: RegExp) => {
                let match: RegExpExecArray | null;
                while ((match = pattern.exec(text)) !== null) {
                    const matchedId = match[1];
                    if (!matchedId) {
                        continue;
                    }

                    const asset = assets.find(a => a.id === matchedId);
                    if (!asset) {
                        continue;
                    }

                    const pos = document.positionAt(rangeOffset + match.index + match[0].length);
                    hints.push(new vscode.InlayHint(pos, ` ➞ ${asset.name}`));
                }
            };

            // Existing game-script style: ASSET_ID_TAG(36)
            addHintsFromPattern(/ASSET_ID_TAG\((\d+)\)/g);

            // JSON style: "id": "36" or "id": 36
            addHintsFromPattern(/"id"\s*:\s*"?(\d+)"?/g);

            return hints;
        }
    });

    // 2. AUTOCOMPLETE
    const completionProvider = vscode.languages.registerCompletionItemProvider({ scheme: 'file' }, {
        provideCompletionItems(document, position) {
            const linePrefix = document.lineAt(position).text.substr(0, position.character);
            if (!linePrefix.endsWith('ASSET_ID_TAG(')) return undefined;
            return assets.map(asset => {
                const item = new vscode.CompletionItem(asset.name, vscode.CompletionItemKind.File);
                item.detail = `ID: ${asset.id}`;
                item.insertText = asset.id;
                return item;
            });
        }
    }, '(');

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
    
}