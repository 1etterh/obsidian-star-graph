import { App, Component, MarkdownRenderer, MarkdownView, Menu, moment, setIcon, TFile } from 'obsidian';
import { DATE_FORMAT } from '../core/dailyNotes';
import { BoardColumn, columnOf, COLUMN_LABELS } from '../core/board';
import type SyncDevPlugin from '../main';
import type { Task } from '../types';

export interface TaskRowHandlers {
	toggle(task: Task): void;
	move(task: Task, column: BoardColumn): void;
	open(task: Task): void;
	/** Rows are draggable only when these are given */
	dragStart?(task: Task): void;
	dragEnd?(): void;
}

/**
 * Opens a note in the tab that already shows it if there is one, otherwise in a new tab
 * so the SyncDev view stays open
 */
export async function openInExistingTab(
	app: App,
	file: TFile,
	eState?: Record<string, unknown>,
): Promise<void> {
	const { workspace } = app;
	// The view state is checked too: a tab not shown since startup has no loaded view yet
	const open = workspace.getLeavesOfType('markdown').find((leaf) => {
		const path = leaf.view instanceof MarkdownView ? leaf.view.file?.path : leaf.getViewState().state?.file;
		return path === file.path;
	});
	const leaf = open ?? workspace.getLeaf('tab');
	if (!open || eState) await leaf.openFile(file, eState ? { eState } : undefined);
	if (open) await workspace.revealLeaf(leaf);
}

/** Opens the note containing the task, scrolled to its line */
export async function openTask(app: App, task: Task): Promise<void> {
	const file = app.vault.getFileByPath(task.path);
	if (file) await openInExistingTab(app, file, { line: task.line });
}

/** Survives line shifts and re-renders, unlike the line number or the task object */
function expandKey(task: Task): string {
	return `${task.path}\n${task.blockId ?? task.text}`;
}

/** Tasks whose subtasks are unfolded; shared by all panels and kept until Obsidian restarts */
const expanded = new Set<string>();

/** Renders a task row and returns it; `component` owns the rendered markdown */
async function renderTaskRow(
	app: App,
	parent: HTMLElement,
	task: Task,
	component: Component,
	handlers: TaskRowHandlers,
): Promise<HTMLElement> {
	const row = parent.createDiv({ cls: 'syncdev-task' });
	row.toggleClass('is-done', task.status === 'done');
	if (handlers.dragStart) {
		row.draggable = true;
		row.addEventListener('dragstart', (evt) => {
			evt.dataTransfer?.setData('text/plain', task.text);
			if (evt.dataTransfer) evt.dataTransfer.effectAllowed = 'move';
			row.addClass('is-dragging');
			handlers.dragStart?.(task);
		});
		row.addEventListener('dragend', () => {
			row.removeClass('is-dragging');
			handlers.dragEnd?.();
		});
	}
	// Touch devices have no HTML drag and drop, so offer the same moves here
	row.addEventListener('contextmenu', (evt) => {
		evt.preventDefault();
		const menu = new Menu();
		const current = columnOf(task);
		for (const column of Object.keys(COLUMN_LABELS) as BoardColumn[]) {
			if (column === current) continue;
			menu.addItem((item) =>
				item
					.setTitle(`Move to ${COLUMN_LABELS[column].toLowerCase()}`)
					.onClick(() => handlers.move(task, column)),
			);
		}
		menu.showAtMouseEvent(evt);
	});

	const checkbox = row.createEl('input', {
		type: 'checkbox',
		cls: 'task-list-item-checkbox',
	});
	checkbox.checked = task.status === 'done';
	checkbox.addEventListener('click', (evt) => {
		evt.preventDefault();
		handlers.toggle(task);
	});

	const body = row.createDiv({ cls: 'syncdev-task-body' });
	const textEl = body.createDiv({ cls: 'syncdev-task-text' });
	await MarkdownRenderer.render(app, task.text, textEl, task.path, component);
	// Rendered internal links are not wired up outside the editor; open them in a new tab
	textEl.addEventListener('click', (evt) => {
		const link = (evt.target as HTMLElement).closest('a.internal-link');
		const href = link?.getAttribute('data-href') ?? link?.getAttribute('href');
		if (!href) return;
		evt.preventDefault();
		void app.workspace.openLinkText(href, task.path, 'tab');
	});

	const meta = body.createDiv({ cls: 'syncdev-task-meta' });
	const source = meta.createEl('a', {
		cls: 'syncdev-source',
		text: task.dailyDate ?? task.path.replace(/\.md$/, ''),
	});
	source.addEventListener('click', () => handlers.open(task));
	if (task.progress) renderProgress(meta, task.progress);
	if (task.scheduled) meta.createSpan({ text: `⏳ ${task.scheduled}` });
	if (task.due) {
		const overdue =
			task.status !== 'done' && task.due < moment().format(DATE_FORMAT);
		meta.createSpan({
			cls: overdue ? 'syncdev-overdue' : '',
			text: `📅 ${task.due}`,
		});
	}
	if (task.completed) meta.createSpan({ text: `✅ ${task.completed}` });
	return row;
}

/**
 * A task row; with subtasks it gets a fold button and, once unfolded, their rows below.
 * Subtasks stay under their parent whatever their status, so only the top row is draggable.
 */
export async function renderTaskTree(
	plugin: SyncDevPlugin,
	parent: HTMLElement,
	task: Task,
	component: Component,
	handlers: TaskRowHandlers,
): Promise<void> {
	const row = await renderTaskRow(plugin.app, parent, task, component, handlers);
	const subtasks = plugin.index.subtasksOf(task);
	if (subtasks.length === 0) return;

	const subtaskHandlers = { ...handlers, dragStart: undefined, dragEnd: undefined };
	const key = expandKey(task);
	const button = row.createEl('button', { cls: 'clickable-icon syncdev-subtasks-toggle' });
	setIcon(button, 'chevron-down');
	const list = parent.createDiv({ cls: 'syncdev-subtasks' });
	let rendered = false;
	const apply = async () => {
		const open = expanded.has(key);
		list.toggle(open);
		button.toggleClass('is-collapsed', !open);
		button.setAttr('aria-expanded', String(open));
		button.setAttr('aria-label', open ? 'Hide subtasks' : 'Show subtasks');
		// Folded subtasks are not rendered until they are first shown
		if (!open || rendered) return;
		rendered = true;
		for (const subtask of subtasks) {
			await renderTaskTree(plugin, list, subtask, component, subtaskHandlers);
		}
	};
	button.addEventListener('click', () => {
		if (!expanded.delete(key)) expanded.add(key);
		void apply();
	});
	await apply();
}

/** Small bar plus "done/total" for a task with subtasks */
function renderProgress(parent: HTMLElement, { done, total }: { done: number; total: number }): void {
	const el = parent.createSpan({ cls: 'syncdev-progress' });
	el.setAttr('aria-label', `${done} of ${total} subtasks done`);
	const bar = el.createSpan({ cls: 'syncdev-progress-bar' });
	bar.createSpan({ cls: 'syncdev-progress-fill' }).style.width = `${(done / total) * 100}%`;
	el.createSpan({ text: `${done}/${total}` });
}
