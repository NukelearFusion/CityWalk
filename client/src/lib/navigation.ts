import { router, type Href } from 'expo-router';

/** Leave no completed wizard screens under a result or primary destination. */
export function navigateToRoot(href: Href = '/') {
  // Tabs and direct entries can already be at the stack root. In that case
  // dismissAll dispatches an unhandled POP_TO_TOP instead of doing nothing.
  if (router.canDismiss()) router.dismissAll();
  router.replace(href);
}
