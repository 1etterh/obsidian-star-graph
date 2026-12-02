import { App, CachedMetadata, parseLinktext, TFile } from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task } from '../types';
import { BLOCK_PREFIX } from './blockId';
import { dailyDateOf, getDailyNoteConfig } from './dailyNotes';

const EMBED_ID_RE = new RegExp(`#\\^(${BLOCK_PREFIX}[A-Za-z0-9]+)$`);

interface LineFix {
	id: string;
	line: number;
	/** Embed as written in the note, used to detect stale writes */
	original: string;
	/** Embed pointing at the note the task moved to; null removes the line */
	next: string | null;
}

interface RemovedEmbed {
	path: string;
	line: number;
}

export interface EmbedFixResult {
	removed: number;
	repointed: number;
}

function sdIds(tasks: Task[]): Set<string> {
	const ids = new Set<string>();
	for (const t of tasks) if (t.blockId?.startsWith(BLOCK_PREFIX)) ids.add(t.blockId);
	return ids;
}

function hasBlock(cache: CachedMetadata, id: string): boolean {
	return (
		cache.blocks?.[id.toLowerCase()] !== undefined ||
		!!cache.listItems?.some((item) => item.id === id)
	);
}

/**
 * Keeps the task embeds SyncDev wrote in daily notes from breaking ("Unable to find …").
 * When an embedded task is deleted its embed line is removed; when the task was moved to
 * another note the embed is pointed there. Removed embeds are remembered for the session,
 * so undoing the delete, or pasting the task elsewhere, puts them back.
 */
export class EmbedCleaner {
	private removed = new Map<string, RemovedEmbed[]>();
	/** Runs one at a time, so two edits never rewrite a daily note from the same stale cache */
	private queue: Promise<unknown> = Promise.resolve();

	constructor(
		private app: App,
		private getSettings: () => SyncDevSettings,
	) {}

	onFileEdited(file: TFile, before: Task[], after: Task[]): void {
		if (!this.getSettings().embedInDaily) return;
		const had = sdIds(before);
		const has = sdIds(after);
		const back = [...has].filter((id) => !had.has(id) && this.removed.has(id));
		const gone = new Set([...had].filter((id) => !has.has(id)));
		if (back.length === 0 && gone.size === 0) return;
		void this.enqueue(async () => {
			await this.restore(file, back);
			if (gone.size > 0) await this.fix(gone);
		});
	}

	/** `tasks` are the ones the deleted note held */
	onFileDeleted(path: string, tasks: Task[]): void {
		if (!this.getSettings().embedInDaily) return;
		const gone = sdIds(tasks);
		if (gone.size > 0) void this.enqueue(() => this.fix(gone, path));
	}

	/** Fixes every broken SyncDev embed in the daily notes */
	fixAll(): Promise<EmbedFixResult> {
		return this.enqueue(() => this.fix());
	}

	/**
	 * Same, when enabled: catches what the edit events miss, such as notes moved or
	 * deleted outside Obsidian or while the plugin was not running
	 */
	sweep(): void {
		if (this.getSettings().embedInDaily) void this.fixAll();
	}

	private enqueue<T>(job: () => Promise<T>): Promise<T> {
		const run = this.queue.then(job);
		this.queue = run.catch((e) => console.error('SyncDev: fixing embeds failed', e));
		return run;
	}

	/**
	 * Repoints or removes embeds whose block no longer exists where they point.
	 * `only` limits the check to those block ids; `gonePath` is a note being deleted.
	 */
	private async fix(only?: Set<string>, gonePath?: string): Promise<EmbedFixResult> {
		const { vault, metadataCache, fileManager } = this.app;
		const config = getDailyNoteConfig(this.app, this.getSettings());
		const result: EmbedFixResult = { removed: 0, repointed: 0 };

		for (const daily of vault.getMarkdownFiles()) {
			if (!dailyDateOf(daily, config)) continue;
			const fixes: LineFix[] = [];
			for (const embed of metadataCache.getFileCache(daily)?.embeds ?? []) {
				const id = EMBED_ID_RE.exec(embed.link)?.[1];
				if (!id || (only && !only.has(id))) continue;
				const linkpath = parseLinktext(embed.link).path;
				if (!linkpath) continue;
				const dest = metadataCache.getFirstLinkpathDest(linkpath, daily.path);
				if (dest && dest.path !== gonePath) {
					// A note not indexed yet cannot be judged, so leave its embeds alone
					const cache = metadataCache.getFileCache(dest);
					if (!cache || hasBlock(cache, id)) continue;
				}
				const owner = this.ownerOf(id, gonePath);
				// The task may sit in a note not indexed yet; a later run settles it
				if (!owner && !this.allIndexed()) continue;
				const next = owner
					? `!${fileManager.generateMarkdownLink(owner, daily.path, `#^${id}`)}`
					: null;
				if (next === embed.original) continue;
				fixes.push({ id, line: embed.position.start.line, original: embed.original, next });
			}
			if (fixes.length === 0) continue;

			const applied: LineFix[] = [];
			await vault.process(daily, (data) => {
				applied.length = 0;
				const lines = data.split('\n');
				// Bottom up, so removing a line does not shift the ones still to fix
				for (const fix of [...fixes].sort((a, b) => b.line - a.line)) {
					// Only whole lines SyncDev wrote; skip ones that changed since they were cached
					if (lines[fix.line]?.trim() !== fix.original) continue;
					if (fix.next === null) lines.splice(fix.line, 1);
					else lines[fix.line] = fix.next;
					applied.push(fix);
				}
				return lines.join('\n');
			});
			for (const fix of applied) {
				if (fix.next !== null) {
					result.repointed++;
					continue;
				}
				result.removed++;
				const at = { path: daily.path, line: fix.line };
				this.removed.set(fix.id, [...(this.removed.get(fix.id) ?? []), at]);
			}
		}
		return result;
	}

	/** Puts back embeds removed earlier, now pointing at `file` where their tasks reappeared */
	private async restore(file: TFile, ids: string[]): Promise<void> {
		const byDaily = new Map<string, { id: string; line: number }[]>();
		for (const id of ids) {
			for (const { path, line } of this.removed.get(id) ?? []) {
				byDaily.set(path, [...(byDaily.get(path) ?? []), { id, line }]);
			}
			this.removed.delete(id);
		}
		for (const [path, embeds] of byDaily) {
			const daily = this.app.vault.getFileByPath(path);
			if (!daily) continue;
			await this.app.vault.process(daily, (data) => {
				const lines = data === '' ? [] : data.split('\n');
				// Top down, so each embed returns to the line it was removed from
				for (const { id, line } of [...embeds].sort((a, b) => a.line - b.line)) {
					const link = `!${this.app.fileManager.generateMarkdownLink(file, path, `#^${id}`)}`;
					const end = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
					lines.splice(Math.min(line, end), 0, link);
				}
				return lines.join('\n');
			});
		}
	}

	private allIndexed(): boolean {
		return this.app.vault
			.getMarkdownFiles()
			.every((file) => this.app.metadataCache.getFileCache(file) !== null);
	}

	/** The note that holds the block now, if the task was moved rather than deleted */
	private ownerOf(id: string, gonePath?: string): TFile | undefined {
		return this.app.vault.getMarkdownFiles().find((file) => {
			if (file.path === gonePath) return false;
			const cache = this.app.metadataCache.getFileCache(file);
			return !!cache && hasBlock(cache, id);
		});
	}
}
