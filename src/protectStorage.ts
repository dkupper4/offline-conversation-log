/**
 * Asks the browser not to clear our saved entries when the phone runs low on
 * space. The browser may say no, so this lowers the risk but doesn't remove it.
 */
export async function protectStorage(): Promise<void> {
  try {
    if (!(await navigator.storage?.persisted())) await navigator.storage?.persist();
  } catch (error) {
    console.warn('Could not ask for protected storage', error);
  }
}
