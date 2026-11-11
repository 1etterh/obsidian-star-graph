import { App, Editor, MarkdownView, moment, TFile } from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task } from '../types';
import { DATE_FORMAT } from './dailyNotes';
import { setTaskStatus } from './parser';

interface LineEdit {
	line: number;
	raw: string;
	next: string;
}

/**
 * Keeps ✅ in step with checkboxes ticked directly in a note: checking a task adds
 * ✅ today, unchecking removes it. Changes made from SyncDev already carry the date,
 * so they need nothing here.
 */
export class DoneStamper {
	constructor(
		private app: App,
		private getSettings: () => SyncDevSettings,
	) {}

	onFileEdited(file: TFile, before: Task[], after: Task[]): void {
		if (!this.getSettings().addDoneDate) return;
		const old = new Map(before.map((t) => [t.line, t]));
		const date = moment().format(DATE_FORMAT);
		const edits: LineEdit[] = [];
		for (const task of after) {
			// Same line and text: only the checkbox changed
			const prev = old.get(task.line);
			if (!prev || prev.text !== task.text || prev.status === task.status) continue;
			const checked = task.status === 'done' && !task.completed;
			const unchecked = task.status === 'todo' && !!task.completed;
			if (!checked && !unchecked) continue;
			const next = setTaskStatus(task.raw, task.status, checked ? date : undefined);
			if (next !== null && next !== task.raw) edits.push({ line: task.line, raw: task.raw, next });
		}
		if (edits.length > 0) void this.apply(file, edits);
	}

	private async apply(file: TFile, edits: LineEdit[]): Promise<void> {
		// An open editor may hold unsaved typing, so write through it when there is one
		const editor = this.editorOf(file);
		if (editor) {
			for (const edit of edits) {
				if (editor.getLine(edit.line) !== edit.raw) continue;
				replaceChanged(editor, edit);
			}
			return;
		}
		await this.app.vault.process(file, (data) => {
			const lines = data.split('\n');
			for (const edit of edits) {
				// Skip lines that changed since they were indexed
				if (lines[edit.line] === edit.raw) lines[edit.line] = edit.next;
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
function replaceChanged(editor: Editor, { line, raw, next }: LineEdit): void {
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
	editor.replaceRange(
		next.slice(start, next.length - end),
		{ line, ch: start },
		{ line, ch: raw.length - end },
	);
}
