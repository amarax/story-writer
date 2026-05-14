import { generateId } from './id.js';

/**
 * @typedef {{ id: string; outlineText: string; storyText: string; childrenIds: string[]; activeChildId: string | null }} StoryBlock
 */

/**
 * @param {string} [outlineText]
 * @param {string} [storyText]
 * @returns {StoryBlock}
 */
export function createNewBlock(outlineText = '', storyText = '') {
	return {
		id: generateId(),
		outlineText,
		storyText,
		childrenIds: [],
		activeChildId: null
	};
}

/**
 * @param {string} childId
 * @param {Record<string, StoryBlock>} currentBlocks
 * @returns {StoryBlock | null}
 */
export function findParent(childId, currentBlocks) {
	for (const block of Object.values(currentBlocks)) {
		if (block.childrenIds.includes(childId)) return block;
	}
	return null;
}

/**
 * @param {string} targetId
 * @param {Record<string, StoryBlock>} currentBlocks
 * @returns {StoryBlock[]}
 */
export function getPathTo(targetId, currentBlocks) {
	const path = [];
	let currentId = targetId;
	while (currentId) {
		const block = currentBlocks[currentId];
		if (block) path.unshift(block);
		const parent = findParent(currentId, currentBlocks);
		currentId = parent ? parent.id : null;
	}
	return path;
}

/**
 * @param {Record<string, StoryBlock>} blocks
 * @param {string} rootId
 * @returns {StoryBlock[]}
 */
export function getActivePath(blocks, rootId) {
	const path = [];
	let currentId = rootId;
	while (currentId && blocks[currentId]) {
		const block = blocks[currentId];
		path.push(block);
		currentId = block.activeChildId || block.childrenIds[0] || null;
	}
	return path;
}
