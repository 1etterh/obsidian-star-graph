import { Component, Keymap, moment, PaneType, setIcon } from 'obsidian';
import { DATE_FORMAT, getDailyNoteConfig, getOrCreateDailyNote } from '../core/dailyNotes';
import { filterTasks } from '../core/scope';
import { sortTasks } from '../core/sort';
import type SyncDevPlugin from '../main';
import type { Task } from '../types';
import { createTaskComposer } from './taskComposer';
import { openInExistingTab, openTask, renderTaskRow, TaskRowHandlers } from './taskRow';

// Six weeks always fit any month and keep the grid height stable
const GRID_DAYS = 42;

/**
 * The day a task shows up on: done tasks on their completion date,
 * open ones on scheduled, then due, then their daily note date, then created.
 */
function calendarDate(task: Task): string | undefined {
	if (task.status === 'done' && task.completed) return task.completed;
	// ➕ last: tasks outside daily notes often have no other date
	return task.scheduled ?? task.due ?? task.dailyDate ?? task.created;
}

/** Survives line shifts and re-renders, unlike the line number or the task object */
function expandKey(task: Task): string {
	return `${task.path}\n${task.blockId ?? task.text}`;
}

/** Tasks whose subtasks are unfolded; shared by all panels and kept until Obsidian restarts */
const expanded = new Set<string>();

/** Month grid with the selected day's tasks, shown in the Calendar tab */
export class CalendarPanel extends Component {
	private month = moment().startOf('month');
	private selected = moment().format(DATE_FORMAT);
	private titleEl!: HTMLElement;
	private gridEl!: HTMLElement;
	private dayTitleEl!: HTMLElement;
	private addInput!: HTMLInputElement;
	private dayListEl!: HTMLElement;
	/** Unfinished tasks under the day list; only with showOpen */
	private openCountEl: HTMLElement | null = null;
	private openListEl: HTMLElement | null = null;
	private renderToken = 0;
	/** Owns the markdown children of the current lists, replaced on each render */
	private dayComponent: Component | null = null;

	constructor(
		private plugin: SyncDevPlugin,
		private containerEl: HTMLElement,
		/** Also list every unfinished task below the selected day (sidebar) */
		private showOpen = false,
	) {
		super();
	}

	onload(): void {
		const root = this.containerEl.createDiv({ cls: 'syncdev-calendar' });

		this.renderHeader(root);
		this.gridEl = root.createDiv({ cls: 'syncdev-calendar-grid' });
		this.renderDayPanel(root.createDiv({ cls: 'syncdev-day' }));
		if (this.showOpen) this.renderOpenPanel(root.createDiv({ cls: 'syncdev-day' }));

		this.registerEvent(
			this.plugin.index.on('updated', () => void this.render()),
		);
		void this.render();
	}

	private renderHeader(root: HTMLElement): void {
		const header = root.createDiv({ cls: 'syncdev-calendar-header' });
		this.titleEl = header.createEl('h2', { cls: 'syncdev-title' });

		const nav = header.createDiv({ cls: 'syncdev-calendar-nav' });
		const button = (icon: string, label: string, onClick: () => void) => {
			const el = nav.createEl('button', {
				cls: 'clickable-icon',
				attr: { 'aria-label': label },
			});
			setIcon(el, icon);
			el.addEventListener('click', onClick);
		};
		button('chevron-left', 'Previous month', () => this.shiftMonth(-1));
		nav.createEl('button', { text: 'Today' }).addEventListener('click', () => {
			this.month = moment().startOf('month');
			this.selected = moment().format(DATE_FORMAT);
			void this.render();
		});
		button('chevron-right', 'Next month', () => this.shiftMonth(1));
	}

	private shiftMonth(delta: number): void {
		this.month = this.month.clone().add(delta, 'month');
		void this.render();
	}

	private groupByDate(): Map<string, Task[]> {
		const groups = new Map<string, Task[]>();
		const { settings } = this.plugin;
		for (const task of filterTasks(this.plugin.index.all(), settings.folderFilter)) {
			if (!settings.showDone && task.status === 'done') continue;
			const date = calendarDate(task);
			if (!date) continue;
			const list = groups.get(date) ?? [];
			list.push(task);
			groups.set(date, list);
		}
		return groups;
	}

	/** Called by the view when the shared filter changes */
	refresh(): void {
		void this.render();
	}

	private async render(): Promise<void> {
		const groups = this.groupByDate();
		this.titleEl.setText(this.month.format('MMMM YYYY'));
		this.renderGrid(groups);
		await this.renderDay(groups);
	}

	private async renderDay(groups: Map<string, Task[]>): Promise<void> {
		const date = moment(this.selected, DATE_FORMAT);
		this.dayTitleEl.setText(date.format('dddd, MMMM D'));
		this.addInput.placeholder = `Add a task to ${this.selected}…`;
		await this.renderLists(groups.get(this.selected) ?? []);
	}

	/**
	 * Top-level tasks that are unfinished (or hold an unfinished subtask) in the current
	 * filter, minus the ones the day list already shows
	 */
	private openTasks(shown: Task[]): Task[] {
		const skip = new Set(shown);
		const { settings } = this.plugin;
		const open = filterTasks(this.plugin.index.all(), settings.folderFilter).filter(
			(task) => task.status !== 'done',
		);
		const roots = this.plugin.index.rootsOf(open).filter((task) => !skip.has(task));
		return sortTasks(roots, settings.defaultSort);
	}

	private renderGrid(groups: Map<string, Task[]>): void {
		const grid = this.gridEl;
		grid.empty();

		// weekdaysMin(true) follows the locale's first day of the week, as does startOf('week')
		for (const name of moment.weekdaysMin(true)) {
			grid.createDiv({ cls: 'syncdev-weekday', text: name });
		}

		const today = moment().format(DATE_FORMAT);
		const day = this.month.clone().startOf('week');
		for (let i = 0; i < GRID_DAYS; i++, day.add(1, 'day')) {
			const date = day.format(DATE_FORMAT);
			const tasks = groups.get(date) ?? [];
			const open = tasks.filter((t) => t.status !== 'done').length;
			const done = tasks.length - open;

			const cell = grid.createDiv({ cls: 'syncdev-cell' });
			cell.toggleClass('is-outside', !day.isSame(this.month, 'month'));
			cell.toggleClass('is-today', date === today);
			cell.toggleClass('is-selected', date === this.selected);
			cell.createDiv({ cls: 'syncdev-cell-day', text: day.format('D') });

			const counts = cell.createDiv({ cls: 'syncdev-cell-counts' });
			if (open > 0) {
				counts.createSpan({ cls: 'syncdev-badge', text: String(open) });
			}
			if (done > 0) {
				counts.createSpan({ cls: 'syncdev-badge is-done', text: `✓${done}` });
			}
			// Narrow layouts shrink badges to dots, so keep the numbers in the tooltip
			if (tasks.length > 0) {
				const parts = [open > 0 ? `${open} open` : '', done > 0 ? `${done} done` : ''];
				cell.setAttr('aria-label', parts.filter(Boolean).join(', '));
			}

			cell.dataset.date = date;
			cell.addEventListener('click', (evt) => this.onCellClick(evt, date));
			// Second click of a double click lands on the same cell (selection keeps the grid)
			cell.addEventListener('dblclick', () => void this.openDailyNote(date, 'tab'));
		}
	}

	/** Click selects the day, Cmd/Ctrl+click opens its daily note */
	private onCellClick(evt: MouseEvent, date: string): void {
		const mod = Keymap.isModEvent(evt);
		if (mod) {
			void this.openDailyNote(date, mod);
		}
		this.select(date);
	}

	private select(date: string): void {
		if (date === this.selected) return;
		this.selected = date;
		const picked = moment(date, DATE_FORMAT);
		if (!picked.isSame(this.month, 'month')) {
			// Picking a day from a neighbouring month moves the calendar there
			this.month = picked.startOf('month');
			void this.render();
			return;
		}
		// Same month: keep the grid so a following click can become a double click
		this.gridEl.querySelectorAll<HTMLElement>('.syncdev-cell').forEach((cell) => {
			cell.toggleClass('is-selected', cell.dataset.date === date);
		});
		void this.renderDay(this.groupByDate());
	}

	private renderDayPanel(panel: HTMLElement): void {
		const header = panel.createDiv({ cls: 'syncdev-day-header' });
		this.dayTitleEl = header.createEl('h3');
		const openNote = header.createEl('a', {
			cls: 'syncdev-source',
			text: 'Open daily note',
		});
		openNote.addEventListener(
			'click',
			(evt) => void this.openDailyNote(this.selected, Keymap.isModEvent(evt) || 'tab'),
		);

		// Outside the re-rendered list, so focus survives the render after adding
		this.addInput = createTaskComposer(header, panel, 'Add a task', (text) => {
			void this.plugin.writer.addToDaily(text, moment(this.selected, DATE_FORMAT));
		});

		this.dayListEl = panel.createDiv({ cls: 'syncdev-list' });
	}

	private renderOpenPanel(panel: HTMLElement): void {
		const { settings } = this.plugin;
		const header = panel.createDiv({
			cls: 'syncdev-day-header syncdev-fold',
			attr: { role: 'button', tabindex: '0' },
		});
		setIcon(header.createSpan({ cls: 'syncdev-fold-icon' }), 'chevron-down');
		header.createEl('h3', { text: 'Unfinished' });
		this.openCountEl = header.createSpan({ cls: 'syncdev-count' });
		this.openListEl = panel.createDiv({ cls: 'syncdev-list' });

		const apply = () => {
			panel.toggleClass('is-collapsed', settings.openCollapsed);
			header.setAttr('aria-expanded', String(!settings.openCollapsed));
		};
		const toggle = () => {
			settings.openCollapsed = !settings.openCollapsed;
			apply();
			// saveData, not saveSettings: no index rebuild for a folded list
			void this.plugin.saveData(settings);
			// The folded list is not rendered, so fill it when it opens
			if (!settings.openCollapsed) void this.render();
		};
		header.addEventListener('click', toggle);
		header.addEventListener('keydown', (evt) => {
			if (evt.key !== 'Enter' && evt.key !== ' ') return;
			evt.preventDefault();
			toggle();
		});
		apply();
	}

	private async renderLists(dayTasks: Task[]): Promise<void> {
		// Markdown rendering is async; drop renders superseded by a newer one
		const token = ++this.renderToken;
		const component = this.addChild(new Component());

		// A subtask dated this day brings in its top-level task, which unfolds to show it
		const roots = this.plugin.index.rootsOf(dayTasks);
		// Open tasks first, then done
		const day = sortTasks(roots, this.plugin.settings.defaultSort).sort(
			(a, b) => Number(a.status === 'done') - Number(b.status === 'done'),
		);
		const open = this.openListEl ? this.openTasks(roots) : [];
		// The count stays visible while folded; the rows are skipped
		const folded = this.plugin.settings.openCollapsed;

		const lists: HTMLElement[] = [];
		for (const tasks of this.openListEl ? [day, folded ? [] : open] : [day]) {
			const list = createDiv({ cls: 'syncdev-list' });
			if (tasks.length === 0) {
				list.createDiv({ cls: 'syncdev-empty', text: 'No tasks' });
			}
			for (const task of tasks) {
				await this.renderTree(list, task, component);
				if (token !== this.renderToken) {
					this.removeChild(component);
					return;
				}
			}
			lists.push(list);
		}

		const [dayList, openList] = lists;
		if (dayList) {
			this.dayListEl.replaceWith(dayList);
			this.dayListEl = dayList;
		}
		if (openList && this.openListEl) {
			this.openListEl.replaceWith(openList);
			this.openListEl = openList;
			this.openCountEl?.setText(String(open.length));
		}
		if (this.dayComponent) this.removeChild(this.dayComponent);
		this.dayComponent = component;
	}

	/** A task row; with subtasks it gets a fold button and, once unfolded, their rows below */
	private async renderTree(parent: HTMLElement, task: Task, component: Component): Promise<void> {
		const row = await renderTaskRow(this.plugin.app, parent, task, component, this.rowHandlers);
		const subtasks = this.plugin.index.subtasksOf(task);
		if (subtasks.length === 0) return;

		const key = expandKey(task);
		const button = row.createEl('button', { cls: 'clickable-icon syncdev-subtasks-toggle' });
		setIcon(button, 'chevron-down');
		const list = parent.createDiv({ cls: 'syncdev-list syncdev-subtasks' });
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
			for (const subtask of subtasks) await this.renderTree(list, subtask, component);
		};
		button.addEventListener('click', () => {
			if (!expanded.delete(key)) expanded.add(key);
			void apply();
		});
		await apply();
	}

	private async openDailyNote(date: string, pane: PaneType | true): Promise<void> {
		const file = await getOrCreateDailyNote(
			this.plugin.app,
			getDailyNoteConfig(this.plugin.app, this.plugin.settings),
			moment(date, DATE_FORMAT),
		);
		// A plain open reuses the tab already showing the note; split or window is honoured
		if (pane === 'tab' || pane === true) await openInExistingTab(this.plugin.app, file);
		else await this.plugin.app.workspace.getLeaf(pane).openFile(file);
	}

	private rowHandlers: TaskRowHandlers = {
		toggle: (task) => void this.plugin.writer.toggle(task),
		move: (task, column) => void this.plugin.writer.setStatus(task, column),
		open: (task) => void openTask(this.plugin.app, task),
	};
}
