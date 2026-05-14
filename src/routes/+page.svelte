<script>
	// @ts-nocheck
	import { onMount } from 'svelte';
	import DualColumnEditor from '$lib/story/components/DualColumnEditor.svelte';
	import PhysicsGraph from '$lib/story/components/PhysicsGraph.svelte';
	import TimelineSlider from '$lib/story/components/TimelineSlider.svelte';
	import TabButton from '$lib/story/components/TabButton.svelte';
	import Toast from '$lib/story/components/Toast.svelte';
	import {
		DEFAULT_STATE,
		CONCEPTS_SCHEMA,
		GENERATING_DEFAULT
	} from '$lib/story/constants/state.js';
	import { parseConceptsText, getRelevantConceptsPrompt } from '$lib/story/concepts.js';
	import { createNewBlock, findParent, getActivePath, getPathTo } from '$lib/story/blocks.js';
	import { generateId } from '$lib/story/id.js';
	import {
		extractTimelineOrder,
		computeVisibleBlockIds,
		filterConceptsByRange
	} from '$lib/story/timeline.js';
	import { generateAIResponseSafe } from '$lib/story/services/aiService.js';
	import { normalizeImportedProject, triggerExport } from '$lib/story/io.js';

	let projectData = $state(DEFAULT_STATE);
	let mainView = $state('story');
	let activeTab = $state('concepts');
	let generatingState = $state(GENERATING_DEFAULT);
	let isReviewingConcepts = $state(false);
	let showOutlines = $state(true);
	let isPanelOpen = $state(true);
	let timeRange = $state([0, 0]);
	let toast = $state(null);
	let conceptFilter = $state('');
	let hiddenConceptsText = $state('');
	let visibleConceptsText = $state('');
	let viewingConceptVersion = $state(null);
	let conceptsTextareaRef = $state();
	let conceptsTextareaHeight = $state(300);
	let isUserTypingConcept = $state(false);
	let detailedConcepts = $state([]);

	let activePath = $derived(getActivePath(projectData.blocks, projectData.rootId));
	let isTimeRangeActive = $derived(
		projectData.timelineOrder.length > 1 &&
			(timeRange[0] !== 0 || timeRange[1] !== projectData.timelineOrder.length - 1)
	);
	let visibleBlockIds = $derived(
		computeVisibleBlockIds(activePath, projectData.timelineOrder, timeRange, isTimeRangeActive)
	);
	let filteredConceptsText = $derived(
		isTimeRangeActive
			? filterConceptsByRange(projectData.conceptsText, projectData.timelineOrder, timeRange)
			: null
	);
	let conceptsHighlightHtml = $derived(
		renderConceptsHighlightHtml(visibleConceptsText, projectData.concepts)
	);

	function showToast(message) {
		toast = message;
		setTimeout(() => {
			if (toast === message) toast = null;
		}, 4000);
	}

	function parseDetailedConcepts(text) {
		if (!text) return [];
		const blocks = text.split(/(?=^#\s+)/m).filter((block) => block.trim());
		return blocks.map((block, index) => {
			const lines = block.split('\n');
			const headerLine = lines[0] || '';
			const hasNewlineAfterHeader = lines.length > 1;

			let rawName = headerLine.replace(/^#\s*/, '').trim();
			const tags = [];
			const tagRegex = /#[a-zA-Z0-9_-]+/g;
			let match;
			while ((match = tagRegex.exec(headerLine)) !== null) tags.push(match[0]);

			const aliases = [];
			const aliasBracketRegex = /@\[([^\]\n]+)(\]|$)/g;
			while ((match = aliasBracketRegex.exec(headerLine)) !== null) {
				aliases.push({ text: match[1].trim(), finalized: match[2] === ']' });
			}
			const aliasWordRegex = /@([a-zA-Z0-9_-]+)([\s]|$)/g;
			while ((match = aliasWordRegex.exec(headerLine)) !== null) {
				aliases.push({ text: match[1].trim(), finalized: match[2].length > 0 });
			}

			let cleanName = rawName;
			tags.forEach((tag) => {
				cleanName = cleanName.replace(tag, '');
			});
			cleanName = cleanName.replace(/@\[[^\]\n]+(\]|$)/g, '');
			cleanName = cleanName.replace(/@[a-zA-Z0-9_-]+/g, '');
			cleanName = cleanName.trim();

			return {
				index,
				name: { text: cleanName, finalized: hasNewlineAfterHeader },
				aliases
			};
		});
	}

	function escapeHtml(value) {
		return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	}

	function escapeRegExp(value) {
		return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	}

	function renderConceptsHighlightHtml(text, conceptsDict) {
		if (!text) return '';

		const searchPhrases = [];
		for (const concept of Object.values(conceptsDict || {})) {
			if (concept.name && concept.name.trim().length > 2) {
				searchPhrases.push({ text: concept.name.trim(), id: concept.id });
			}
			for (const alias of concept.aliases || []) {
				if (alias && alias.trim().length > 2) {
					searchPhrases.push({ text: alias.trim(), id: concept.id });
				}
			}
		}
		searchPhrases.sort((a, b) => b.text.length - a.text.length);

		const refPattern =
			searchPhrases.length > 0
				? `|(\\b(?:${searchPhrases.map((phrase) => escapeRegExp(phrase.text)).join('|')})\\b)`
				: '';
		const combinedRegex = new RegExp(
			`(^#\\s+.*)|(^\\s*~\\s+.*)|(@\\[.*?\\])|(@[a-zA-Z0-9_-]+)|(#[a-zA-Z0-9_-]+)${refPattern}`,
			'gmi'
		);
		const parts = text.split(combinedRegex).filter((part) => part !== undefined && part !== '');

		return parts
			.map((part) => {
				if (/^#\s+/.test(part)) {
					const match = part.match(/^(#\s+)(.*)$/);
					if (!match) return `<span class="text-slate-900">${escapeHtml(part)}</span>`;
					return `<span><span class="text-slate-400 opacity-50">${escapeHtml(match[1])}</span><span class="text-blue-600">${escapeHtml(match[2])}</span></span>`;
				}
				if (/^\s*~\s+/.test(part)) {
					const match = part.match(/^(\s*~)(\s+)(.*)$/);
					if (!match) return `<span class="text-slate-900">${escapeHtml(part)}</span>`;
					return `<span><span class="text-emerald-500 opacity-50">${escapeHtml(match[1])}</span><span>${escapeHtml(match[2])}</span><span class="text-emerald-600">${escapeHtml(match[3])}</span></span>`;
				}
				if (part.startsWith('@[')) {
					return `<span class="text-blue-600"><span class="opacity-50">@[</span>${escapeHtml(part.slice(2, -1))}<span class="opacity-50">]</span></span>`;
				}
				if (part.startsWith('@')) {
					return `<span class="text-blue-600"><span class="opacity-50">@</span>${escapeHtml(part.slice(1))}</span>`;
				}
				if (part.startsWith('#')) {
					return `<span class="text-slate-500"><span class="opacity-50">#</span>${escapeHtml(part.slice(1))}</span>`;
				}
				const matched = searchPhrases.find(
					(phrase) => phrase.text.toLowerCase() === part.toLowerCase()
				);
				if (matched) {
					return `<span class="text-blue-600 underline decoration-blue-200 underline-offset-4">${escapeHtml(part)}</span>`;
				}
				return `<span class="text-slate-900">${escapeHtml(part)}</span>`;
			})
			.join('');
	}

	onMount(() => {
		try {
			const saved = localStorage.getItem('storyWriterProject');
			if (saved) {
				const parsed = normalizeImportedProject(JSON.parse(saved));
				if (parsed) {
					projectData = parsed;
					if (parsed.timelineOrder.length > 0) timeRange = [0, parsed.timelineOrder.length - 1];
				}
			}
		} catch {
			showToast('Could not load saved project state.');
		}
		if (window.innerWidth < 768) isPanelOpen = false;
	});

	$effect(() => {
		localStorage.setItem('storyWriterProject', JSON.stringify(projectData));
	});

	$effect(() => {
		if (!isUserTypingConcept) {
			detailedConcepts = parseDetailedConcepts(projectData.conceptsText || '');
		}
	});

	$effect(() => {
		const nextOrder = extractTimelineOrder(
			activePath,
			projectData.conceptsText,
			projectData.timelineOrder
		);
		if (nextOrder.length !== projectData.timelineOrder.length) {
			projectData = { ...projectData, timelineOrder: nextOrder };
			timeRange = [timeRange[0], Math.max(0, nextOrder.length - 1)];
		}
	});

	$effect(() => {
		if (isUserTypingConcept) return;
		const baseText = isTimeRangeActive
			? filteredConceptsText
			: viewingConceptVersion
				? projectData.conceptVersions?.find((v) => v.id === viewingConceptVersion)?.text || ''
				: projectData.conceptsText || '';
		const lowerFilter = conceptFilter.toLowerCase();
		if (!lowerFilter) {
			visibleConceptsText = baseText;
			hiddenConceptsText = '';
			return;
		}
		const blocks = baseText.split(/(?=^#\s+)/m).filter((b) => b.trim());
		const visible = [];
		const hidden = [];
		for (const block of blocks) {
			if (block.toLowerCase().includes(lowerFilter)) visible.push(block.trimEnd());
			else hidden.push(block.trimEnd());
		}
		visibleConceptsText = visible.join('\n\n');
		hiddenConceptsText = hidden.join('\n\n');
	});

	$effect(() => {
		if (!conceptsTextareaRef || activeTab !== 'concepts') return;
		conceptsTextareaRef.style.height = '0px';
		conceptsTextareaHeight = Math.max(conceptsTextareaRef.scrollHeight, 300);
		conceptsTextareaRef.style.height = `${conceptsTextareaHeight}px`;
	});

	function updateBlocksFromEditor(event) {
		const newBlocksArray = event.detail.blocks;
		projectData = ((prev) => {
			const blocks = { ...prev.blocks };
			for (const block of newBlocksArray) {
				if (!blocks[block.id]) {
					blocks[block.id] = createNewBlock(block.outline, block.story);
					blocks[block.id].id = block.id;
				} else {
					blocks[block.id].outlineText = block.outline;
					blocks[block.id].storyText = block.story;
				}
			}
			for (let i = 0; i < newBlocksArray.length - 1; i += 1) {
				const current = blocks[newBlocksArray[i].id];
				const nextId = newBlocksArray[i + 1].id;
				if (!current.childrenIds.includes(nextId)) {
					current.childrenIds = [nextId, ...current.childrenIds.filter((id) => id !== nextId)];
				}
				current.activeChildId = nextId;
			}
			if (newBlocksArray.length > 0) {
				const lastId = newBlocksArray[newBlocksArray.length - 1].id;
				const idx = activePath.findIndex((pathBlock) => pathBlock.id === lastId);
				if (idx === activePath.length - 1) {
					blocks[lastId].activeChildId = null;
					blocks[lastId].childrenIds = [];
				}
			}
			return { ...prev, blocks };
		})(projectData);
	}

	function handleAppendNewBlock(event) {
		const fieldToFocus = event?.detail?.field || 'story';
		const lastBlock = activePath[activePath.length - 1];
		if (!lastBlock) return;
		const newId = generateId();
		projectData = ((prev) => {
			const blocks = { ...prev.blocks };
			blocks[newId] = createNewBlock();
			blocks[newId].id = newId;
			blocks[lastBlock.id].childrenIds = [newId];
			blocks[lastBlock.id].activeChildId = newId;
			return { ...prev, blocks };
		})(projectData);

		setTimeout(() => {
			const selector = fieldToFocus === 'outline' ? '[data-col="outline"]' : '[data-col="story"]';
			const container = document.querySelector(selector);
			if (!container || !container.lastChild) return;
			const range = document.createRange();
			const selection = window.getSelection();
			range.setStart(container.lastChild, 0);
			range.collapse(true);
			selection.removeAllRanges();
			selection.addRange(range);
			container.focus();
		}, 50);
	}

	function handleConceptsChange(event) {
		if (viewingConceptVersion || isTimeRangeActive) return;
		isUserTypingConcept = true;

		const textarea = event.currentTarget;
		let cursorStart = textarea.selectionStart;
		let cursorEnd = textarea.selectionEnd;

		const newVisibleText = textarea.value;
		const newGlobalText = conceptFilter
			? `${newVisibleText}${hiddenConceptsText ? `\n\n${hiddenConceptsText}` : ''}`
			: newVisibleText;

		const oldDetailed = detailedConcepts;
		const newDetailed = parseDetailedConcepts(newGlobalText);
		const renames = [];

		if (oldDetailed.length === newDetailed.length) {
			for (let i = 0; i < oldDetailed.length; i += 1) {
				const oldConcept = oldDetailed[i];
				const nextConcept = newDetailed[i];
				if (oldConcept.name.finalized) {
					nextConcept.name.finalized = true;
					if (
						oldConcept.name.text !== nextConcept.name.text &&
						oldConcept.name.text.length > 0 &&
						nextConcept.name.text.length > 0
					) {
						renames.push({ old: oldConcept.name.text, next: nextConcept.name.text });
					}
				}
				if (oldConcept.aliases.length === nextConcept.aliases.length) {
					for (let j = 0; j < oldConcept.aliases.length; j += 1) {
						const oldAlias = oldConcept.aliases[j];
						const nextAlias = nextConcept.aliases[j];
						if (oldAlias.finalized) {
							nextAlias.finalized = true;
							if (
								oldAlias.text !== nextAlias.text &&
								oldAlias.text.length > 0 &&
								nextAlias.text.length > 0
							) {
								renames.push({ old: oldAlias.text, next: nextAlias.text });
							}
						}
					}
				}
			}
		}

		let updatedVisibleText = newVisibleText;
		let updatedGlobalText = newGlobalText;
		let updatedHiddenText = hiddenConceptsText;
		let newBlocks = { ...projectData.blocks };
		let blocksChanged = false;

		if (renames.length > 0) {
			const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			const visibleLines = newVisibleText.split('\n');
			const activeLineIndex = newVisibleText.substring(0, cursorStart).split('\n').length - 1;
			let cursorShift = 0;

			const processLinesArray = (linesArray, isActiveArray = false) => {
				return linesArray.map((line, lineIndex) => {
					if (isActiveArray && lineIndex === activeLineIndex) return line;
					let nextLine = line;
					for (const rename of renames) {
						const regex = new RegExp(`\\b${escapeRegExp(rename.old)}\\b`, 'g');
						nextLine = nextLine.replace(regex, rename.next);
					}
					if (isActiveArray && lineIndex < activeLineIndex) {
						cursorShift += nextLine.length - line.length;
					}
					return nextLine;
				});
			};

			updatedVisibleText = processLinesArray(visibleLines, true).join('\n');
			cursorStart += cursorShift;
			cursorEnd += cursorShift;

			if (hiddenConceptsText) {
				updatedHiddenText = processLinesArray(hiddenConceptsText.split('\n'), false).join('\n');
			}

			updatedGlobalText = conceptFilter
				? `${updatedVisibleText}${updatedHiddenText ? `\n\n${updatedHiddenText}` : ''}`
				: updatedVisibleText;

			for (const [blockId, block] of Object.entries(newBlocks)) {
				let changed = false;
				let nextOutline = block.outlineText;
				let nextStory = block.storyText;
				for (const rename of renames) {
					const regex = new RegExp(`\\b${escapeRegExp(rename.old)}\\b`, 'g');
					if (nextOutline) {
						const replaced = nextOutline.replace(regex, rename.next);
						if (replaced !== nextOutline) {
							nextOutline = replaced;
							changed = true;
						}
					}
					if (nextStory) {
						const replaced = nextStory.replace(regex, rename.next);
						if (replaced !== nextStory) {
							nextStory = replaced;
							changed = true;
						}
					}
				}
				if (changed) {
					newBlocks[blockId] = {
						...block,
						outlineText: nextOutline,
						storyText: nextStory
					};
					blocksChanged = true;
				}
			}

			detailedConcepts = parseDetailedConcepts(updatedGlobalText);
			if (conceptFilter && updatedHiddenText !== hiddenConceptsText) {
				hiddenConceptsText = updatedHiddenText;
			}
		} else {
			detailedConcepts = newDetailed;
		}

		visibleConceptsText = updatedVisibleText;
		projectData = {
			...projectData,
			conceptsText: updatedGlobalText,
			concepts: parseConceptsText(updatedGlobalText),
			...(blocksChanged ? { blocks: newBlocks } : {})
		};

		setTimeout(() => {
			if (renames.length > 0 && conceptsTextareaRef) {
				conceptsTextareaRef.setSelectionRange(cursorStart, cursorEnd);
			}
			isUserTypingConcept = false;
		}, 0);
	}

	function handleAddConcept() {
		if (viewingConceptVersion || isTimeRangeActive) return;
		if (conceptFilter) conceptFilter = '';
		const nextText = `${(projectData.conceptsText || '').trimEnd()}\n\n# New Concept\n`;
		projectData = {
			...projectData,
			conceptsText: nextText,
			concepts: parseConceptsText(nextText)
		};
		activeTab = 'concepts';
		setTimeout(() => {
			if (!conceptsTextareaRef) return;
			conceptsTextareaRef.focus();
			const len = conceptsTextareaRef.value.length;
			conceptsTextareaRef.setSelectionRange(len, len);
			conceptsTextareaRef.parentElement?.parentElement?.scrollTo({
				top: conceptsTextareaRef.scrollHeight,
				behavior: 'smooth'
			});
		}, 100);
	}

	async function handleReviewConcepts() {
		isReviewingConcepts = true;
		const fullStory = activePath
			.map((b) => b.storyText)
			.filter(Boolean)
			.join('\n\n');
		const prompt = `Review the current Concept Database against the provided Story Text.\n\nStory Text:\n${fullStory || '(Story is currently empty)'}\n\nCurrent Concept Database:\n${projectData.conceptsText || '(Database is currently empty)'}`;
		const schema = {
			type: 'OBJECT',
			properties: {
				reviewedConcepts: {
					type: 'ARRAY',
					items: {
						type: 'OBJECT',
						properties: {
							name: { type: 'STRING' },
							description: { type: 'STRING' },
							category: { type: 'STRING' },
							aliases: { type: 'ARRAY', items: { type: 'STRING' } }
						},
						required: ['name', 'description']
					}
				}
			},
			required: ['reviewedConcepts']
		};

		const response = await generateAIResponseSafe(
			projectData.apiKey || '',
			prompt,
			'You are a precise narrative consistency assistant.',
			schema
		);

		if (response?.error) {
			showToast(response.error);
			isReviewingConcepts = false;
			return;
		}

		if (response && Array.isArray(response.reviewedConcepts)) {
			const nextConceptsText = response.reviewedConcepts
				.map((concept) => {
					let text = `# ${concept.name}\n${concept.description}`;
					if (concept.category) text += ` #${concept.category.replace(/\s+/g, '_')}`;
					if (concept.aliases && concept.aliases.length > 0) {
						text += ` ${concept.aliases.map((alias) => (alias.includes(' ') ? `@[${alias}]` : `@${alias}`)).join(' ')}`;
					}
					return text;
				})
				.join('\n\n');

			const snapshot = {
				id: generateId(),
				timestamp: Date.now(),
				text: nextConceptsText,
				changes: { added: [], edited: [], deleted: [] }
			};

			projectData = {
				...projectData,
				conceptsText: nextConceptsText,
				concepts: parseConceptsText(nextConceptsText),
				conceptVersions: [snapshot, ...(projectData.conceptVersions || [])]
			};
			viewingConceptVersion = null;
			conceptFilter = '';
		}
		isReviewingConcepts = false;
	}

	async function handleAIGeneration(event) {
		const blockId = event.detail.id;
		let reqMode = event.detail.type || 'story-shortcut';
		const count = event.detail.count || 3;
		if (generatingState.ids.length > 0) return;

		const sysPrompt = [
			'You are a professional fiction writing assistant.',
			projectData.guides.overall ? `Overall Guide:\n${projectData.guides.overall}` : '',
			projectData.guides.chapter ? `Chapter Guide:\n${projectData.guides.chapter}` : ''
		]
			.filter(Boolean)
			.join('\n\n');

		let blocks = { ...projectData.blocks };
		const sourceBlock = blocks[blockId];
		if (!sourceBlock) return;
		const currentParentId = findParent(blockId, blocks)?.id || null;
		let targetBlockIds = [];
		let generationType = 'both';
		let promptContextPath = [];
		let promptTargetOutline = '';
		let textToRewrite = '';

		if (reqMode === 'rewrite-outline' || reqMode === 'rewrite-story') {
			targetBlockIds = [blockId];
			generationType = reqMode;
			promptContextPath = getPathTo(blockId, blocks).slice(0, -1);
			textToRewrite =
				reqMode === 'rewrite-outline' ? sourceBlock.outlineText : sourceBlock.storyText;
		} else if (reqMode === 'regenerate-outline' || reqMode === 'regenerate-story') {
			if (!currentParentId) {
				showToast('Cannot branch the root block.');
				return;
			}
			const newBlock = createNewBlock(
				reqMode === 'regenerate-story' ? sourceBlock.outlineText : '',
				''
			);
			blocks[newBlock.id] = newBlock;
			blocks[currentParentId] = {
				...blocks[currentParentId],
				childrenIds: [...blocks[currentParentId].childrenIds, newBlock.id],
				activeChildId: newBlock.id
			};
			targetBlockIds = [newBlock.id];
			generationType = reqMode === 'regenerate-outline' ? 'outline' : 'story';
			promptTargetOutline = reqMode === 'regenerate-story' ? sourceBlock.outlineText : '';
			promptContextPath = getPathTo(currentParentId, blocks);
		} else if (reqMode === 'multiple-outlines') {
			generationType = 'multiple-outlines';
			let firstTargetId = sourceBlock.id;
			if (sourceBlock.outlineText || sourceBlock.storyText) {
				const newBlock = createNewBlock('', '');
				newBlock.childrenIds = [...sourceBlock.childrenIds];
				newBlock.activeChildId = sourceBlock.activeChildId;
				blocks[newBlock.id] = newBlock;
				if (currentParentId) {
					blocks[currentParentId] = {
						...blocks[currentParentId],
						childrenIds: [...blocks[currentParentId].childrenIds, newBlock.id],
						activeChildId: newBlock.id
					};
					firstTargetId = newBlock.id;
				}
			}
			targetBlockIds = [firstTargetId];
			let chainParent = firstTargetId;
			for (let i = 1; i < count; i += 1) {
				const nextBlock = createNewBlock('', '');
				nextBlock.childrenIds = [...blocks[chainParent].childrenIds];
				nextBlock.activeChildId = blocks[chainParent].activeChildId;
				blocks[nextBlock.id] = nextBlock;
				blocks[chainParent] = {
					...blocks[chainParent],
					childrenIds: [nextBlock.id],
					activeChildId: nextBlock.id
				};
				chainParent = nextBlock.id;
				targetBlockIds.push(nextBlock.id);
			}
			promptContextPath = currentParentId ? getPathTo(currentParentId, blocks) : [];
		} else {
			const hasOutline = !!sourceBlock.outlineText?.trim();
			const hasStory = !!sourceBlock.storyText?.trim();
			if (reqMode === 'outline-shortcut') {
				if (!hasOutline) {
					targetBlockIds = [sourceBlock.id];
					generationType = 'outline';
					promptContextPath = currentParentId ? getPathTo(currentParentId, blocks) : [];
				} else {
					const newBlock = createNewBlock('', '');
					newBlock.childrenIds = [...sourceBlock.childrenIds];
					newBlock.activeChildId = sourceBlock.activeChildId;
					blocks[newBlock.id] = newBlock;
					if (currentParentId) {
						blocks[currentParentId] = {
							...blocks[currentParentId],
							childrenIds: [...blocks[currentParentId].childrenIds, newBlock.id],
							activeChildId: newBlock.id
						};
						targetBlockIds = [newBlock.id];
					} else {
						targetBlockIds = [sourceBlock.id];
					}
					generationType = 'outline';
					promptContextPath = currentParentId ? getPathTo(currentParentId, blocks) : [];
				}
			} else {
				if (!hasStory) {
					targetBlockIds = [sourceBlock.id];
					generationType = hasOutline ? 'story' : 'both';
					promptTargetOutline = hasOutline ? sourceBlock.outlineText : '';
					promptContextPath = currentParentId ? getPathTo(currentParentId, blocks) : [];
				} else {
					const newBlock = createNewBlock(sourceBlock.outlineText || '', '');
					newBlock.childrenIds = [...sourceBlock.childrenIds];
					newBlock.activeChildId = sourceBlock.activeChildId;
					blocks[newBlock.id] = newBlock;
					if (currentParentId) {
						blocks[currentParentId] = {
							...blocks[currentParentId],
							childrenIds: [...blocks[currentParentId].childrenIds, newBlock.id],
							activeChildId: newBlock.id
						};
						targetBlockIds = [newBlock.id];
					} else {
						targetBlockIds = [sourceBlock.id];
					}
					generationType = hasOutline ? 'story' : 'both';
					promptTargetOutline = hasOutline ? sourceBlock.outlineText : '';
					promptContextPath = currentParentId ? getPathTo(currentParentId, blocks) : [];
				}
			}
		}

		generatingState = { ids: targetBlockIds, type: generationType };
		projectData = { ...projectData, blocks };

		const contextText = promptContextPath
			.slice(-10)
			.map(
				(block) => `Outline: ${block.outlineText || 'None'}\nStory: ${block.storyText || 'None'}`
			)
			.join('\n\n---\n\n');

		let prompt = '';
		let schema = {};
		if (generationType === 'rewrite-outline') {
			prompt = `Rewrite outline beat.\nContext:\n${contextText}\n\nBeat:\n${textToRewrite}`;
			schema = {
				type: 'OBJECT',
				properties: { outlineBeat: { type: 'STRING' }, newConcepts: CONCEPTS_SCHEMA },
				required: ['outlineBeat', 'newConcepts']
			};
		} else if (generationType === 'rewrite-story') {
			prompt = `Rewrite story paragraph.\nContext:\n${contextText}\n\nParagraph:\n${textToRewrite}`;
			schema = {
				type: 'OBJECT',
				properties: { text: { type: 'STRING' }, newConcepts: CONCEPTS_SCHEMA },
				required: ['text', 'newConcepts']
			};
		} else if (generationType === 'story') {
			prompt = `Write story text for target outline beat.\nContext:\n${contextText}\n\nTarget Beat:\n${promptTargetOutline}`;
			schema = {
				type: 'OBJECT',
				properties: { text: { type: 'STRING' }, newConcepts: CONCEPTS_SCHEMA },
				required: ['text', 'newConcepts']
			};
		} else if (generationType === 'both') {
			prompt = `Write next block outline and story.\nContext:\n${contextText}`;
			schema = {
				type: 'OBJECT',
				properties: {
					outlineBeat: { type: 'STRING' },
					text: { type: 'STRING' },
					newConcepts: CONCEPTS_SCHEMA
				},
				required: ['outlineBeat', 'text', 'newConcepts']
			};
		} else if (generationType === 'outline') {
			prompt = `Write next outline beat.\nContext:\n${contextText}`;
			schema = {
				type: 'OBJECT',
				properties: { outlineBeat: { type: 'STRING' }, newConcepts: CONCEPTS_SCHEMA },
				required: ['outlineBeat', 'newConcepts']
			};
		} else if (generationType === 'multiple-outlines') {
			prompt = `Generate next ${targetBlockIds.length} outline beats.\nContext:\n${contextText}`;
			schema = {
				type: 'OBJECT',
				properties: {
					outlineBeats: { type: 'ARRAY', items: { type: 'STRING' } },
					newConcepts: CONCEPTS_SCHEMA
				},
				required: ['outlineBeats', 'newConcepts']
			};
		}

		prompt += getRelevantConceptsPrompt(contextText, projectData.concepts);
		const response = await generateAIResponseSafe(
			projectData.apiKey || '',
			prompt,
			sysPrompt,
			schema
		);
		if (response?.error) {
			showToast(response.error);
			generatingState = { ids: [], type: null };
			return;
		}

		projectData = ((prev) => {
			const nextBlocks = { ...prev.blocks };
			if (generationType === 'rewrite-outline') {
				nextBlocks[targetBlockIds[0]] = {
					...nextBlocks[targetBlockIds[0]],
					outlineText: response.outlineBeat || ''
				};
			} else if (generationType === 'rewrite-story' || generationType === 'story') {
				nextBlocks[targetBlockIds[0]] = {
					...nextBlocks[targetBlockIds[0]],
					storyText: response.text || ''
				};
			} else if (generationType === 'both') {
				nextBlocks[targetBlockIds[0]] = {
					...nextBlocks[targetBlockIds[0]],
					outlineText: response.outlineBeat || '',
					storyText: response.text || ''
				};
			} else if (generationType === 'outline') {
				nextBlocks[targetBlockIds[0]] = {
					...nextBlocks[targetBlockIds[0]],
					outlineText: response.outlineBeat || ''
				};
			} else if (generationType === 'multiple-outlines') {
				targetBlockIds.forEach((id, index) => {
					nextBlocks[id] = {
						...nextBlocks[id],
						outlineText: response.outlineBeats?.[index] || ''
					};
				});
			}

			let conceptsText = prev.conceptsText || '';
			let concepts = { ...prev.concepts };
			let conceptVersions = [...(prev.conceptVersions || [])];
			const addedNames = [];
			if (Array.isArray(response.newConcepts)) {
				for (const concept of response.newConcepts) {
					if (!concept?.name) continue;
					const conceptId = concept.name.toLowerCase().trim();
					const exists = Object.values(concepts).some(
						(existing) =>
							existing.name.toLowerCase() === conceptId ||
							existing.aliases?.some((alias) => alias.toLowerCase() === conceptId)
					);
					if (exists) continue;
					addedNames.push(concept.name);
					let append = `\n\n# ${concept.name}\n${concept.description || ''}`;
					if (concept.category) append += ` #${concept.category.replace(/\s+/g, '_')}`;
					conceptsText += append;
				}
			}
			if (addedNames.length > 0) {
				conceptsText = conceptsText.trimStart();
				concepts = parseConceptsText(conceptsText);
				const snapshot = {
					id: generateId(),
					timestamp: Date.now(),
					text: conceptsText,
					changes: { added: addedNames, edited: [], deleted: [] }
				};
				conceptVersions = [snapshot, ...conceptVersions];
			}

			return {
				...prev,
				blocks: nextBlocks,
				...(addedNames.length > 0 ? { conceptsText, concepts, conceptVersions } : {})
			};
		})(projectData);

		generatingState = { ids: [], type: null };
	}

	function handleConceptClick(event) {
		const conceptId = event?.detail?.id;
		if (!conceptId) return;
		const concept = projectData.concepts[conceptId];
		if (!concept) return;
		conceptFilter = concept.name;
		activeTab = 'concepts';
		if (!isPanelOpen) isPanelOpen = true;
	}

	function exportData() {
		triggerExport(projectData);
	}

	function importData(event) {
		const file = event.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = (loadEvent) => {
			try {
				const parsed = normalizeImportedProject(JSON.parse(loadEvent.target.result));
				if (!parsed) {
					showToast('Invalid project file.');
					return;
				}
				projectData = parsed;
				timeRange = parsed.timelineOrder.length > 0 ? [0, parsed.timelineOrder.length - 1] : [0, 0];
			} catch {
				showToast('Error parsing JSON file.');
			}
		};
		reader.readAsText(file);
	}

	function handleTimelineReorder(event) {
		const { sourceIndex, targetIndex } = event.detail;
		const order = [...projectData.timelineOrder];
		const [moved] = order.splice(sourceIndex, 1);
		order.splice(targetIndex, 0, moved);
		projectData = { ...projectData, timelineOrder: order };
	}
</script>

<svelte:head>
	<title>{projectData.title || 'Story Writer'}</title>
</svelte:head>

<div class="fixed inset-0 flex overflow-hidden bg-[#fafafa] font-sans text-slate-800">
	<Toast message={toast} onClose={() => (toast = null)} />

	<div
		class="relative z-10 flex h-full min-w-0 flex-1 flex-col bg-white shadow-[0_0_40px_rgba(0,0,0,0.03)]"
	>
		<header
			class="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 md:px-6"
		>
			<div class="flex min-w-[250px] flex-1 items-center gap-4">
				<div class="shrink-0 rounded-md border border-slate-200 bg-slate-100 p-0.5">
					<button
						type="button"
						onclick={() => (mainView = 'story')}
						class={`rounded-sm px-2 py-1.5 text-[13px] font-medium transition-colors md:px-3 md:text-sm ${mainView === 'story' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
						>Story</button
					>
					<button
						type="button"
						onclick={() => (mainView = 'graph')}
						class={`rounded-sm px-2 py-1.5 text-[13px] font-medium transition-colors md:px-3 md:text-sm ${mainView === 'graph' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
						>Map</button
					>
				</div>
				<input
					type="text"
					class="w-full truncate border-none bg-transparent text-[16px] font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-0 md:text-lg"
					value={projectData.title}
					oninput={(event) => (projectData = { ...projectData, title: event.currentTarget.value })}
					placeholder="Story Title"
				/>
			</div>

			<div class="flex shrink-0 items-center space-x-1 text-slate-500 md:space-x-2">
				{#if mainView === 'story'}
					<button
						type="button"
						onclick={() => (showOutlines = !showOutlines)}
						class="rounded-md p-1.5 transition-colors hover:bg-slate-100 md:p-2"
					>
						{showOutlines ? 'Dual Pane' : 'Story Only'}
					</button>
				{/if}
				<div class="mx-1 h-4 w-px bg-slate-300 md:mx-2"></div>
				<label class="cursor-pointer rounded-md p-1.5 transition-colors hover:bg-slate-100 md:p-2">
					Import<input type="file" accept=".json" class="hidden" onchange={importData} />
				</label>
				<button
					type="button"
					onclick={exportData}
					class="rounded-md p-1.5 transition-colors hover:bg-slate-100 md:p-2">Export</button
				>
				<button
					type="button"
					onclick={() => (isPanelOpen = !isPanelOpen)}
					class={`rounded-md p-1.5 transition-colors hover:bg-slate-100 md:p-2 ${isPanelOpen ? 'text-blue-600' : ''}`}
				>
					{isPanelOpen ? 'Close Panel' : 'Open Panel'}
				</button>
			</div>
		</header>

		{#if mainView === 'story'}
			<div
				class="scrollbar-none relative flex-1 snap-x snap-mandatory overflow-auto"
				style="scrollbar-width: none; -ms-overflow-style: none;"
			>
				<div
					class={`mx-auto flex min-h-full flex-col pt-8 transition-all duration-300 md:pt-12 ${showOutlines ? 'w-[185vw] max-w-5xl md:w-full' : 'w-full max-w-5xl'}`}
				>
					<DualColumnEditor
						{activePath}
						{showOutlines}
						{generatingState}
						{visibleBlockIds}
						concepts={projectData.concepts}
						on:blocksUpdate={updateBlocksFromEditor}
						on:aiRequest={handleAIGeneration}
						on:appendBlock={handleAppendNewBlock}
					/>
				</div>
			</div>
		{:else}
			<PhysicsGraph
				concepts={projectData.concepts}
				blocks={projectData.blocks}
				on:conceptClick={handleConceptClick}
			/>
		{/if}

		<TimelineSlider
			events={projectData.timelineOrder}
			range={timeRange}
			on:rangeChange={(event) => (timeRange = event.detail.range)}
			on:reorder={handleTimelineReorder}
		/>
	</div>

	{#if isPanelOpen}
		<div
			class="absolute top-14 right-0 bottom-0 z-30 flex w-80 shrink-0 flex-col border-l border-slate-200 bg-[#fafafa] shadow-2xl transition-transform md:relative md:top-0 md:shadow-none"
		>
			<div class="flex shrink-0 border-b border-slate-200 bg-slate-100">
				<TabButton
					active={activeTab === 'concepts'}
					label="Concepts"
					on:click={() => (activeTab = 'concepts')}
				/>
				<TabButton
					active={activeTab === 'guides'}
					label="Guides"
					on:click={() => (activeTab = 'guides')}
				/>
			</div>

			{#if activeTab === 'concepts'}
				<div class="group/editor relative flex min-h-0 flex-1 flex-col bg-[#fafafa]">
					<div
						class="sticky top-0 z-40 flex shrink-0 items-center gap-2 border-b border-slate-200 bg-[#fafafa] p-3"
					>
						<select
							class="max-w-[125px] cursor-pointer truncate rounded-md border border-slate-200 bg-white p-1.5 text-sm text-slate-700 shadow-sm outline-none"
							value={viewingConceptVersion || 'latest'}
							onchange={(event) =>
								(viewingConceptVersion =
									event.currentTarget.value === 'latest' ? null : event.currentTarget.value)}
						>
							<option value="latest">Latest Draft</option>
							{#each projectData.conceptVersions || [] as version, index (version.id)}
								<option value={version.id}
									>Review {(projectData.conceptVersions || []).length - index}</option
								>
							{/each}
						</select>

						<div class="relative flex-1">
							<input
								type="text"
								placeholder="Filter..."
								value={conceptFilter}
								oninput={(event) => (conceptFilter = event.currentTarget.value)}
								class="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-7 pl-2 text-[13px] shadow-sm outline-none"
							/>
							{#if conceptFilter}
								<button
									type="button"
									class="absolute top-2 right-2 text-slate-400"
									onclick={() => (conceptFilter = '')}>x</button
								>
							{/if}
						</div>

						<button
							type="button"
							onclick={handleReviewConcepts}
							disabled={isReviewingConcepts || !!viewingConceptVersion || isTimeRangeActive}
							class="rounded-md border border-blue-100 bg-blue-50 p-1.5 text-blue-600 shadow-sm hover:bg-blue-100 disabled:opacity-40"
						>
							{isReviewingConcepts ? '...' : 'Review'}
						</button>
					</div>

					{#if viewingConceptVersion || isTimeRangeActive}
						<div class="shrink-0 border-b border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
							<div class="font-medium">
								{isTimeRangeActive
									? 'Viewing Time Range (Read-Only)'
									: 'Viewing Past Review (Read-Only)'}
							</div>
							{#if isTimeRangeActive}<div class="text-xs opacity-75">
									Clear timeline filter below to edit concepts.
								</div>{/if}
						</div>
					{/if}

					<div class="relative flex-1 overflow-y-auto">
						<div class="relative min-h-full w-full">
							<div
								class="pointer-events-none absolute inset-0 z-0 p-4 pb-32 font-sans text-[16px] leading-relaxed break-words whitespace-pre-wrap md:text-[15px]"
								style={`height: ${conceptsTextareaHeight}px;`}
							>
								{@html conceptsHighlightHtml}
							</div>
							<textarea
								bind:this={conceptsTextareaRef}
								value={visibleConceptsText}
								oninput={handleConceptsChange}
								readonly={!!viewingConceptVersion || isTimeRangeActive}
								class={`relative z-10 min-h-full w-full resize-none overflow-hidden border-none bg-transparent p-4 pb-32 font-sans text-[16px] leading-relaxed text-transparent outline-none selection:bg-blue-200/50 md:text-[15px] ${viewingConceptVersion || isTimeRangeActive ? 'caret-transparent' : 'caret-black'}`}
								style={`height: ${conceptsTextareaHeight}px;`}
								spellcheck={false}
								placeholder="# Concept Name&#10;Description..."
							></textarea>

							{#if !viewingConceptVersion && !isTimeRangeActive}
								<div
									class="absolute right-4 bottom-4 z-20 opacity-0 transition-opacity group-hover/editor:opacity-100"
								>
									<button
										type="button"
										onclick={handleAddConcept}
										class="rounded-full bg-blue-600 p-3 text-white shadow-lg hover:bg-blue-700"
										>+</button
									>
								</div>
							{/if}
						</div>
					</div>
				</div>
			{:else}
				<div class="flex-1 space-y-6 overflow-y-auto bg-[#fafafa] p-4">
					<div>
						<h3 class="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
							API Configuration
						</h3>
						<input
							type="password"
							placeholder="Paste Gemini API Key here..."
							class="w-full rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm outline-none focus:border-blue-300"
							value={projectData.apiKey || ''}
							oninput={(event) =>
								(projectData = { ...projectData, apiKey: event.currentTarget.value })}
						/>
						<p class="mt-1 text-xs text-slate-500">Your key is stored in browser local storage.</p>
					</div>
					<div>
						<h3 class="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
							Overall Guide
						</h3>
						<textarea
							class="min-h-[120px] w-full rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm outline-none focus:border-blue-300"
							value={projectData.guides.overall}
							oninput={(event) =>
								(projectData = {
									...projectData,
									guides: { ...projectData.guides, overall: event.currentTarget.value }
								})}
						></textarea>
					</div>
					<div>
						<h3 class="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
							Chapter Guide
						</h3>
						<textarea
							class="min-h-[120px] w-full rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm outline-none focus:border-blue-300"
							value={projectData.guides.chapter}
							oninput={(event) =>
								(projectData = {
									...projectData,
									guides: { ...projectData.guides, chapter: event.currentTarget.value }
								})}
						></textarea>
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
