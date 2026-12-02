import { debounce, Notice, Plugin } from 'obsidian';
import { CreatedStamper } from './core/createdStamper';
import { EmbedCleaner } from './core/embedCleaner';
import { StatusSync } from './core/statusSync';
import { TaskIndex } from './core/taskIndex';
import { registerIcons, SYNCDEV_ICON } from './icon';
import { TaskWriter } from './core/taskWriter';
import { DEFAULT_SETTINGS, SyncDevSettings, SyncDevSettingTab } from './settings';
import { PromptModal } from './views/promptModal';
import { CALENDAR_SIDEBAR_VIEW_TYPE, CalendarSidebarView } from './views/calendarSidebarView';
import { SYNCDEV_VIEW_TYPE, SyncDevTab, SyncDevView } from './views/syncdevView';

export default class SyncDevPlugin extends Plugin {
	settings!: SyncDevSettings;
	index!: TaskIndex;
	writer!: TaskWriter;
	stamper!: CreatedStamper;
	statusSync!: StatusSync;
	embedCleaner!: EmbedCleaner;

	// Folder settings change the index scope, so rebuild once typing settles
	private rebuildSoon = debounce(() => void this.index.rebuild(), 500, true);
	private sweepEmbedsSoon = debounce(() => this.embedCleaner.sweep(), 1000, true);

	async onload() {
		await this.loadSettings();
		this.index = new TaskIndex(this.app, () => this.settings);
		this.writer = new TaskWriter(this.app, () => this.settings);
		this.stamper = new CreatedStamper(this.app, this.index, this.writer, () => this.settings);
		this.statusSync = new StatusSync(this.app, () => this.settings);
		this.embedCleaner = new EmbedCleaner(this.app, () => this.settings);

		registerIcons();
		this.registerView(
			SYNCDEV_VIEW_TYPE,
			(leaf) => new SyncDevView(leaf, this),
		);
		this.registerView(
			CALENDAR_SIDEBAR_VIEW_TYPE,
			(leaf) => new CalendarSidebarView(leaf, this),
		);

		this.addRibbonIcon(SYNCDEV_ICON, 'Open SyncDev', () => {
			void this.openSyncDev();
		});

		// IDs kept from when kanban and calendar were separate views
		this.addCommand({
			id: 'open-backlog',
			name: 'Open kanban',
			callback: () => void this.openSyncDev('kanban'),
		});
		this.addCommand({
			id: 'open-calendar',
			name: 'Open calendar',
			callback: () => void this.openSyncDev('calendar'),
		});
		this.addCommand({
			id: 'open-calendar-sidebar',
			name: 'Open calendar in sidebar',
			callback: () => void this.openCalendarSidebar(),
		});
		this.addCommand({
			id: 'add-task-today',
			name: 'Add task to today',
			callback: () => {
				new PromptModal(
					this.app,
					'Add task to today',
					'What needs doing?',
					'Add',
					(text) => this.writer.addToDaily(text),
				).open();
			},
		});

		this.addCommand({
			id: 'fix-broken-embeds',
			name: 'Fix broken task embeds in daily notes',
			callback: async () => {
				const { removed, repointed } = await this.embedCleaner.fixAll();
				new Notice(
					removed + repointed === 0
						? 'No broken task embeds.'
						: `Task embeds: ${repointed} repointed, ${removed} removed.`,
				);
			},
		});

		this.addSettingTab(new SyncDevSettingTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			void this.index.rebuild();
			// Once now, and again whenever Obsidian finishes re-indexing changed notes
			this.sweepEmbedsSoon();
			this.registerEvent(
				this.app.metadataCache.on('resolved', () => this.sweepEmbedsSoon()),
			);
			this.registerEvent(
				this.index.onFileEdited((file, before, after) => {
					this.stamper.onFileEdited(file, before, after);
					this.statusSync.onFileEdited(file, before, after);
					this.embedCleaner.onFileEdited(file, before, after);
				}),
			);
			// Leaving a note may free tasks that waited while their line was being edited
			this.registerEvent(
				this.app.workspace.on('active-leaf-change', () => this.stamper.flush()),
			);
			this.registerEvent(
				this.app.metadataCache.on('changed', (file, data, cache) =>
					this.index.onChanged(file, data, cache),
				),
			);
			this.registerEvent(
				this.app.vault.on('delete', (file) => {
					this.embedCleaner.onFileDeleted(file.path, this.index.tasksOf(file.path));
					this.index.onDeleted(file);
				}),
			);
			this.registerEvent(
				this.app.vault.on(
					'rename',
					(file, oldPath) => void this.index.onRenamed(file, oldPath),
				),
			);
		});
	}

	/**
	 * Opens SyncDev as a tab in the main area, reusing one if already open.
	 * Without `tab`, an open view keeps its current tab.
	 */
	async openSyncDev(tab?: SyncDevTab): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace
			.getLeavesOfType(SYNCDEV_VIEW_TYPE)
			.find((leaf) => leaf.getRoot() === workspace.rootSplit);
		const leaf = existing ?? workspace.getLeaf('tab');
		if (!existing || tab) {
			await leaf.setViewState({
				type: SYNCDEV_VIEW_TYPE,
				active: true,
				state: tab ? { tab } : {},
			});
		}
		await workspace.revealLeaf(leaf);
	}

	/** Opens the calendar in the right sidebar, reusing one if already there */
	async openCalendarSidebar(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(CALENDAR_SIDEBAR_VIEW_TYPE)[0];
		if (!leaf) {
			const right = workspace.getRightLeaf(false);
			if (!right) return;
			await right.setViewState({ type: CALENDAR_SIDEBAR_VIEW_TYPE, active: true });
			leaf = right;
		}
		await workspace.revealLeaf(leaf);
	}

	/** Redraws every open SyncDev view after a shared filter change */
	refreshViews(): void {
		for (const type of [SYNCDEV_VIEW_TYPE, CALENDAR_SIDEBAR_VIEW_TYPE]) {
			for (const leaf of this.app.workspace.getLeavesOfType(type)) {
				const view = leaf.view;
				if (view instanceof SyncDevView || view instanceof CalendarSidebarView) {
					view.refresh();
				}
			}
		}
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<SyncDevSettings>,
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.rebuildSoon();
	}
}
