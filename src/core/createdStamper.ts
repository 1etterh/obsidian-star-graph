import { App, Editor, MarkdownView, moment, TFile } from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task } from '../types';
import { newBlockId } from './blockId';
import { DATE_FORMAT, dailyDateOf, getDailyNoteConfig } from './dailyNotes';
import { withBlockId, withCreated } from './parser';
import type { TaskIndex } from './taskIndex';
import type { TaskEmbed, TaskWriter } from './taskWriter';

/** How long a cut and its paste may be apart and still count as one move */
const MOVE_WINDOW_MS = 10 * 60 * 1000;

interface LeftDaily {
	daily: string;
	/** Daily note date, used as ➕ when the task had none */
	date: string;
	/** Line the task had in the daily note, where its embed goes back */
	line: number;
	at: number;
}

interface Arrived {
	path: string;
	at: number;
}

interface Ready {
	task: Task;
	move?: LeftDaily;
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
	map.set(key, [...(map.get(key) ?? []), value]);
}

/** Drops entries older than the move window, then returns what is left for `key` */
function fresh<T extends { at: number }>(map: Map<string, T[]>, key: string): T[] {
	const now = Date.now();
	const list = (map.get(key) ?? []).filter((e) => now - e.at < MOVE_WINDOW_MS);
	if (list.length > 0) map.set(key, list);
	else map.delete(key);
	return list;
}

/**
 * Handles tasks newly typed into notes in scope: adds ➕ today and, outside daily notes,
 * embeds the task's block in today's daily note. A task on the line being edited waits
 * until the cursor leaves it (next edit of the note, or switching panes), so nothing
 * lands in the middle of typing. A task with ➕ counts as already handled, unless it was
 * moved out of a daily note: then it is embedded back in that daily note, where it was.
 */
export class CreatedStamper {
	/** Texts of new tasks still waiting, per file */
	private pending = new Map<string, Set<string>>();
	/** Tasks that just left a daily note (cut, to be pasted elsewhere), by text */
	private leftDaily = new Map<string, LeftDaily[]>();
	/** Tasks with ➕ that just appeared outside daily notes (pasted before the cut), by text */
	private arrived = new Map<string, Arrived[]>();

	constructor(
		private app: App,
		private index: TaskIndex,
		private writer: TaskWriter,
		private getSettings: () => SyncDevSettings,
	) {}

	private enabled(): boolean {
		const { addCreatedDate, embedInDaily } = this.getSettings();
		return addCreatedDate || embedInDaily;
	}

	onFileEdited(file: TFile, before: Task[], after: Task[]): void {
		if (!this.enabled()) {
			this.pending.clear();
			return;
		}
		const waiting = this.pending.get(file.path) ?? new Set<string>();

		// Pair tasks by text first; what is left over was added or edited
		const byText = new Map<string, Task[]>();
		for (const t of before) byText.set(t.text, [...(byText.get(t.text) ?? []), t]);
		const unpaired: Task[] = [];
		const candidates: Task[] = [];
		for (const t of after) {
			const same = byText.get(t.text);
			if (same?.length) {
				same.shift();
				if (waiting.has(t.text)) candidates.push(t);
			} else {
				unpaired.push(t);
			}
		}
		// An unpaired task on the line of an unpaired old one is that task edited:
		// new only if the old one was still waiting (e.g. being typed)
		const editedFrom = new Map([...byText.values()].flat().map((t) => [t.line, t]));
		for (const t of unpaired) {
			const old = editedFrom.get(t.line);
			if (!old || waiting.has(old.text)) candidates.push(t);
		}
		// Old tasks neither kept nor edited in place left the note
		const unpairedLines = new Set(unpaired.map((t) => t.line));
		const left = [...byText.values()].flat().filter((t) => !unpairedLines.has(t.line));
		this.trackLeftDaily(file, left);
		void this.handle(file, candidates);
	}

	/**
	 * Remembers tasks that left a daily note, so pasting them into another note embeds
	 * them back there. If the paste came first, the pasted task is handled now.
	 */
	private trackLeftDaily(file: TFile, left: Task[]): void {
		const settings = this.getSettings();
		if (!settings.embedInDaily || left.length === 0) return;
		const date = dailyDateOf(file, getDailyNoteConfig(this.app, settings));
		if (!date) return;
		const pastedFirst = new Map<string, Task[]>();
		for (const task of left) {
			if (task.blockId) continue;
			push(this.leftDaily, task.text, { daily: file.path, date, line: task.line, at: Date.now() });
			const arrived = fresh(this.arrived, task.text).shift();
			if (!arrived) continue;
			const target = this.index
				.tasksOf(arrived.path)
				.find((t) => t.text === task.text && !t.blockId);
			if (target) push(pastedFirst, arrived.path, target);
		}
		for (const [path, tasks] of pastedFirst) {
			const target = this.app.vault.getFileByPath(path);
			if (target) void this.handle(target, tasks);
		}
	}

	/** Retries waiting tasks, e.g. after the cursor may have left them */
	flush(): void {
		if (!this.enabled()) {
			this.pending.clear();
			return;
		}
		for (const [path, texts] of this.pending) {
			const file = this.app.vault.getFileByPath(path);
			if (!file) {
				this.pending.delete(path);
				continue;
			}
			void this.handle(file, this.index.tasksOf(path).filter((t) => texts.has(t.text)));
		}
	}

	private async handle(file: TFile, candidates: Task[]): Promise<void> {
		const settings = this.getSettings();
		const today = moment().format(DATE_FORMAT);
		const isDaily = !!dailyDateOf(file, getDailyNoteConfig(this.app, settings));
		const embed = settings.embedInDaily && !isDaily;
		const editors = this.editorsOf(file);
		const waiting = new Set<string>();
		const ready: Ready[] = [];
		for (const task of candidates) {
			const canMove = embed && !task.blockId;
			const moved = canMove ? fresh(this.leftDaily, task.text).length > 0 : false;
			if (task.created && !moved) {
				if (canMove) push(this.arrived, task.text, { path: file.path, at: Date.now() });
				continue;
			}
			const editing = editors.some((e) => e.hasFocus() && e.getCursor().line === task.line);
			// An empty task is still being written
			if (editing || !task.text) waiting.add(task.text);
			// Taken only now, so a task still being edited keeps its move for the retry
			else ready.push({ task, move: moved ? this.leftDaily.get(task.text)?.shift() : undefined });
		}

		const todayEmbeds: TaskEmbed[] = [];
		const movedEmbeds = new Map<string, TaskEmbed[]>();
		// Block ids by line, with the ones assigned below added
		const tasks = new Map(this.index.tasksOf(file.path).map((t) => [t.line, t]));
		const ids = new Map([...tasks.values()].map((t) => [t.line, t.blockId]));
		const ancestorsOf = (task: Task): string[] => {
			const found: string[] = [];
			let line = task.parentLine;
			while (line !== undefined) {
				const id = ids.get(line);
				if (id) found.push(id);
				line = tasks.get(line)?.parentLine;
			}
			return found;
		};
		const change = ({ task, move }: Ready): string => {
			let next = settings.addCreatedDate ? withCreated(task.raw, move?.date ?? today) : task.raw;
			if (embed) {
				next = withBlockId(next, newBlockId());
				const id = /\^([A-Za-z0-9-]+)\s*$/.exec(next)?.[1];
				if (id) {
					// Top down (see the sort of `ready`), so parents have their id by now
					ids.set(task.line, id);
					const ancestors = ancestorsOf(task);
					if (move) push(movedEmbeds, move.daily, { id, line: move.line, ancestors });
					else todayEmbeds.push({ id, line: task.line, ancestors });
				}
			}
			return next;
		};
		// A move whose line could not be written is kept for a later retry
		const stale = (r: Ready): void => {
			waiting.add(r.task.text);
			if (r.move) push(this.leftDaily, r.task.text, r.move);
		};

		ready.sort((a, b) => a.task.line - b.task.line);
		if (ready.length > 0) {
			// An open editor may hold unsaved typing, so write through it when there is one
			const editor = editors[0];
			if (editor) {
				for (const r of ready) {
					if (editor.getLine(r.task.line) !== r.task.raw) {
						stale(r);
						continue;
					}
					editor.replaceRange(
						change(r),
						{ line: r.task.line, ch: 0 },
						{ line: r.task.line, ch: r.task.raw.length },
					);
				}
			} else {
				const skipped: Ready[] = [];
				await this.app.vault.process(file, (data) => {
					const lines = data.split('\n');
					todayEmbeds.length = 0;
					movedEmbeds.clear();
					skipped.length = 0;
					for (const r of ready) {
						// Skip lines that changed since they were indexed
						if (lines[r.task.line] === r.task.raw) lines[r.task.line] = change(r);
						else skipped.push(r);
					}
					return lines.join('\n');
				});
				skipped.forEach(stale);
			}
		}

		if (waiting.size > 0) this.pending.set(file.path, waiting);
		else this.pending.delete(file.path);
		if (todayEmbeds.length > 0) await this.writer.embedInDaily(file, todayEmbeds);
		for (const [path, embeds] of movedEmbeds) {
			const daily = this.app.vault.getFileByPath(path);
			if (daily) await this.writer.embedAt(file, daily, embeds);
		}
	}

	private editorsOf(file: TFile): Editor[] {
		return this.app.workspace
			.getLeavesOfType('markdown')
			.map((leaf) => leaf.view)
			.filter((view): view is MarkdownView => view instanceof MarkdownView)
			.filter((view) => view.file?.path === file.path)
			.map((view) => view.editor);
	}
}
