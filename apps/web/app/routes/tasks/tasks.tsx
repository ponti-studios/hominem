import { TasksPage } from '~/components/tasks/tasks-page';

export const meta = () => [{ title: 'Tasks' }];

export default function TasksRoute() {
  return <TasksPage view="open" />;
}
