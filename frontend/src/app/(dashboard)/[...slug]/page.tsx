import { notFound } from 'next/navigation';

// Every address of the app that no page answers lands here, so the "not found" screen is drawn inside the app
// (menu and top bar around it) and not on a bare page.
export default function UnknownPage() {
  notFound();
}
