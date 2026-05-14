<script>
	// @ts-nocheck
	import { createEventDispatcher } from 'svelte';
	import { parseConceptsText } from '$lib/story/concepts.js';
	import { generateAIResponseSafe } from '$lib/story/services/aiService.js';
	import { generateId } from '$lib/story/id.js';

	const {
		projectData,
		isTimeRangeActive,
		filteredConceptsText,
		fullStoryText,
		selectedConceptName,
		selectedConceptToken
	} = $props();

	const dispatch = createEventDispatcher();
	/** @type {HTMLTextAreaElement | undefined} */
	let localTextareaRef;
	/** @type {HTMLDivElement | undefined} */
	let localHighlightRef;
	let conceptsTextareaHeight = $state(300);
	let conceptFilter = $state('');
	let hiddenConceptsText = $state('');
	let visibleConceptsText = $state('');
	let viewingConceptVersion = $state(null);
	let isReviewingConcepts = $state(false);
	let isUserTypingConcept = $state(false);
	let detailedConcepts = $state([]);

	let conceptsHighlightHtml = $derived(
		renderConceptsHighlightHtml(visibleConceptsText, projectData.concepts)
	);

	$effect(() => {
		if (selectedConceptToken === undefined || selectedConceptToken === null) return;
		selectedConceptToken;
		if (selectedConceptName) {
			conceptFilter = selectedConceptName;
			viewingConceptVersion = null;
		}
	});

	$effect(() => {
		if (!isUserTypingConcept) {
			detailedConcepts = parseDetailedConcepts(projectData.conceptsText || '');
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
		if (!localTextareaRef) return;
		visibleConceptsText;
		conceptsHighlightHtml;
		localTextareaRef.style.height = '0px';
		const textareaHeight = localTextareaRef.scrollHeight;
		const highlightHeight = localHighlightRef?.scrollHeight || 0;
		conceptsTextareaHeight = Math.max(textareaHeight, highlightHeight, 300);
		localTextareaRef.style.height = `${conceptsTextareaHeight}px`;
	});

	function emitProjectData(nextProjectData) {
		dispatch('projectDataUpdate', nextProjectData);
	}

	function showToast(message) {
		dispatch('toast', message);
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

	/** @param {Event & { currentTarget: EventTarget & HTMLSelectElement }} event */
	function handleVersionChange(event) {
		viewingConceptVersion = event.currentTarget.value === 'latest' ? null : event.currentTarget.value;
	}

	function handleFilterInput(value) {
		conceptFilter = value;
		viewingConceptVersion = null;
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
		emitProjectData({
			...projectData,
			conceptsText: updatedGlobalText,
			concepts: parseConceptsText(updatedGlobalText),
			...(blocksChanged ? { blocks: newBlocks } : {})
		});

		setTimeout(() => {
			if (renames.length > 0 && localTextareaRef) {
				localTextareaRef.setSelectionRange(cursorStart, cursorEnd);
			}
			isUserTypingConcept = false;
		}, 0);
	}

	function handleAddConcept() {
		if (viewingConceptVersion || isTimeRangeActive) return;
		if (conceptFilter) conceptFilter = '';
		const nextText = `${(projectData.conceptsText || '').trimEnd()}\n\n# New Concept\n`;
		emitProjectData({
			...projectData,
			conceptsText: nextText,
			concepts: parseConceptsText(nextText)
		});
		setTimeout(() => {
			if (!localTextareaRef) return;
			localTextareaRef.focus();
			const len = localTextareaRef.value.length;
			localTextareaRef.setSelectionRange(len, len);
			localTextareaRef.parentElement?.parentElement?.scrollTo({
				top: localTextareaRef.scrollHeight,
				behavior: 'smooth'
			});
		}, 100);
	}

	async function handleReviewConcepts() {
		isReviewingConcepts = true;
		const prompt = `Review the current Concept Database against the provided Story Text.\n\nStory Text:\n${fullStoryText || '(Story is currently empty)'}\n\nCurrent Concept Database:\n${projectData.conceptsText || '(Database is currently empty)'}`;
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

			emitProjectData({
				...projectData,
				conceptsText: nextConceptsText,
				concepts: parseConceptsText(nextConceptsText),
				conceptVersions: [snapshot, ...(projectData.conceptVersions || [])]
			});
			viewingConceptVersion = null;
			conceptFilter = '';
		}
		isReviewingConcepts = false;
	}
</script>

<div class="group/editor relative flex min-h-0 flex-1 flex-col bg-[#fafafa]">
	<div
		class="sticky top-0 z-40 flex shrink-0 items-center gap-2 border-b border-slate-200 bg-[#fafafa] p-3"
	>
		   <select
			   class="max-w-[125px] cursor-pointer truncate rounded-md border border-slate-200 bg-white p-1.5 text-sm text-slate-700 shadow-sm outline-none"
			   value={viewingConceptVersion || 'latest'}
			   onchange={handleVersionChange}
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
				   oninput={(event) => handleFilterInput(event.currentTarget.value)}
				   class="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-7 pl-2 text-[13px] shadow-sm outline-none"
			   />
			{#if conceptFilter}
				   <button
					   type="button"
					   class="absolute top-2 right-2 text-slate-400"
					   onclick={() => handleFilterInput('')}>x</button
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
				bind:this={localHighlightRef}
				class="pointer-events-none absolute inset-0 z-0 p-4 pb-32 font-sans text-[16px] leading-relaxed break-words whitespace-pre-wrap md:text-[15px]"
				style={`height: ${conceptsTextareaHeight}px;`}
			>
				{@html conceptsHighlightHtml}
			</div>
			<textarea
				bind:this={localTextareaRef}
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
