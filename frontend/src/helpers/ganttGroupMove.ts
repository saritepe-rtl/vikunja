import {parseDateOrNull} from '@/helpers/parseDateOrNull'
import type {TaskResponse} from '@/client/queries/tasks'

export interface GanttDateShift {
	id: number
	start_date?: string
	end_date?: string
	due_date?: string
}

const DATE_FIELDS = ['start_date', 'end_date', 'due_date'] as const

/**
 * Returns the ids of all loaded subtasks below a task, on every level.
 */
export function collectDescendantIds(tasks: Map<number, TaskResponse>, rootId: number): number[] {
	const result: number[] = []
	const seen = new Set<number>([rootId])
	const queue = [rootId]

	while (queue.length > 0) {
		const task = tasks.get(queue.shift()!)
		for (const subtask of task?.related_tasks.subtask ?? []) {
			if (seen.has(subtask.id) || !tasks.has(subtask.id)) continue
			seen.add(subtask.id)
			result.push(subtask.id)
			queue.push(subtask.id)
		}
	}

	return result
}

/**
 * Moves every date a task has by the same number of days, so its duration stays the same.
 * Returns null when the task has no dates.
 */
export function shiftTaskDates(task: TaskResponse, days: number): GanttDateShift | null {
	const shift: GanttDateShift = {id: task.id}
	let hasDate = false

	for (const field of DATE_FIELDS) {
		const date = parseDateOrNull(task[field])
		if (!date) continue
		date.setDate(date.getDate() + days)
		shift[field] = date.toISOString()
		hasDate = true
	}

	return hasDate ? shift : null
}

/**
 * Builds the date updates for moving a parent task together with all its subtasks.
 */
export function getGroupMoveUpdates(tasks: Map<number, TaskResponse>, parentId: number, days: number): GanttDateShift[] {
	if (days === 0) return []

	return [parentId, ...collectDescendantIds(tasks, parentId)]
		.map(id => tasks.get(id))
		.map(task => task ? shiftTaskDates(task, days) : null)
		.filter((shift): shift is GanttDateShift => shift !== null)
}
