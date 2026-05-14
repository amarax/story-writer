const CATEGORY_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6'];

/**
 * @param {string} text
 * @returns {Record<string, { id: string; index: number; name: string; aliases: string[]; category: string; description: string }>} 
 */
export function parseConceptsText(text) {
	if (!text) return {};
	const blocks = text.split(/(?=^#\s+)/m).filter((b) => b.trim());
	const concepts = {};

	blocks.forEach((block, index) => {
		const lines = block.split('\n');
		const headerMatch = lines[0].match(/^#\s+(.+)/);
		if (!headerMatch) return;

		let nameLine = headerMatch[1].trim();
		const tags = [];
		const tagMatches = block.match(/#[a-zA-Z0-9_-]+/gm);
		if (tagMatches) tagMatches.forEach((m) => tags.push(m.slice(1).trim()));
		const category = tags.length > 0 ? tags[0] : '';

		const aliases = [];
		const aliasMatches1 = block.match(/@\[([^\]]+)\]/g);
		if (aliasMatches1) aliasMatches1.forEach((m) => aliases.push(m.substring(2, m.length - 1).trim()));
		const aliasMatches2 = block.match(/@([a-zA-Z0-9_-]+)/g);
		if (aliasMatches2) aliasMatches2.forEach((m) => aliases.push(m.slice(1).trim()));

		let name = nameLine;
		tags.forEach((t) => {
			name = name.replace(`#${t}`, '');
		});
		aliases.forEach((a) => {
			name = name.replace(`@[${a}]`, '');
			name = name.replace(`@${a}`, '');
		});
		name = name.trim();
		const id = name.toLowerCase();

		concepts[id] = {
			id,
			index,
			name,
			aliases: [...new Set(aliases)],
			category,
			description: block.trim()
		};
	});

	return concepts;
}

/**
 * @param {string} category
 * @returns {string}
 */
export function getCategoryColor(category) {
	if (!category) return '#94a3b8';
	const normalized = category.toLowerCase();
	let hash = 0;
	for (let i = 0; i < normalized.length; i += 1) {
		hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
	}
	return CATEGORY_COLORS[Math.abs(hash) % CATEGORY_COLORS.length];
}

/**
 * @param {string} textToSearch
 * @param {Record<string, { name: string; aliases?: string[]; category?: string; description?: string }>} conceptsDict
 * @returns {string}
 */
export function getRelevantConceptsPrompt(textToSearch, conceptsDict) {
	if (!textToSearch || !conceptsDict) return '';
	const relevantConcepts = new Set();

	for (const concept of Object.values(conceptsDict)) {
		const phrases = [concept.name, ...(concept.aliases || [])].filter((p) => p && p.trim().length > 2);
		for (const phrase of phrases) {
			const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			if (new RegExp(`\\b${escaped}\\b`, 'i').test(textToSearch)) {
				relevantConcepts.add(concept);
				break;
			}
		}
	}

	const lines = Array.from(relevantConcepts)
		.filter((concept) => concept.name && concept.description)
		.map((concept) => `- ${concept.name}${concept.category ? ` (${concept.category})` : ''}: ${concept.description}`)
		.join('\n');

	return lines ? `\n\nRelevant Concept Database Reference:\n${lines}` : '';
}

/**
 * @param {Record<string, { id: string; name: string; aliases?: string[] }>} concepts
 * @returns {{text: string; id: string}[]}
 */
export function getSearchPhrases(concepts) {
	const phrases = [];
	for (const concept of Object.values(concepts || {})) {
		if (concept.name && concept.name.trim().length > 2) {
			phrases.push({ text: concept.name.trim(), id: concept.id });
		}
		for (const alias of concept.aliases || []) {
			if (alias && alias.trim().length > 2) {
				phrases.push({ text: alias.trim(), id: concept.id });
			}
		}
	}
	phrases.sort((a, b) => b.text.length - a.text.length);
	return phrases;
}
