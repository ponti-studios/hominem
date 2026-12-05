import { Outlet } from 'react-router';

export const meta = () => [{ title: 'Finance' }];

export default function FinanceLayout() {
  return <Outlet />;
}
