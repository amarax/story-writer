<script>
	// @ts-nocheck
	import { onMount } from 'svelte';

	let theme = $state('dark');
	let leftPanelOpen = $state(true);
	let rightPanelOpen = $state(true);
	let workspaceMode = $state('story');
	let showInlineOutline = $state(true);
	let overviewOnly = $state(false);

	let storyEditorMode = $state('rich');
	let storyHtml = $state('<p>Start your story here...</p>');
	let storyMarkdown = $state('Start your story here...');

	let llmInstruction = $state('');
	let llmOutput = $state('');

	let concepts = $state([
		{
			id: crypto.randomUUID(),
			name: 'Elara Voss',
			type: 'character',
			tags: ['protagonist', 'pilot'],
			descriptionHtml: '<p>A stubborn pilot who refuses to leave anyone behind.</p>',
			descriptionMarkdown: 'A stubborn pilot who refuses to leave anyone behind.',
			relatedConceptIds: []
		},
		{
			id: crypto.randomUUID(),
			name: 'The Glass Expanse',
			type: 'location',
			tags: ['desert', 'ancient'],
			descriptionHtml: '<p>A crystalline wasteland that amplifies whispered memories.</p>',
			descriptionMarkdown: 'A crystalline wasteland that amplifies whispered memories.',
			relatedConceptIds: []
		}
	]);

	let conceptFilter = $state('');
	let tagFilter = $state('');

	let conceptFormOpen = $state(false);
	let conceptFormMode = $state('rich');
	let editingConceptId = $state(null);
	let conceptName = $state('');
	let conceptType = $state('character');
	let conceptTags = $state('');
	let conceptDescriptionHtml = $state('<p></p>');
	let conceptDescriptionMarkdown = $state('');
	let conceptRelatedIds = $state([]);

	let outlineItems = $state([
		{
			id: crypto.randomUUID(),
			title: 'Inciting Incident',
			kind: 'beat',
			visible: true,
			contentHtml: '<p>Elara receives a distress signal from an impossible source.</p>',
			contentMarkdown: 'Elara receives a distress signal from an impossible source.'
		},
		{
			id: crypto.randomUUID(),
			title: 'Crossing The Expanse',
			kind: 'event',
			visible: true,
			contentHtml: '<p>The crew enters the Glass Expanse and starts hearing old regrets.</p>',
			contentMarkdown: 'The crew enters the Glass Expanse and starts hearing old regrets.'
		}
	]);

	let newOutlineTitle = $state('');
	let newOutlineKind = $state('beat');

	const conceptTypes = ['character', 'location', 'item', 'event', 'idea', 'faction', 'custom'];
	const outlineKinds = ['beat', 'event', 'chapter', 'act', 'note'];

	onMount(() => {
		const savedTheme = localStorage.getItem('story-writer-theme');
		if (savedTheme === 'light' || savedTheme === 'dark') {
			theme = savedTheme;
		}
		applyTheme();
	});

	function applyTheme() {
		document.documentElement.classList.toggle('dark', theme === 'dark');
		localStorage.setItem('story-writer-theme', theme);
	}

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		applyTheme();
	}

	function htmlToMarkdown(html) {
		return html
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/p>/gi, '\n\n')
			.replace(/<[^>]*>/g, '')
			.replace(/&nbsp;/g, ' ')
			.trim();
	}

	function markdownToHtml(markdown) {
		const escaped = markdown
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;');
		return escaped
			.split(/\n{2,}/)
			.map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
			.join('');
	}

	function switchStoryEditorMode(nextMode) {
		if (nextMode === storyEditorMode) return;
		if (nextMode === 'markdown') {
			storyMarkdown = htmlToMarkdown(storyHtml);
		} else {
			storyHtml = markdownToHtml(storyMarkdown);
		}
		storyEditorMode = nextMode;
	}

	function syncStoryFromRichText(event) {
		storyHtml = event.currentTarget.innerHTML;
	}

	function openNewConceptForm() {
		editingConceptId = null;
		conceptName = '';
		conceptType = 'character';
		conceptTags = '';
		conceptDescriptionHtml = '<p></p>';
		conceptDescriptionMarkdown = '';
		conceptRelatedIds = [];
		conceptFormMode = 'rich';
		conceptFormOpen = true;
	}

	function openEditConceptForm(concept) {
		editingConceptId = concept.id;
		conceptName = concept.name;
		conceptType = concept.type;
		conceptTags = concept.tags.join(', ');
		conceptDescriptionHtml = concept.descriptionHtml;
		conceptDescriptionMarkdown = concept.descriptionMarkdown;
		conceptRelatedIds = [...concept.relatedConceptIds];
		conceptFormMode = 'rich';
		conceptFormOpen = true;
	}

	function toggleConceptFormMode(nextMode) {
		if (nextMode === conceptFormMode) return;
		if (nextMode === 'markdown') {
			conceptDescriptionMarkdown = htmlToMarkdown(conceptDescriptionHtml);
		} else {
			conceptDescriptionHtml = markdownToHtml(conceptDescriptionMarkdown);
		}
		conceptFormMode = nextMode;
	}

	function toggleRelatedConcept(id) {
		if (conceptRelatedIds.includes(id)) {
			conceptRelatedIds = conceptRelatedIds.filter((existingId) => existingId !== id);
			return;
		}
		conceptRelatedIds = [...conceptRelatedIds, id];
	}

	function saveConcept() {
		const cleanName = conceptName.trim();
		if (!cleanName) return;

		if (conceptFormMode === 'rich') {
			conceptDescriptionMarkdown = htmlToMarkdown(conceptDescriptionHtml);
		} else {
			conceptDescriptionHtml = markdownToHtml(conceptDescriptionMarkdown);
		}

		const nextConcept = {
			id: editingConceptId ?? crypto.randomUUID(),
			name: cleanName,
			type: conceptType,
			tags: conceptTags
				.split(',')
				.map((tag) => tag.trim())
				.filter(Boolean),
			descriptionHtml: conceptDescriptionHtml,
			descriptionMarkdown: conceptDescriptionMarkdown,
			relatedConceptIds: conceptRelatedIds
		};

		if (editingConceptId) {
			concepts = concepts.map((concept) => (concept.id === editingConceptId ? nextConcept : concept));
		} else {
			concepts = [nextConcept, ...concepts];
		}

		conceptFormOpen = false;
	}

	function deleteConcept(id) {
		concepts = concepts.filter((concept) => concept.id !== id);
	}

	function filteredConcepts() {
		const text = conceptFilter.trim().toLowerCase();
		const tag = tagFilter.trim().toLowerCase();
		return concepts.filter((concept) => {
			const nameMatch = !text || concept.name.toLowerCase().includes(text);
			const tagMatch =
				!tag || concept.tags.some((conceptTag) => conceptTag.toLowerCase().includes(tag));
			return nameMatch && tagMatch;
		});
	}

	function addOutlineItem() {
		const title = newOutlineTitle.trim();
		if (!title) return;

		outlineItems = [
			...outlineItems,
			{
				id: crypto.randomUUID(),
				title,
				kind: newOutlineKind,
				visible: true,
				contentHtml: '<p></p>',
				contentMarkdown: ''
			}
		];

		newOutlineTitle = '';
		newOutlineKind = 'beat';
	}

	function removeOutlineItem(id) {
		outlineItems = outlineItems.filter((item) => item.id !== id);
	}

	function moveOutlineItem(index, direction) {
		const nextIndex = index + direction;
		if (nextIndex < 0 || nextIndex >= outlineItems.length) return;

		const copy = [...outlineItems];
		const [moved] = copy.splice(index, 1);
		copy.splice(nextIndex, 0, moved);
		outlineItems = copy;
	}

	function toggleOutlineVisibility(id) {
		outlineItems = outlineItems.map((item) =>
			item.id === id ? { ...item, visible: !item.visible } : item
		);
	}

	function syncOutlineContent(id, value, mode) {
		outlineItems = outlineItems.map((item) => {
			if (item.id !== id) return item;
			if (mode === 'rich') {
				return { ...item, contentHtml: value, contentMarkdown: htmlToMarkdown(value) };
			}
			return { ...item, contentMarkdown: value, contentHtml: markdownToHtml(value) };
		});
	}

	function relevantConcepts() {
		const storyText = `${htmlToMarkdown(storyHtml)} ${outlineItems
			.map((item) => item.title + ' ' + item.contentMarkdown)
			.join(' ')}`.toLowerCase();

		return concepts
			.map((concept) => {
				const nameMatches = (storyText.match(new RegExp(concept.name.toLowerCase(), 'g')) || []).length;
				const tagMatches = concept.tags.reduce((sum, tag) => {
					return sum + (storyText.includes(tag.toLowerCase()) ? 1 : 0);
				}, 0);
				return { concept, score: nameMatches + tagMatches };
			})
			.filter((entry) => entry.score > 0)
			.sort((a, b) => b.score - a.score)
			.slice(0, 5);
	}

	function mockLlmRequest() {
		const suggestions = relevantConcepts();
		const suggestionText = suggestions.length
			? suggestions.map((entry) => entry.concept.name).join(', ')
			: 'none identified';
		llmOutput = `LLM request prepared. Instruction: "${llmInstruction.trim() || 'Continue naturally.'}". Relevant concepts: ${suggestionText}.`;
	}

	let visibleOutlineItems = $derived(outlineItems.filter((item) => item.visible));
</script>

<svelte:head>
	<title>Story Writer</title>
</svelte:head>

<div class="min-h-screen bg-zinc-950 text-zinc-100 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
	<header class="sticky top-0 z-20 border-b border-zinc-800 bg-zinc-900/90 px-4 py-3 backdrop-blur">
		<div class="mx-auto flex w-full max-w-[1600px] items-center gap-3">
			<div class="flex items-center gap-2">
				<button
					type="button"
					onclick={() => (leftPanelOpen = !leftPanelOpen)}
					class="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
				>
					Concepts
				</button>
				<button
					type="button"
					onclick={() => (rightPanelOpen = !rightPanelOpen)}
					class="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
				>
					Outline
				</button>
			</div>

			<div class="flex items-center gap-2 rounded-lg border border-zinc-700 p-1">
				{#each ['story', 'outline', 'split'] as mode (mode)}
					<button
						type="button"
						onclick={() => (workspaceMode = mode)}
						class={`rounded-md px-3 py-1 text-xs font-medium uppercase tracking-wide ${workspaceMode === mode ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-300 hover:bg-zinc-800'}`}
					>
						{mode}
					</button>
				{/each}
			</div>

			<div class="flex items-center gap-2 rounded-lg border border-zinc-700 p-1">
				<button
					type="button"
					onclick={() => (showInlineOutline = !showInlineOutline)}
					class="rounded-md px-3 py-1 text-xs hover:bg-zinc-800"
				>
					{showInlineOutline ? 'Hide Inline Outline' : 'Show Inline Outline'}
				</button>
				<button
					type="button"
					onclick={() => (overviewOnly = !overviewOnly)}
					class="rounded-md px-3 py-1 text-xs hover:bg-zinc-800"
				>
					{overviewOnly ? 'Back To Writing' : 'Outline Overview'}
				</button>
			</div>

			<div class="ml-auto flex items-center gap-2">
				<div class="flex items-center gap-1 rounded-lg border border-zinc-700 p-1">
					<button
						type="button"
						onclick={() => switchStoryEditorMode('rich')}
						class={`rounded-md px-3 py-1 text-xs ${storyEditorMode === 'rich' ? 'bg-zinc-100 text-zinc-900' : 'hover:bg-zinc-800'}`}
					>
						Story Rich Text
					</button>
					<button
						type="button"
						onclick={() => switchStoryEditorMode('markdown')}
						class={`rounded-md px-3 py-1 text-xs ${storyEditorMode === 'markdown' ? 'bg-zinc-100 text-zinc-900' : 'hover:bg-zinc-800'}`}
					>
						Story Markdown
					</button>
				</div>

				<button
					type="button"
					onclick={toggleTheme}
					class="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
				>
					{theme === 'dark' ? 'Dark' : 'Light'}
				</button>
			</div>
		</div>
	</header>

	<main class="mx-auto grid w-full max-w-[1600px] grid-cols-12 gap-4 p-4">
		{#if leftPanelOpen}
			<aside class="col-span-12 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4 xl:col-span-3">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-semibold uppercase tracking-wider text-zinc-300">Concepts</h2>
					<button
						type="button"
						onclick={openNewConceptForm}
						class="rounded-lg border border-zinc-700 px-3 py-1 text-xs hover:bg-zinc-800"
					>
						New Concept
					</button>
				</div>

				<div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
					<input
						type="text"
						bind:value={conceptFilter}
						placeholder="Filter by name"
						class="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
					/>
					<input
						type="text"
						bind:value={tagFilter}
						placeholder="Filter by tag"
						class="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
					/>
				</div>

				<div class="space-y-3">
					{#if filteredConcepts().length === 0}
						<p class="rounded-lg border border-dashed border-zinc-700 p-3 text-sm text-zinc-400">
							No concepts match your filters.
						</p>
					{:else}
						{#each filteredConcepts() as concept (concept.id)}
							<article class="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
								<div class="flex items-start justify-between gap-2">
									<div>
										<h3 class="text-sm font-semibold">{concept.name}</h3>
										<p class="text-xs uppercase tracking-wide text-cyan-300">{concept.type}</p>
									</div>
									<div class="flex gap-1">
										<button
											type="button"
											onclick={() => openEditConceptForm(concept)}
											class="rounded border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800"
										>
											Edit
										</button>
										<button
											type="button"
											onclick={() => deleteConcept(concept.id)}
											class="rounded border border-red-900 px-2 py-1 text-xs text-red-300 hover:bg-red-950"
										>
											Delete
										</button>
									</div>
								</div>

								<div class="flex flex-wrap gap-1">
									{#each concept.tags as tag (`${concept.id}-${tag}`)}
										<span class="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200">#{tag}</span>
									{/each}
								</div>

								<div class="prose prose-invert prose-sm max-w-none text-zinc-200">
									{@html concept.descriptionHtml}
								</div>
							</article>
						{/each}
					{/if}
				</div>
			</aside>
		{/if}

		<section
			class={`col-span-12 space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4 ${leftPanelOpen && rightPanelOpen ? 'xl:col-span-6' : leftPanelOpen || rightPanelOpen ? 'xl:col-span-9' : 'xl:col-span-12'}`}
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h1 class="text-xl font-semibold">Story Workspace</h1>
				<p class="text-sm text-zinc-400">
					{workspaceMode === 'outline'
						? 'Outline-driven writing mode'
						: workspaceMode === 'split'
							? 'Split view with outline + prose'
							: 'Direct story writing mode'}
				</p>
			</div>

			{#if showInlineOutline}
				<div class="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h2 class="text-sm font-semibold uppercase tracking-wider text-zinc-300">Inline Outline</h2>
						<p class="text-xs text-zinc-400">
							Visible: {visibleOutlineItems.length}/{outlineItems.length}
						</p>
					</div>
					<div class="space-y-2">
						{#if visibleOutlineItems.length === 0}
							<p class="text-sm text-zinc-500">No visible outline items.</p>
						{:else}
							{#each visibleOutlineItems as item (item.id)}
								<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
									<div class="mb-1 flex items-center gap-2">
										<span class="rounded-md bg-cyan-950 px-2 py-0.5 text-[11px] uppercase tracking-wide text-cyan-300">
											{item.kind}
										</span>
										<strong class="text-sm">{item.title}</strong>
									</div>
									{#if storyEditorMode === 'rich'}
										<div
											contenteditable="true"
											class="min-h-10 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm outline-none focus:border-cyan-600"
											oninput={(event) => syncOutlineContent(item.id, event.currentTarget.innerHTML, 'rich')}
										>{@html item.contentHtml}</div
										>
									{:else}
										<textarea
											class="min-h-20 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm"
											value={item.contentMarkdown}
											oninput={(event) => syncOutlineContent(item.id, event.currentTarget.value, 'markdown')}
										></textarea>
									{/if}
								</div>
							{/each}
						{/if}
					</div>
				</div>
			{/if}

			{#if !overviewOnly && workspaceMode !== 'outline'}
				<div class="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
					<div class="flex items-center justify-between">
						<h2 class="text-sm font-semibold uppercase tracking-wider text-zinc-300">Story</h2>
						<p class="text-xs text-zinc-500">Toggle rich text/markdown from the top bar</p>
					</div>

					{#if storyEditorMode === 'rich'}
						<div
							contenteditable="true"
							class="story-rich-editor min-h-[280px] rounded-lg border border-zinc-700 bg-zinc-900 p-4 outline-none focus:border-cyan-500"
							oninput={syncStoryFromRichText}
						>
							{@html storyHtml}
						</div>
					{:else}
						<textarea
							bind:value={storyMarkdown}
							class="min-h-[280px] w-full rounded-lg border border-zinc-700 bg-zinc-900 p-4 font-mono text-sm"
						></textarea>
					{/if}
				</div>
			{/if}

			<div class="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-semibold uppercase tracking-wider text-zinc-300">LLM Request</h2>
					<button
						type="button"
						onclick={mockLlmRequest}
						class="rounded-lg border border-cyan-900 bg-cyan-950 px-3 py-1.5 text-xs text-cyan-200 hover:bg-cyan-900"
					>
						Prepare Context
					</button>
				</div>
				<textarea
					bind:value={llmInstruction}
					placeholder="Ask the LLM to write the next section, revise tone, or continue from a specific beat."
					class="min-h-20 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
				></textarea>
				<div class="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-300">
					{llmOutput || 'Prepared context preview appears here.'}
				</div>
			</div>
		</section>

		{#if rightPanelOpen}
			<aside class="col-span-12 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4 xl:col-span-3">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-zinc-300">Outline Panel</h2>

				<div class="grid gap-2">
					<input
						type="text"
						bind:value={newOutlineTitle}
						placeholder="New outline title"
						class="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
					/>
					<select
						bind:value={newOutlineKind}
						class="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
					>
						{#each outlineKinds as kind (kind)}
							<option value={kind}>{kind}</option>
						{/each}
					</select>
					<button
						type="button"
						onclick={addOutlineItem}
						class="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800"
					>
						Add Outline Item
					</button>
				</div>

				<div class="space-y-2">
					{#if outlineItems.length === 0}
						<p class="rounded-lg border border-dashed border-zinc-700 p-3 text-sm text-zinc-400">
							No outline items yet.
						</p>
					{:else}
						{#each outlineItems as item, index (item.id)}
							<div class="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
								<div class="flex items-center justify-between gap-2">
									<div>
										<p class="text-sm font-semibold">{item.title}</p>
										<p class="text-[11px] uppercase tracking-wide text-zinc-400">{item.kind}</p>
									</div>
									<button
										type="button"
										onclick={() => toggleOutlineVisibility(item.id)}
										class="rounded border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800"
									>
										{item.visible ? 'Visible' : 'Hidden'}
									</button>
								</div>

								<div class="flex flex-wrap gap-1">
									<button
										type="button"
										onclick={() => moveOutlineItem(index, -1)}
										class="rounded border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800"
									>
										Move Up
									</button>
									<button
										type="button"
										onclick={() => moveOutlineItem(index, 1)}
										class="rounded border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800"
									>
										Move Down
									</button>
									<button
										type="button"
										onclick={() => removeOutlineItem(item.id)}
										class="rounded border border-red-900 px-2 py-1 text-xs text-red-300 hover:bg-red-950"
									>
										Delete
									</button>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</aside>
		{/if}
	</main>

	{#if conceptFormOpen}
		<div class="fixed inset-0 z-30 flex items-center justify-center bg-zinc-950/80 p-4">
			<div class="w-full max-w-3xl space-y-4 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
				<div class="flex items-center justify-between gap-2">
					<h2 class="text-lg font-semibold">
						{editingConceptId ? 'Edit Concept' : 'New Concept'}
					</h2>
					<button
						type="button"
						onclick={() => (conceptFormOpen = false)}
						class="rounded border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800"
					>
						Close
					</button>
				</div>

				<div class="grid gap-3 md:grid-cols-2">
					<label class="space-y-1">
						<span class="text-xs uppercase tracking-wide text-zinc-400">Name</span>
						<input
							type="text"
							bind:value={conceptName}
							class="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
						/>
					</label>
					<label class="space-y-1">
						<span class="text-xs uppercase tracking-wide text-zinc-400">Type</span>
						<select
							bind:value={conceptType}
							class="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
						>
							{#each conceptTypes as type (type)}
								<option value={type}>{type}</option>
							{/each}
						</select>
					</label>
				</div>

				<label class="block space-y-1">
					<span class="text-xs uppercase tracking-wide text-zinc-400">Tags (comma separated)</span>
					<input
						type="text"
						bind:value={conceptTags}
						class="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
					/>
				</label>

				<div class="space-y-2">
					<div class="flex items-center justify-between">
						<span class="text-xs uppercase tracking-wide text-zinc-400">Description</span>
						<div class="flex items-center gap-1 rounded-lg border border-zinc-700 p-1">
							<button
								type="button"
								onclick={() => toggleConceptFormMode('rich')}
								class={`rounded-md px-3 py-1 text-xs ${conceptFormMode === 'rich' ? 'bg-zinc-100 text-zinc-900' : 'hover:bg-zinc-800'}`}
							>
								Rich Text
							</button>
							<button
								type="button"
								onclick={() => toggleConceptFormMode('markdown')}
								class={`rounded-md px-3 py-1 text-xs ${conceptFormMode === 'markdown' ? 'bg-zinc-100 text-zinc-900' : 'hover:bg-zinc-800'}`}
							>
								Markdown
							</button>
						</div>
					</div>

					{#if conceptFormMode === 'rich'}
						<div
							contenteditable="true"
							class="min-h-32 rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm outline-none focus:border-cyan-600"
							oninput={(event) => (conceptDescriptionHtml = event.currentTarget.innerHTML)}
						>
							{@html conceptDescriptionHtml}
						</div>
					{:else}
						<textarea
							bind:value={conceptDescriptionMarkdown}
							class="min-h-32 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 font-mono text-sm"
						></textarea>
					{/if}
				</div>

				<div class="space-y-2">
					<span class="text-xs uppercase tracking-wide text-zinc-400">Cross-reference Concepts</span>
					<div class="grid max-h-40 gap-2 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2">
						{#if concepts.length === 0}
							<p class="text-sm text-zinc-500">No concepts available yet.</p>
						{:else}
							{#each concepts.filter((concept) => concept.id !== editingConceptId) as concept (concept.id)}
								<label class="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-zinc-900">
									<input
										type="checkbox"
										checked={conceptRelatedIds.includes(concept.id)}
										onchange={() => toggleRelatedConcept(concept.id)}
									/>
									<span class="text-sm">{concept.name}</span>
								</label>
							{/each}
						{/if}
					</div>
				</div>

				<div class="flex justify-end gap-2">
					<button
						type="button"
						onclick={() => (conceptFormOpen = false)}
						class="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800"
					>
						Cancel
					</button>
					<button
						type="button"
						onclick={saveConcept}
						class="rounded-lg border border-cyan-900 bg-cyan-950 px-3 py-2 text-sm text-cyan-200 hover:bg-cyan-900"
					>
						Save Concept
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	:global(html) {
		background: #09090b;
		color-scheme: dark;
	}

	:global(html:not(.dark)) {
		background: #fafafa;
		color-scheme: light;
	}

	:global(html:not(.dark) .min-h-screen) {
		background: radial-gradient(circle at top right, #eff6ff 0%, #f8fafc 45%, #ffffff 100%);
		color: #111827;
	}

	:global(html:not(.dark) .bg-zinc-900) {
		background-color: #ffffff;
		border-color: #d4d4d8;
	}

	:global(html:not(.dark) .bg-zinc-950) {
		background-color: #f4f4f5;
	}

	:global(html:not(.dark) .border-zinc-800),
	:global(html:not(.dark) .border-zinc-700) {
		border-color: #d4d4d8;
	}

	:global(html:not(.dark) .text-zinc-100),
	:global(html:not(.dark) .text-zinc-300),
	:global(html:not(.dark) .text-zinc-400) {
		color: #3f3f46;
	}

	.story-rich-editor :global(p) {
		margin: 0 0 0.85rem;
	}

	.story-rich-editor :global(p:last-child) {
		margin-bottom: 0;
	}
</style>
