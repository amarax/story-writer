/**
 * Generate a unique ID for blocks and snapshots.
 * @returns {string}
 */
export function generateId() {
	return crypto.randomUUID();
}
