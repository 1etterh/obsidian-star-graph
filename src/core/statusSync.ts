import { App, Editor, EditorChange, MarkdownView, moment, TFile } from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task, TaskStatus } from '../types';
import { DATE_FORMAT } from './dailyNotes';
import { setTaskStatus } from './parser';
import { childrenByLine } from './taskIndex';

interface LineEdit {
	line: number;
	raw: string;
	next: string;
}

/**
 * Reacts to checkboxes changed by the user, in a note or from SyncDev:
 * - a task's subtasks follow it (check a parent → all its subtasks are checked, and back)
 * - a parent follows its subtasks (all checked → checked, one unchecked → unchecked),
 *   including subtasks newly added under it (a new open subtask reopens a done parent)
 * - ✅ today is added on check and removed on uncheck, when enabled
 * Lines this class wrote itself are remembered, so the follow-up edit does not cascade again.
 */
export class StatusSync {
	/** Lines written by this class and not yet seen back, per file ("line\nraw") */
	private ownWrites = new Map<string, Set<string>>();

	constructor(
		private app: App,
		private getSettings: () => SyncDevSettings,
	) {}

	onFileEdited(file: TFile, before: Task[], after: Task[]): void {
		const own = this.ownWrites.get(file.path);
		const old = new Map(before.map((t) => [t.line, t]));
		const changed: Task[] = [];
		for (const task of after) {
			// Same line and text: only the checkbox changed
			const prev = old.get(task.line);
			if (!prev || prev.text !== task.text || prev.status === task.status) continue;
			if (own?.delete(`${task.line}\n${task.raw}`)) continue;
			changed.push(task);
		}
		if (own?.size === 0) this.ownWrites.delete(file.path);
		const added = addedSubtasks(before, after);
		if (changed.length === 0 && added.length === 0) return;

		const edits = this.plan(after, changed, added);
		if (edits.length > 0) void this.apply(file, edits);
	}

	/**
	 * Works out the lines to rewrite after the user changed `changed`.
	 * `added` subtasks only update their parents; nothing is pushed down from them.
	 */
	private plan(tasks: Task[], changed: Task[], added: Task[]): LineEdit[] {
		const byLine = new Map(tasks.map((t) => [t.line, t]));
		const children = childrenByLine(tasks);
		const target = new Map(tasks.map((t) => [t.line, t.status]));
		const userSet = new Set(changed.map((t) => t.line));

		// Down: subtasks take the status of a changed task (inner ones first, so outer ones win)
		const setDown = (line: number, status: TaskStatus): void => {
			for (const child of children.get(line) ?? []) {
				target.set(child.line, status);
				setDown(child.line, status);
			}
		};
		for (const task of [...changed].sort((a, b) => b.line - a.line)) {
			setDown(task.line, task.status);
		}

		// Up: each ancestor of a changed or added task is done exactly when all its subtasks are
		const ancestors = new Set<number>();
		for (const task of [...changed, ...added]) {
			for (let at = task.parentLine; at !== undefined; at = byLine.get(at)?.parentLine) {
				if (!userSet.has(at)) ancestors.add(at);
			}
		}
		// Deepest first, so a parent sees its subtasks' new status (children sit below parents)
		for (const line of [...ancestors].sort((a, b) => b - a)) {
			const kids = children.get(line) ?? [];
			target.set(line, kids.every((k) => target.get(k.line) === 'done') ? 'done' : 'todo');
		}

		const { addDoneDate } = this.getSettings();
		const today = moment().format(DATE_FORMAT);
		const edits: LineEdit[] = [];
		for (const task of tasks) {
			const status = target.get(task.line) ?? task.status;
			// Keep an existing ✅; add today's only when enabled
			const doneDate = task.completed ?? (addDoneDate ? today : undefined);
			const dateWrong =
				userSet.has(task.line) &&
				addDoneDate &&
				(status === 'done') !== (task.completed !== undefined);
			if (status === task.status && !dateWrong) continue;
			const next = setTaskStatus(task.raw, status, status === 'done' ? doneDate : undefined);
			if (next !== null && next !== task.raw) edits.push({ line: task.line, raw: task.raw, next });
		}
		return edits;
	}

	private async apply(file: TFile, edits: LineEdit[]): Promise<void> {
		const own = this.ownWrites.get(file.path) ?? new Set<string>();
		this.ownWrites.set(file.path, own);
		const remember = (edit: LineEdit) => own.add(`${edit.line}\n${edit.next}`);

		// An open editor may hold unsaved typing, so write through it when there is one
		const editor = this.editorOf(file);
		if (editor) {
			const fresh = edits.filter((e) => editor.getLine(e.line) === e.raw);
			fresh.forEach(remember);
			// One transaction, so a single undo reverts the whole cascade
			if (fresh.length > 0) editor.transaction({ changes: fresh.map(changeOf) });
			return;
		}
		await this.app.vault.process(file, (data) => {
			const lines = data.split('\n');
			for (const edit of edits) {
				// Skip lines that changed since they were indexed
				if (lines[edit.line] !== edit.raw) continue;
				lines[edit.line] = edit.next;
				remember(edit);
			}
			return lines.join('\n');
		});
	}

	private editorOf(file: TFile): Editor | undefined {
		return this.app.workspace
			.getLeavesOfType('markdown')
			.map((leaf) => leaf.view)
			.find((view): view is MarkdownView => view instanceof MarkdownView && view.file?.path === file.path)
			?.editor;
	}
}

/** Replaces only the differing middle of the line, so a cursor elsewhere on it stays put */
function changeOf({ line, raw, next }: LineEdit): EditorChange {
	let start = 0;
	while (start < raw.length && start < next.length && raw[start] === next[start]) start++;
	let end = 0;
	while (
		end < raw.length - start &&
		end < next.length - start &&
		raw[raw.length - 1 - end] === next[next.length - 1 - end]
	) {
		end++;
	}
	return {
		text: next.slice(start, next.length - end),
		from: { line, ch: start },
		to: { line, ch: raw.length - end },
	};
}

/**
 * Subtasks in `after` with no counterpart in `before`, paired by text so lines shifting
 * after an insert above do not look new. A task whose text was edited counts as added.
 */
function addedSubtasks(before: Task[], after: Task[]): Task[] {
	const left = new Map<string, number>();
	for (const t of before) left.set(t.text, (left.get(t.text) ?? 0) + 1);
	const added: Task[] = [];
	for (const t of after) {
		const n = left.get(t.text) ?? 0;
		if (n > 0) left.set(t.text, n - 1);
		else if (t.parentLine !== undefined) added.push(t);
	}
	return added;
}
