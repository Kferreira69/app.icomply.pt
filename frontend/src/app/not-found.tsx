import { NotFoundCard } from '@/components/layout/not-found-card';

// An address that matches no page, outside the signed-in app (the app has its own, with the menu around it).
export default function NotFound() {
  return <NotFoundCard standalone />;
}
