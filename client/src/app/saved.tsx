import { Redirect } from 'expo-router';

/** Keep existing links working while My Routes owns the saved collection. */
export default function SavedRedirect() {
  return <Redirect href="/my-route" />;
}
