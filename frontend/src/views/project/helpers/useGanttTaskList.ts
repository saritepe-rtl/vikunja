import {computed, type Ref} from 'vue'
import type {Task} from '@/client/generated'
import type {Filters} from '@/composables/useRouteFilters'
import {useQuery} from '@tanstack/vue-query'
import {allTasksQuery} from '@/client/queries/tasks'
import type {TaskFilterParams} from '@/client/queries/tasks'
import {useCreateTaskMutation, useUpdateTaskMutation} from '@/client/queries/taskMutations'
import {useAuthStore} from '@/stores/auth'

export function useGanttTaskList<F extends Filters>(
	filters: Ref<F>,
	filterToApiParams: (filters: F) => TaskFilterParams,
	viewId: Ref<number>,
) {
	const auth = useAuthStore()
	const query = useQuery(computed(() => allTasksQuery({
		project: filters.value.projectId,
		view: viewId.value,
		params: {...filterToApiParams(filters.value), filter_timezone: auth.settings.timezone},
	})))
	const tasks = computed(() => new Map((query.data.value ?? []).map(task => [task.id, task])))
	const create = useCreateTaskMutation()
	const update = useUpdateTaskMutation(true)
	const updateTask = async (task: Task) => {
		const current = tasks.value.get(task.id!)
		if (current) await update.mutateAsync({...current, ...task, id: task.id!})
	}
	return {
		tasks, isLoading: query.isFetching,
		loadTasks: async () => { await query.refetch() },
		addTask: (task: Task) => create.mutateAsync({...task, project_id: filters.value.projectId}),
		updateTask,
		// One request after the other: parallel writes to tasks of one project can fail on the database.
		updateTasks: async (list: Task[]) => {
			const moved: Task[] = []
			try {
				for (const task of list) {
					const current = tasks.value.get(task.id!)
					if (!current) continue
					const original = {id: current.id, start_date: current.start_date, end_date: current.end_date, due_date: current.due_date}
					await updateTask(task)
					moved.push(original)
				}
			} catch {
				// The mutation reports the error. Put the tasks that were already saved back, so a group is never left half moved.
				for (const original of moved.reverse()) {
					try {
						await updateTask(original)
					} catch { /* reported by the mutation */ }
				}
				await query.refetch()
			}
		},
	}
}

export type UseGanttTaskListReturn = ReturnType<typeof useGanttTaskList>
