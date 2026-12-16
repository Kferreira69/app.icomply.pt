import { notFound } from 'next/navigation';

// Every address that no page answers lands here, so the "not found" screen is drawn inside the app (menu and top bar
// around it) and not on a bare page. That includes mistyped public addresses: without a session the layout shows the
// public "not found" instead of asking to sign in; it knows this route by the name of the parameter, `unknownPath`.
export default function UnknownPage() {
  notFound();
}
