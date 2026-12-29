import { Outlet } from 'react-router';

export const meta = () => [{ title: 'Places' }];

export default function PlacesLayout() {
  return <Outlet />;
}
