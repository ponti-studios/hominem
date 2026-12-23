import { redirect } from 'react-router';

// Tasks remains the web home; /chat is a temporary simulated assistant-ui spike.
export const loader = () => redirect('/tasks');

export default function HomePage() {
  return null;
}
