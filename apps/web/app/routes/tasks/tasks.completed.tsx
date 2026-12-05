import { TasksPage } from '~/components/tasks/tasks-page';

export const meta = () => [{ title: 'Completed tasks' }];

export default function CompletedTasksRoute() {
  return <TasksPage view="completed" />;
}
