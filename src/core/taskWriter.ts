import { App, moment, Notice, TFile } from 'obsidian';
import type { SyncDevSettings } from '../settings';
import type { Task, TaskStatus } from '../types';
import { DATE_FORMAT, getDailyNoteConfig, getOrCreateDailyNote } from './dailyNotes';
import { MARKERS, setTaskStatus } from './parser';

function appendBlock(data: string, block: string): string {
	return data === '' || data.endsWith('\n') ? `${data}${block}\n` : `${data}\n${block}\n`;
}

export interface TaskEmbed {
	id: string;
	/** Line of the task in its note, or the line its embed goes to when it was moved */
	line: number;
	/** Block ids of the tasks it is nested under */
	ancestors: string[];
}

export class TaskWriter {
	constructor(
		private app: App,
		private getSettings: () => SyncDevSettings,
	) {}

	/** Checking an unfinished task completes it, unchecking a done one reopens it */
	async toggle(task: Task): Promise<void> {
		await this.setStatus(task, task.status === 'done' ? 'todo' : 'done');
	}

	async setStatus(task: Task, status: TaskStatus): Promise<void> {
		if (task.status === status) return;
		await this.rewriteLine(task, (raw) => setTaskStatus(raw, status, this.doneDate()));
	}

	/** Today's date when the ✅ done date is enabled in settings */
	private doneDate(): string | undefined {
		return this.getSettings().addDoneDate ? moment().format(DATE_FORMAT) : undefined;
	}

	private async rewriteLine(task: Task, change: (raw: string) => string | null): Promise<void> {
		const file = this.app.vault.getFileByPath(task.path);
		if (!file) return;
		let stale = false;
		await this.app.vault.process(file, (data) => {
			const lines = data.split('\n');
			// Refuse to write if the line changed since it was indexed
			if (lines[task.line] !== task.raw) {
				stale = true;
				return data;
			}
			const next = change(task.raw);
			if (next === null) return data;
			lines[task.line] = next;
			return lines.join('\n');
		});
		if (stale) new Notice('Task changed in the note. Try again.');
	}

	/** Appends a new task to the daily note of `date` (today by default) */
	async addToDaily(text: string, date: moment.Moment = moment()): Promise<void> {
		const created = this.getSettings().addCreatedDate
			? ` ${MARKERS.created} ${moment().format(DATE_FORMAT)}`
			: '';
		await this.app.vault.process(await this.dailyNote(date), (data) =>
			appendBlock(data, `- [ ] ${text.trim()}${created}`),
		);
	}

	/** Embeds blocks (`#^id` of `source`) in today's daily note */
	async embedInDaily(source: TFile, embeds: TaskEmbed[]): Promise<void> {
		const daily = await this.dailyNote(moment());
		await this.app.vault.process(daily, (data) => {
			const links = embeds
				.filter((e) => !this.isShown(e, embeds, data, source, daily))
				.map((e) => this.embedLink(source, daily, e.id));
			return links.length > 0 ? appendBlock(data, links.join('\n')) : data;
		});
	}

	/** No list marker: a block embed renders as its own block, so `- ` left an empty bullet */
	private embedLink(source: TFile, daily: TFile, id: string): string {
		return `!${this.app.fileManager.generateMarkdownLink(source, daily.path, `#^${id}`)}`;
	}

	/** An embedded task renders its subtasks, so embedding those too would show them twice */
	private isShown(
		embed: TaskEmbed,
		batch: TaskEmbed[],
		data: string,
		source: TFile,
		daily: TFile,
	): boolean {
		return embed.ancestors.some(
			(id) => batch.some((e) => e.id === id) || data.includes(this.embedLink(source, daily, id)),
		);
	}

	/**
	 * Embeds blocks of `source` back in the daily note they were moved out of, each at
	 * the line its task left (lines of the note before the move, so top down restores them)
	 */
	async embedAt(source: TFile, daily: TFile, embeds: TaskEmbed[]): Promise<void> {
		await this.app.vault.process(daily, (data) => {
			const lines = data === '' ? [] : data.split('\n');
			let skipped = 0;
			for (const embed of [...embeds].sort((a, b) => a.line - b.line)) {
				if (this.isShown(embed, embeds, data, source, daily)) {
					skipped++;
					continue;
				}
				const end = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
				const at = Math.min(embed.line - skipped, Math.max(end, 0));
				lines.splice(at, 0, this.embedLink(source, daily, embed.id));
			}
			return lines.join('\n');
		});
	}

	private dailyNote(date: moment.Moment): Promise<TFile> {
		return getOrCreateDailyNote(this.app, getDailyNoteConfig(this.app, this.getSettings()), date);
	}
}
