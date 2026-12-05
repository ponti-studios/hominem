import { TasksPage } from '~/components/tasks/tasks-page';

export const meta = () => [{ title: 'All tasks' }];

export default function AllTasksRoute() {
  return <TasksPage view="all" />;
}
