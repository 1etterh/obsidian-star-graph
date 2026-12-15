import {
	App,
	CachedMetadata,
	debounce,
	EventRef,
	Events,
	TAbstractFile,
	TFile,
} from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task } from '../types';
import { dailyDateOf, getDailyNoteConfig } from './dailyNotes';
import { parseTaskLine } from './parser';

function inFolder(path: string, folder: string): boolean {
	const f = folder.replace(/\/+$/, '');
	return f === '' || path === f || path.startsWith(`${f}/`);
}

/** Sets `progress` on tasks with subtasks: done / total of the leaf tasks under them */
function addProgress(tasks: Task[]): void {
	const children = childrenByLine(tasks);
	const leaves = (task: Task): Task[] => {
		const kids = children.get(task.line) ?? [];
		return kids.length === 0 ? [task] : kids.flatMap(leaves);
	};
	for (const task of tasks) {
		if (!children.has(task.line)) continue;
		const all = leaves(task);
		task.progress = { done: all.filter((t) => t.status === 'done').length, total: all.length };
	}
}

/** Direct subtasks of each task, keyed by the parent's line */
export function childrenByLine(tasks: Task[]): Map<number, Task[]> {
	const children = new Map<number, Task[]>();
	for (const task of tasks) {
		if (task.parentLine === undefined) continue;
		children.set(task.parentLine, [...(children.get(task.parentLine) ?? []), task]);
	}
	return children;
}

/** The outermost task above this one, or the task itself; `tasks` are those of its file */
function rootOf(task: Task, tasks: Task[]): Task {
	let root = task;
	while (root.parentLine !== undefined) {
		const line = root.parentLine;
		const parent = tasks.find((t) => t.line === line);
		if (!parent) break;
		root = parent;
	}
	return root;
}

/**
 * Keeps an in-memory list of tasks per file.
 * Emits 'updated' (debounced) whenever the set of tasks changes.
 */
export class TaskIndex extends Events {
	private tasks = new Map<string, Task[]>();
	private notify = debounce(() => this.trigger('updated'), 150, true);

	constructor(
		private app: App,
		private getSettings: () => SyncDevSettings,
	) {
		super();
	}

	/** Typed subscription to 'file-edited': a note's tasks before and after an edit */
	onFileEdited(callback: (file: TFile, before: Task[], after: Task[]) => void): EventRef {
		return this.on('file-edited', (file, before, after) => {
			if (file instanceof TFile) callback(file, before as Task[], after as Task[]);
		});
	}

	/** Current tasks of one file */
	tasksOf(path: string): Task[] {
		return this.tasks.get(path) ?? [];
	}

	/** Direct subtasks of a task, in note order */
	subtasksOf(task: Task): Task[] {
		return this.tasksOf(task.path).filter((t) => t.parentLine === task.line);
	}

	/** Replaces subtasks with the top-level task they belong to, each listed once */
	rootsOf(tasks: Task[]): Task[] {
		return [...new Set(tasks.map((t) => rootOf(t, this.tasksOf(t.path))))];
	}

	all(): Task[] {
		return [...this.tasks.values()].flat();
	}

	async rebuild(): Promise<void> {
		// Built aside and swapped in, so edits during the rebuild still see the old tasks
		const next = new Map<string, Task[]>();
		const files = this.app.vault
			.getMarkdownFiles()
			.filter((f) => this.inScope(f.path));
		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (!cache?.listItems?.some((i) => i.task !== undefined)) continue;
			const tasks = this.parseFile(file, await this.app.vault.cachedRead(file), cache);
			if (tasks.length > 0) next.set(file.path, tasks);
		}
		this.tasks = next;
		this.notify();
	}

	onChanged(file: TFile, data: string, cache: CachedMetadata): void {
		if (!this.inScope(file.path)) {
			if (this.tasks.delete(file.path)) this.notify();
			return;
		}
		const before = this.tasksOf(file.path);
		const after = this.indexFile(file, data, cache);
		this.trigger('file-edited', file, before, after);
		this.notify();
	}

	onDeleted(file: TAbstractFile): void {
		if (this.tasks.delete(file.path)) this.notify();
	}

	async onRenamed(file: TAbstractFile, oldPath: string): Promise<void> {
		this.tasks.delete(oldPath);
		if (file instanceof TFile && file.extension === 'md' && this.inScope(file.path)) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (cache) this.indexFile(file, await this.app.vault.cachedRead(file), cache);
		}
		this.notify();
	}

	/** Include folders (empty means the whole vault) plus daily notes */
	inScope(path: string): boolean {
		const settings = this.getSettings();
		const include = settings.includeFolders.filter(Boolean);
		if (include.length === 0 || include.some((f) => inFolder(path, f))) return true;
		const file = this.app.vault.getFileByPath(path);
		return !!file && !!dailyDateOf(file, getDailyNoteConfig(this.app, settings));
	}

	private indexFile(file: TFile, data: string, cache: CachedMetadata): Task[] {
		const tasks = this.parseFile(file, data, cache);
		if (tasks.length > 0) this.tasks.set(file.path, tasks);
		else this.tasks.delete(file.path);
		return tasks;
	}

	private parseFile(file: TFile, data: string, cache: CachedMetadata): Task[] {
		const lines = data.split('\n');
		const dailyDate = dailyDateOf(
			file,
			getDailyNoteConfig(this.app, this.getSettings()),
		);
		const tasks: Task[] = [];
		// Tags as Obsidian parsed them, so ones in code spans don't count
		const tagsByLine = new Map<number, string[]>();
		for (const t of cache.tags ?? []) {
			const at = t.position.start.line;
			tagsByLine.set(at, [...(tagsByLine.get(at) ?? []), t.tag.slice(1).toLowerCase()]);
		}

		const items = new Map((cache.listItems ?? []).map((i) => [i.position.start.line, i]));
		/** Nearest ancestor list item that is a task; plain bullets in between are skipped */
		const parentTask = (line: number): number | undefined => {
			let at = items.get(line)?.parent ?? -1;
			while (at >= 0) {
				const item = items.get(at);
				if (!item) return undefined;
				if (item.task !== undefined) return at;
				at = item.parent;
			}
			return undefined;
		};

		for (const item of cache.listItems ?? []) {
			if (item.task === undefined) continue;
			const line = item.position.start.line;
			const raw = lines[line];
			if (raw === undefined) continue;
			const parsed = parseTaskLine(raw);
			if (!parsed) continue;
			tasks.push({
				...parsed,
				path: file.path,
				line,
				raw,
				tags: tagsByLine.get(line) ?? [],
				dailyDate,
				parentLine: parentTask(line),
				fileCtime: file.stat.ctime,
			});
		}

		addProgress(tasks);
		return tasks;
	}
}
