import {describe, expect, it} from 'vitest'
import {normalizeTask, type TaskResponse} from '@/client/queries/tasks'
import {collectDescendantIds, getGroupMoveUpdates, shiftTaskDates} from './ganttGroupMove'

function task(id: number, dates: Partial<Pick<TaskResponse, 'start_date' | 'end_date' | 'due_date'>>, subtaskIds: number[] = []): TaskResponse {
	return normalizeTask({
		id,
		title: `Task ${id}`,
		...dates,
		related_tasks: {subtask: subtaskIds.map(subtaskId => ({id: subtaskId}))},
	} as Parameters<typeof normalizeTask>[0])
}

// 1 (no dates) > 2 > 4, 1 > 3, 5 stands alone
function buildTasks() {
	return new Map<number, TaskResponse>([
		[1, task(1, {}, [2, 3])],
		[2, task(2, {start_date: '2026-08-10T08:00:00.000Z', end_date: '2026-08-14T16:00:00.000Z'}, [4])],
		[3, task(3, {start_date: '2026-08-12T08:00:00.000Z', due_date: '2026-08-20T16:00:00.000Z'})],
		[4, task(4, {start_date: '2026-08-11T08:00:00.000Z', end_date: '2026-08-12T16:00:00.000Z'})],
		[5, task(5, {start_date: '2026-08-01T08:00:00.000Z', end_date: '2026-08-02T16:00:00.000Z'})],
	])
}

function durationMs(dates: {start_date?: string | null, end_date?: string | null}) {
	return new Date(dates.end_date!).getTime() - new Date(dates.start_date!).getTime()
}

describe('collectDescendantIds', () => {
	it('collects subtasks on every level', () => {
		expect(collectDescendantIds(buildTasks(), 1).sort()).toEqual([2, 3, 4])
	})

	it('skips subtasks that are not loaded', () => {
		const tasks = buildTasks()
		tasks.delete(3)
		expect(collectDescendantIds(tasks, 1).sort()).toEqual([2, 4])
	})

	it('survives a relation cycle', () => {
		const tasks = new Map<number, TaskResponse>([
			[1, task(1, {}, [2])],
			[2, task(2, {}, [1])],
		])
		expect(collectDescendantIds(tasks, 1)).toEqual([2])
	})
})

describe('shiftTaskDates', () => {
	it('moves every date by the same number of days and keeps the duration', () => {
		const original = buildTasks().get(2)!
		const shifted = shiftTaskDates(original, 3)!

		expect(shifted).toEqual({
			id: 2,
			start_date: '2026-08-13T08:00:00.000Z',
			end_date: '2026-08-17T16:00:00.000Z',
		})
		expect(durationMs(shifted)).toBe(durationMs(original))
	})

	it('moves backwards', () => {
		expect(shiftTaskDates(buildTasks().get(3)!, -2)).toEqual({
			id: 3,
			start_date: '2026-08-10T08:00:00.000Z',
			due_date: '2026-08-18T16:00:00.000Z',
		})
	})

	it('returns null for a task without dates', () => {
		expect(shiftTaskDates(buildTasks().get(1)!, 3)).toBeNull()
	})
})

describe('getGroupMoveUpdates', () => {
	it('moves all subtasks and leaves a dateless parent and other tasks alone', () => {
		const updates = getGroupMoveUpdates(buildTasks(), 1, 7)

		expect(updates.map(u => u.id).sort()).toEqual([2, 3, 4])
		expect(updates.find(u => u.id === 4)).toEqual({
			id: 4,
			start_date: '2026-08-18T08:00:00.000Z',
			end_date: '2026-08-19T16:00:00.000Z',
		})
	})

	it('moves a parent that has its own dates as well', () => {
		expect(getGroupMoveUpdates(buildTasks(), 2, 1).map(u => u.id)).toEqual([2, 4])
	})

	it('does nothing when the group was not moved', () => {
		expect(getGroupMoveUpdates(buildTasks(), 1, 0)).toEqual([])
	})
})
