import {describe, it, expect, expectTypeOf, vi, beforeEach} from 'vitest'
import {ref} from 'vue'
import type {Filters} from '@/composables/useRouteFilters'

const mocks = vi.hoisted(() => ({
	data: null as unknown,
	refetch: vi.fn(),
	mutateAsync: vi.fn(),
}))

vi.mock('@tanstack/vue-query', () => ({
	useQuery: () => ({data: mocks.data, isFetching: {value: false}, refetch: mocks.refetch}),
}))
vi.mock('@/client/queries/tasks', () => ({allTasksQuery: () => ({})}))
vi.mock('@/client/queries/taskMutations', () => ({
	useCreateTaskMutation: () => ({mutateAsync: vi.fn()}),
	useUpdateTaskMutation: () => ({mutateAsync: mocks.mutateAsync}),
}))
vi.mock('@/stores/auth', () => ({useAuthStore: () => ({settings: {timezone: 'UTC'}})}))

import {useGanttTaskList, type UseGanttTaskListReturn} from './useGanttTaskList'

interface TestFilters extends Filters {
	projectId: number
}

describe('useGanttTaskList return type', () => {
	it('should match interface', () => {
		type Result = ReturnType<typeof useGanttTaskList<TestFilters>>
		expectTypeOf<Result>().toEqualTypeOf<UseGanttTaskListReturn>()
	})
})

describe('updateTasks', () => {
	const stored = [
		{id: 1, title: 'A', start_date: '2026-08-10T08:00:00.000Z', end_date: '2026-08-12T16:00:00.000Z', due_date: null},
		{id: 2, title: 'B', start_date: '2026-08-11T08:00:00.000Z', end_date: '2026-08-13T16:00:00.000Z', due_date: null},
		{id: 3, title: 'C', start_date: '2026-08-12T08:00:00.000Z', end_date: '2026-08-14T16:00:00.000Z', due_date: null},
	]
	const moves = [
		{id: 1, start_date: '2026-08-11T08:00:00.000Z', end_date: '2026-08-13T16:00:00.000Z'},
		{id: 2, start_date: '2026-08-12T08:00:00.000Z', end_date: '2026-08-14T16:00:00.000Z'},
		{id: 3, start_date: '2026-08-13T08:00:00.000Z', end_date: '2026-08-15T16:00:00.000Z'},
	]

	function setup() {
		mocks.data = ref(stored)
		return useGanttTaskList(ref({projectId: 1} as TestFilters), () => ({}), ref(1))
	}

	beforeEach(() => {
		mocks.refetch.mockReset()
		mocks.mutateAsync.mockReset()
	})

	it('saves the tasks one after the other', async () => {
		let running = 0
		let maxRunning = 0
		mocks.mutateAsync.mockImplementation(async () => {
			maxRunning = Math.max(maxRunning, ++running)
			await Promise.resolve()
			running--
		})

		await setup().updateTasks(moves)

		expect(mocks.mutateAsync.mock.calls.map(([task]) => task.id)).toEqual([1, 2, 3])
		expect(maxRunning).toBe(1)
		expect(mocks.refetch).not.toHaveBeenCalled()
	})

	it('puts the already saved tasks back when a later one fails', async () => {
		mocks.mutateAsync
			.mockResolvedValueOnce(undefined)
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(new Error('nope'))
			.mockResolvedValue(undefined)

		await setup().updateTasks(moves)

		const calls = mocks.mutateAsync.mock.calls.map(([task]) => [task.id, task.start_date])
		expect(calls).toEqual([
			[1, moves[0].start_date],
			[2, moves[1].start_date],
			[3, moves[2].start_date],
			[2, stored[1].start_date],
			[1, stored[0].start_date],
		])
		expect(mocks.mutateAsync.mock.calls[4][0]).toMatchObject({id: 1, end_date: stored[0].end_date, due_date: null})
		expect(mocks.refetch).toHaveBeenCalledOnce()
	})
})
