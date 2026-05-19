/**
 * @param {{ outlineText: string; id: string }[]} activePath
 * @param {string} conceptsText
 * @param {string[]} timelineOrder
 * @returns {string[]}
 */
export function extractTimelineOrder(activePath, conceptsText, timelineOrder) {
	const discovered = new Set();
	const markerRegex = /(?:^|\n)\s*~\s*([^\n]+)\n/gm;

	for (const block of activePath) {
		let match;
		while ((match = markerRegex.exec(block.outlineText || '')) !== null) {
			discovered.add(match[1].trim());
		}
	}

	let conceptsMatch;
	while ((conceptsMatch = markerRegex.exec(conceptsText || '')) !== null) {
		discovered.add(conceptsMatch[1].trim());
	}

	const previous = timelineOrder || [];
	const preserved = previous.filter((label) => discovered.has(label));
	for (const label of discovered) {
		if (!preserved.includes(label)) preserved.push(label);
	}

	return preserved;
}

/**
 * @param {{ id: string; outlineText: string }[]} activePath
 * @param {string[]} timelineOrder
 * @param {[number, number]} timeRange
 * @param {boolean} isTimeRangeActive
 * @returns {Set<string>}
 */
export function computeVisibleBlockIds(activePath, timelineOrder, timeRange, isTimeRangeActive) {
	const visible = new Set();
	let currentEventIdx = -1;
	for (const block of activePath) {
		const matches = [...(block.outlineText || '').matchAll(/(?:^|\n)\s*~\s*([^\n]+)\n/gm)];
		if (matches.length > 0) {
			const label = matches[matches.length - 1][1].trim();
			currentEventIdx = timelineOrder.indexOf(label);
		}
		if (
			currentEventIdx === -1 ||
			!isTimeRangeActive ||
			(currentEventIdx >= timeRange[0] && currentEventIdx <= timeRange[1])
		) {
			visible.add(block.id);
		}
	}
	return visible;
}

/**
 * @param {string} conceptsText
 * @param {string[]} timelineOrder
 * @param {[number, number]} timeRange
 * @returns {string}
 */
export function filterConceptsByRange(conceptsText, timelineOrder, timeRange) {
	let filteredText = '';
	const blocks = (conceptsText || '').split(/(?=^#\s+)/m);
	for (const block of blocks) {
		if (!block.trim()) continue;
		const chunks = block.split(/(?=(?:^|\n)\s*~\s+[^\n]+\n)/m);
		let hasVisibleContent = false;
		let compiledBlock = chunks[0];
		if (chunks[0].trim().replace(/^#.+/, '').trim()) {
			hasVisibleContent = true;
		}
		for (let i = 1; i < chunks.length; i += 1) {
			const match = chunks[i].match(/(?:^|\n)\s*~\s*([^\n]+)\n/m);
			if (!match) continue;
			const idx = timelineOrder.indexOf(match[1].trim());
			if (idx >= timeRange[0] && idx <= timeRange[1]) {
				compiledBlock += chunks[i];
				hasVisibleContent = true;
			}
		}
		if (hasVisibleContent) filteredText += compiledBlock;
	}
	return filteredText;
}
