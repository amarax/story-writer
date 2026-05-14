<script>
	import { onMount } from 'svelte';
	import { generateId } from '$lib/story/id.js';
	import { createEventDispatcher } from 'svelte';

	/** @typedef {{ id: string, outlineText?: string, storyText?: string }} ActiveBlock */
	/** @typedef {{ name?: string, aliases?: string[] }} Concept */
	/** @typedef {Record<string, Concept>} ConceptsDict */

	let {
		activePath = [],
		showOutlines = true,
		generatingState = { ids: [], type: null },
		visibleBlockIds = new Set(),
		concepts = {}
	} = $props();

	const dispatch = createEventDispatcher();
	/** @type {HTMLDivElement | undefined} */
	let outlineRef = $state();
	/** @type {HTMLDivElement | undefined} */
	let outlineOverlayRef = $state();
	/** @type {HTMLDivElement | undefined} */
	let storyRef = $state();
	let isInternalUpdate = false;
	let prevPathKey = '';
	/** @type {string[]} */
	let prevIds = [];
	let isSyncing = false;
	/** @type {ResizeObserver | undefined} */
	let resizeObserver;

	function syncHeights() {
		if (!outlineRef || !storyRef) return;
		const outlineNodes = /** @type {HTMLElement[]} */ (Array.from(outlineRef.children));
		const storyNodes = /** @type {HTMLElement[]} */ (Array.from(storyRef.children));
		const overlayNodes = outlineOverlayRef ? /** @type {HTMLElement[]} */ (Array.from(outlineOverlayRef.children)) : [];

		for (const node of outlineNodes) {
			node.style.minHeight = '0px';
			node.style.height = 'auto';
		}
		for (const node of storyNodes) {
			node.style.minHeight = '0px';
			node.style.height = 'auto';
		}
		for (const node of overlayNodes) {
			node.style.minHeight = '0px';
			node.style.height = 'auto';
		}

		for (let i = 0; i < outlineNodes.length; i += 1) {
			const outlineNode = outlineNodes[i];
			const storyNode = storyNodes[i];
			const overlayNode = overlayNodes[i];
			const id = outlineNode.getAttribute('data-id');
			if (!id || !visibleBlockIds.has(id)) continue;
			const height = Math.max(outlineNode.offsetHeight, storyNode ? storyNode.offsetHeight : 0);
			outlineNode.style.minHeight = `${height}px`;
			if (storyNode) storyNode.style.minHeight = `${height}px`;
			if (overlayNode) overlayNode.style.minHeight = `${height}px`;
		}
	}

	/**
	 * @param {HTMLElement | null | undefined} container
	 * @param {ActiveBlock[]} blocks
	 * @param {'outlineText' | 'storyText'} field
	 */
	function renderToDOM(container, blocks, field) {
		if (!container) return;
		container.innerHTML = '';
		for (const block of blocks) {
			const div = document.createElement('div');
			div.setAttribute('data-id', block.id);
			div.className = `editor-block ${visibleBlockIds.has(block.id) ? '' : '!hidden'}`;
			div.innerHTML = block[field] ? block[field].replace(/\n/g, '<br>') : '<br>';
			container.appendChild(div);
		}
	}

	$effect(() => {
		const pathKey = JSON.stringify(activePath.map((b) => ({ id: b.id, outlineText: b.outlineText, storyText: b.storyText })));
		if (isInternalUpdate) {
			isInternalUpdate = false;
			prevPathKey = pathKey;
			return;
		}
		if (pathKey === prevPathKey) return;
		prevPathKey = pathKey;

		renderToDOM(outlineRef, activePath, 'outlineText');
		renderToDOM(storyRef, activePath, 'storyText');
		prevIds = activePath.map((b) => b.id);
		requestAnimationFrame(syncHeights);
	});

	onMount(() => {
		resizeObserver = new ResizeObserver(() => requestAnimationFrame(syncHeights));
		if (outlineRef) resizeObserver.observe(outlineRef);
		if (storyRef) resizeObserver.observe(storyRef);
		return () => resizeObserver?.disconnect();
	});

	/** @param {HTMLElement | null | undefined} element */
	function extractText(element) {
		if (!element || element.innerHTML === '<br>' || element.innerHTML === '<br/>') return '';
		const text = element.innerText;
		if (text === '\n') return '';
		return text.replace(/\n$/, '');
	}

	/** @param {boolean} isOutlineDriving */
	function handleInput(isOutlineDriving) {
		if (isSyncing) return;
		isSyncing = true;

		const driverRef = isOutlineDriving ? outlineRef : storyRef;
		const followerRef = isOutlineDriving ? storyRef : outlineRef;
		if (!driverRef || !followerRef) {
			isSyncing = false;
			return;
		}

		if (driverRef.children.length === 0) {
			const newId = generateId();
			driverRef.innerHTML = `<div data-id="${newId}" class="editor-block"><br></div>`;
			followerRef.innerHTML = `<div data-id="${newId}" class="editor-block"><br></div>`;
			prevIds = [newId];
			isSyncing = false;
			isInternalUpdate = true;
			dispatch('blocksUpdate', { blocks: [{ id: newId, outline: '', story: '' }] });
			requestAnimationFrame(syncHeights);
			return;
		}

		const driverNodes = Array.from(driverRef.children);
		/** @type {string[]} */
		const newIds = [];

		for (let index = 0; index < driverNodes.length; index += 1) {
			const node = driverNodes[index];
			let id = node.getAttribute('data-id');
			if (!id || newIds.includes(id)) {
				id = generateId();
				node.setAttribute('data-id', id);
				const newFollowerNode = document.createElement('div');
				newFollowerNode.setAttribute('data-id', id);
				newFollowerNode.className = 'editor-block';
				newFollowerNode.innerHTML = '<br>';
				if (index === 0) followerRef.prepend(newFollowerNode);
				else if (index < followerRef.children.length) {
					followerRef.insertBefore(newFollowerNode, followerRef.children[index]);
				} else {
					followerRef.appendChild(newFollowerNode);
				}
			}
			newIds.push(id);
		}

		const missingIds = prevIds.filter((id) => !newIds.includes(id));
		for (const id of missingIds) {
			const nodeToRemove = followerRef.querySelector(`[data-id="${id}"]`);
			if (!nodeToRemove) continue;
			const prevSibling = nodeToRemove.previousElementSibling;
			if (prevSibling) {
				let content = nodeToRemove.innerHTML;
				if (content !== '<br>' && content !== '') {
					if (prevSibling.innerHTML.endsWith('<br>')) prevSibling.innerHTML = prevSibling.innerHTML.slice(0, -4);
					prevSibling.innerHTML += `&nbsp;${content}`;
				}
			}
			nodeToRemove.remove();
		}

		prevIds = newIds;
		isSyncing = false;
		requestAnimationFrame(syncHeights);

		if (!outlineRef || !storyRef) return;
		const outlineEl = outlineRef;
		const storyEl = storyRef;
		const outlineNodes = /** @type {HTMLElement[]} */ (Array.from(outlineEl.children));

		isInternalUpdate = true;
		const blockPayload = outlineNodes.map((node) => {
			const id = node.getAttribute('data-id');
			const storyNode = /** @type {HTMLElement | null} */ (storyEl.querySelector(`[data-id="${id}"]`));
			return { id, outline: extractText(node), story: extractText(storyNode) };
		});
		dispatch('blocksUpdate', { blocks: blockPayload });
	}

	/** @param {KeyboardEvent} event */
	function handleKeyDown(event) {
		if (event.key !== 'Enter') return;
		if (event.shiftKey) {
			event.preventDefault();
			document.execCommand('insertLineBreak');
		}
	}

	/**
	 * @param {'outline-shortcut' | 'story-shortcut'} type
	 * @param {boolean} [append=false]
	 */
	function request(type, append = false) {
		if (activePath.length === 0) return;
		dispatch('aiRequest', { id: activePath[activePath.length - 1].id, type, append });
	}

	/** @param {'outline' | 'story'} field */
	function append(field) {
		dispatch('appendBlock', { field });
	}

	/** @param {string} value */
	function escapeHtml(value) {
		return value
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;');
	}

	/** @param {string} value */
	function escapeRegExp(value) {
		return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	}

	/**
	 * @param {string} text
	 * @param {ConceptsDict} conceptsDict
	 */
	function renderOutlineHighlightHtml(text, conceptsDict) {
		if (!text) return '<br>';
		/** @type {string[]} */
		const phrases = [];
		for (const concept of Object.values(conceptsDict || {})) {
			if (concept.name && concept.name.trim().length > 2) {
				phrases.push(concept.name.trim());
			}
			for (const alias of concept.aliases || []) {
				if (alias && alias.trim().length > 2) phrases.push(alias.trim());
			}
		}
		phrases.sort((a, b) => b.length - a.length);
		const refPattern = phrases.length > 0 ? `|(\\b(?:${phrases.map((p) => escapeRegExp(p)).join('|')})\\b)` : '';
		const combinedRegex = new RegExp(`(^\\s*~\\s+.*)${refPattern}`, 'gmi');
		const parts = text.split(combinedRegex).filter((part) => part !== undefined && part !== '');
		const html = parts
			.map((part) => {
				if (/^\s*~\s+/.test(part)) {
					const match = part.match(/^(\s*~)(\s+)(.*)$/);
					if (!match) return `<span>${escapeHtml(part)}</span>`;
					return `<span><span class="text-emerald-500 opacity-50">${escapeHtml(match[1])}</span><span>${escapeHtml(match[2])}</span><span class="text-emerald-600">${escapeHtml(match[3])}</span></span>`;
				}
				const isRef = phrases.some((phrase) => phrase.toLowerCase() === part.toLowerCase());
				if (isRef) {
					return `<span class="text-blue-600 underline decoration-blue-200 underline-offset-4">${escapeHtml(part)}</span>`;
				}
				return `<span>${escapeHtml(part)}</span>`;
			})
			.join('');
		return html.replace(/\n/g, '<br>');
	}
</script>

<div class={`relative grid w-full flex-1 content-start pb-64 ${showOutlines ? 'grid-cols-[85vw_100vw] md:grid-cols-[minmax(250px,1fr)_2fr]' : 'grid-cols-[100vw] md:grid-cols-1'}`}>
	<style>
		.editor-block {
			padding: 1rem 1.5rem;
			min-height: 2em;
			outline: none;
			word-break: break-word;
		}

		@media (min-width: 768px) {
			.editor-block {
				padding: 0.5rem 3rem;
			}
		}
	</style>

	{#if showOutlines}
		{@const textClass = "whitespace-pre-wrap font-sans text-[16px] leading-relaxed md:text-sm"}
		<div class="pointer-events-none absolute bottom-0 top-0 z-0 hidden w-px bg-slate-200 md:block" style="left: max(250px, 33.333333%)"></div>

		<div class="relative col-start-1 row-start-1 border-r border-slate-100 md:border-transparent">
			<div bind:this={outlineOverlayRef} class="{textClass} pointer-events-none absolute inset-0 z-10">
				{#each activePath as block (block.id)}
					<div data-id={block.id} class={`editor-block ${visibleBlockIds.has(block.id) ? '' : '!hidden'} text-slate-600`}>
						{@html renderOutlineHighlightHtml(block.outlineText || '', concepts)}
					</div>
				{/each}
			</div>
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				bind:this={outlineRef}
				contenteditable
				data-col="outline"
				oninput={() => handleInput(true)}
				onkeydown={handleKeyDown}
				class="{textClass} relative z-0 outline-none text-transparent caret-slate-700 selection:bg-blue-200/50"
			></div>
		</div>
	{/if}

	<div class={`${showOutlines ? 'col-start-2' : 'col-start-1'} row-start-1`}>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={storyRef}
			contenteditable
			data-col="story"
			oninput={() => handleInput(false)}
			onkeydown={handleKeyDown}
			class="outline-none whitespace-pre-wrap font-serif text-[17px] leading-relaxed text-slate-900 selection:bg-blue-200/50 md:text-lg"
		></div>
	</div>

	<div class="pointer-events-auto absolute bottom-20 right-4 z-30 flex gap-2 rounded bg-white/90 p-2 shadow">
		{#if showOutlines}
			<button type="button" class="rounded bg-purple-50 px-2 py-1 text-xs font-medium text-purple-700" onclick={() => request('outline-shortcut')}>Gen Outline</button>
		{/if}
		<button type="button" class="rounded bg-purple-50 px-2 py-1 text-xs font-medium text-purple-700" onclick={() => request('story-shortcut')}>Gen Story</button>
		<button type="button" class="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700" onclick={() => append('story')}>Add Block</button>
	</div>

	{#if generatingState.ids.length > 0}
		<div class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-white/45 text-sm font-medium text-slate-700 backdrop-blur-[1px]">
			Generating...
		</div>
	{/if}
</div>
