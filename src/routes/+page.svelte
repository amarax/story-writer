<script>
	// @ts-nocheck
	import { onMount } from 'svelte';
	import DualColumnEditor from '$lib/story/components/DualColumnEditor.svelte';
	import PhysicsGraph from '$lib/story/components/PhysicsGraph.svelte';
	import TimelineSlider from '$lib/story/components/TimelineSlider.svelte';
	import TabButton from '$lib/story/components/TabButton.svelte';
	import ConceptsPanel from '$lib/story/components/ConceptsPanel.svelte';
	import Toast from '$lib/story/components/Toast.svelte';
	import {
		DEFAULT_STATE,
		CONCEPTS_SCHEMA,
		GENERATING_DEFAULT
	} from '$lib/story/constants/state.js';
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
	let showOutlines = $state(true);
	let isPanelOpen = $state(true);
	let timeRange = $state([0, 0]);
	let toast = $state(null);
	let selectedConceptName = $state('');
	let selectedConceptToken = $state(0);

	let activePath = $derived(getActivePath(projectData.blocks, projectData.rootId));
	let fullStoryText = $derived(
		activePath
			.map((b) => b.storyText)
			.filter(Boolean)
			.join('\n\n')
	);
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

	function showToast(message) {
		toast = message;
		setTimeout(() => {
			if (toast === message) toast = null;
		}, 4000);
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
		const nextOrder = extractTimelineOrder(
			activePath,
			projectData.conceptsText,
			projectData.timelineOrder
		);
		const hasOrderChanged =
			nextOrder.length !== projectData.timelineOrder.length ||
			nextOrder.some((label, index) => label !== projectData.timelineOrder[index]);
		if (hasOrderChanged) {
			projectData = { ...projectData, timelineOrder: nextOrder };
			timeRange = [timeRange[0], Math.max(0, nextOrder.length - 1)];
		}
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

	function handleConceptClick(event) {
		const conceptId = event?.detail?.id;
		if (!conceptId) return;
		const concept = projectData.concepts[conceptId];
		if (!concept) return;
		selectedConceptName = concept.name;
		selectedConceptToken += 1;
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
				   <ConceptsPanel
					   projectData={projectData}
					   isTimeRangeActive={isTimeRangeActive}
					   fullStoryText={fullStoryText}
					   selectedConceptName={selectedConceptName}
					   selectedConceptToken={selectedConceptToken}
					   on:projectDataUpdate={(event) => (projectData = event.detail)}
					   on:toast={(event) => showToast(event.detail)}
				   />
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
