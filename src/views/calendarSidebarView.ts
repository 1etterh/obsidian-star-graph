import { ItemView, WorkspaceLeaf } from 'obsidian';
import type SyncDevPlugin from '../main';
import { CalendarPanel } from './calendarPanel';

// Not 'syncdev-calendar': that was the old main-area calendar and may linger in saved layouts
export const CALENDAR_SIDEBAR_VIEW_TYPE = 'syncdev-calendar-sidebar';

/**
 * The calendar panel on its own, for the right sidebar, with the unfinished tasks below
 * the selected day. Uses the filter set in SyncDev
 */
export class CalendarSidebarView extends ItemView {
	private panel: CalendarPanel | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: SyncDevPlugin,
	) {
		super(leaf);
	}

	getViewType(): string {
		return CALENDAR_SIDEBAR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Calendar';
	}

	getIcon(): string {
		return 'calendar-days';
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('syncdev-view', 'syncdev-sidebar');
		// Same scrolling block wrapper as the main view. As a direct flex child the calendar
		// shrinks to its content, which container-type: inline-size treats as zero width
		const panelEl = this.contentEl.createDiv({ cls: 'syncdev-panel' });
		this.panel = this.addChild(new CalendarPanel(this.plugin, panelEl, true));
	}

	refresh(): void {
		this.panel?.refresh();
	}
}
