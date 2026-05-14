import { parseConceptsText } from './concepts.js';

/**
 * @param {any} maybeProject
 * @returns {any | null}
 */
export function normalizeImportedProject(maybeProject) {
	if (!maybeProject || typeof maybeProject !== 'object') return null;
	if (!maybeProject.blocks || !maybeProject.rootId) return null;
	const next = { ...maybeProject };
	if (typeof next.conceptsText !== 'string') {
		next.conceptsText = Object.values(next.concepts || {})
			.map((c) => `# ${c.name}\n${c.description || ''}`)
			.join('\n\n');
		next.concepts = parseConceptsText(next.conceptsText);
	}
	if (!Array.isArray(next.conceptVersions)) next.conceptVersions = [];
	if (!Array.isArray(next.timelineOrder)) next.timelineOrder = [];
	if (!next.guides) next.guides = { overall: '', chapter: '' };
	if (!next.apiKey) next.apiKey = '';
	return next;
}

/**
 * @param {any} projectData
 */
export function triggerExport(projectData) {
	const dataStr = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(projectData, null, 2))}`;
	const link = document.createElement('a');
	link.setAttribute('href', dataStr);
	link.setAttribute('download', `story_export_${Date.now()}.json`);
	link.click();
}
