<script>
	// @ts-nocheck
	import { onMount } from 'svelte';

	let theme = $state('dark');
	let sidebarOpen = $state(false);
	let sidebarTab = $state('outline');

	let storyEditorMode = $state('rich');
	let storyHtml = $state('<p>Start your story here...</p>');
	let storyMarkdown = $state('Start your story here...');
	let storyInitialHtml = $state('<p>Start your story here...</p>');
	let storyEditorKey = $state(0);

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
	let showInlineOutline = $state(true);

	const conceptTypes = ['character', 'location', 'item', 'event', 'idea', 'faction', 'custom'];
	const outlineKinds = ['beat', 'event', 'chapter', 'act', 'note'];

	onMount(() => {
		const savedTheme = localStorage.getItem('story-writer-theme');
		if (savedTheme === 'light' || savedTheme === 'dark') {
			theme = savedTheme;
		}
		applyTheme();
		storyInitialHtml = storyHtml;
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
			storyInitialHtml = storyHtml;
			storyEditorKey += 1;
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
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<div class="flex h-screen flex-col overflow-hidden bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
	<!-- Minimal Top Bar -->
	<header class="border-b border-zinc-200/80 bg-white/90 px-6 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/85">
		<div class="flex items-center justify-between gap-4">
			<div class="flex items-center gap-4">
				<h1 class="text-lg font-medium">Story Writer</h1>
				<div class="text-xs text-zinc-400">
					{storyEditorMode === 'rich' ? 'Rich Text' : 'Markdown'} · {theme === 'dark' ? '🌙' : '☀️'}
				</div>
			</div>

			<div class="flex items-center gap-2">
				<button
					type="button"
					title="Toggle edit mode"
					onclick={() => switchStoryEditorMode(storyEditorMode === 'rich' ? 'markdown' : 'rich')}
					class="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
				>
					{storyEditorMode === 'rich' ? '◆' : '◇'}
				</button>

				<button
					type="button"
					title="Toggle dark mode"
					onclick={toggleTheme}
					class="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
				>
					{theme === 'dark' ? '🌙' : '☀️'}
				</button>

				<button
					type="button"
					title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar (Outline & Concepts)'}
					onclick={() => (sidebarOpen = !sidebarOpen)}
					class="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm {sidebarOpen ? 'bg-zinc-100 dark:bg-zinc-800' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'}"
				>
					☰
				</button>
			</div>
		</div>
	</header>

	<!-- Main Content -->
	<div class="flex flex-1 overflow-hidden">
		<!-- Sidebar -->
		{#if sidebarOpen}
			<aside class="w-80 border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 flex flex-col overflow-hidden">
				<!-- Tab Switcher -->
				<div class="flex border-b border-zinc-200 dark:border-zinc-800">
					<button
						type="button"
						onclick={() => (sidebarTab = 'outline')}
						class={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${sidebarTab === 'outline' ? 'border-b-2 border-zinc-900 bg-white dark:border-zinc-50 dark:bg-zinc-950' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
					>
						Outline
					</button>
					<button
						type="button"
						onclick={() => (sidebarTab = 'concepts')}
						class={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${sidebarTab === 'concepts' ? 'border-b-2 border-zinc-900 bg-white dark:border-zinc-50 dark:bg-zinc-950' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
					>
						Concepts
					</button>
				</div>

				<!-- Tab Content -->
				<div class="flex-1 overflow-y-auto p-4 space-y-3">
					{#if sidebarTab === 'outline'}
						<!-- Outline Tab -->
						<div class="space-y-2">
							<div class="space-y-2">
								<input
									type="text"
									bind:value={newOutlineTitle}
									placeholder="New beat title"
									class="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm placeholder-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder-zinc-500"
								/>
								<select
									bind:value={newOutlineKind}
									class="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
								>
									{#each outlineKinds as kind (kind)}
										<option value={kind}>{kind}</option>
									{/each}
								</select>
								<button
									type="button"
									onclick={addOutlineItem}
									class="w-full rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
								>
									Add Beat
								</button>
							</div>
						</div>

						<div class="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
							{#if outlineItems.length === 0}
								<p class="text-xs text-zinc-400">No outline items yet.</p>
							{:else}
								{#each outlineItems as item, index (item.id)}
									<div class="rounded-md border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-950">
										<div class="flex items-start justify-between gap-2 mb-1">
											<div class="flex-1 min-w-0">
												<p class="text-sm font-medium truncate">{item.title}</p>
												<p class="text-[11px] text-zinc-400">{item.kind}</p>
											</div>
											<button
												type="button"
												onclick={() => toggleOutlineVisibility(item.id)}
												title={item.visible ? 'Hide in editor' : 'Show in editor'}
												class="text-xs px-1.5 py-0.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
											>
												{item.visible ? '👁' : '👁‍🗨'}
											</button>
										</div>

										<div class="flex gap-1">
											<button
												type="button"
												onclick={() => moveOutlineItem(index, -1)}
												disabled={index === 0}
												class="flex-1 text-xs px-1.5 py-0.5 rounded hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800"
											>
												↑
											</button>
											<button
												type="button"
												onclick={() => moveOutlineItem(index, 1)}
												disabled={index === outlineItems.length - 1}
												class="flex-1 text-xs px-1.5 py-0.5 rounded hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800"
											>
												↓
											</button>
											<button
												type="button"
												onclick={() => removeOutlineItem(item.id)}
												class="flex-1 text-xs px-1.5 py-0.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
											>
												×
											</button>
										</div>
									</div>
								{/each}
							{/if}
						</div>
					{:else if sidebarTab === 'concepts'}
						<!-- Concepts Tab -->
						<div class="space-y-2">
							<button
								type="button"
								onclick={openNewConceptForm}
								class="w-full rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
							>
								+ New Concept
							</button>

							<input
								type="text"
								bind:value={conceptFilter}
								placeholder="Search concepts"
								class="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm placeholder-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder-zinc-500"
							/>

							<input
								type="text"
								bind:value={tagFilter}
								placeholder="Filter by tag"
								class="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm placeholder-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder-zinc-500"
							/>
						</div>

						<div class="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
							{#if filteredConcepts().length === 0}
								<p class="text-xs text-zinc-400">No concepts match filters.</p>
							{:else}
								{#each filteredConcepts() as concept (concept.id)}
									<div class="rounded-md border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-950">
										<div class="flex items-start justify-between gap-2 mb-1">
											<div class="flex-1 min-w-0">
												<p class="text-sm font-medium truncate">{concept.name}</p>
												<p class="text-[11px] text-zinc-400">{concept.type}</p>
											</div>

											<div class="flex gap-0.5">
												<button
													type="button"
													onclick={() => openEditConceptForm(concept)}
													class="text-xs px-1.5 py-0.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
												>
													✎
												</button>
												<button
													type="button"
													onclick={() => deleteConcept(concept.id)}
													class="text-xs px-1.5 py-0.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
												>
													×
												</button>
											</div>
										</div>

										<div class="flex flex-wrap gap-1">
											{#each concept.tags as tag (`${concept.id}-${tag}`)}
												<span class="inline-flex items-center rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
													{tag}
												</span>
											{/each}
										</div>
									</div>
								{/each}
							{/if}
						</div>
					{/if}
				</div>
			</aside>
		{/if}

		<!-- Story Editor Area -->
		<main class="editor-shell flex-1 overflow-y-auto">
			<div class="mx-auto max-w-3xl px-8 py-12">
				<!-- Inline Outline -->
				{#if showInlineOutline && visibleOutlineItems.length > 0}
					<div class="mb-8 space-y-3">
						{#each visibleOutlineItems as item (item.id)}
							<div class="rounded-md border-l-4 border-zinc-300 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900">
								<div class="flex items-center gap-2 mb-2">
									<span class="inline-block text-xs font-medium text-zinc-500 dark:text-zinc-400">
										{item.kind}
									</span>
									<p class="text-sm font-medium">{item.title}</p>
								</div>

								{#if storyEditorMode === 'rich'}
									<div
										contenteditable="true"
										class="min-h-6 text-sm outline-none rounded px-1 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
										oninput={(event) => syncOutlineContent(item.id, event.currentTarget.innerHTML, 'rich')}
									>
										{@html item.contentHtml}
									</div>
								{:else}
									<textarea
										class="w-full min-h-20 text-sm rounded border border-zinc-300 bg-white p-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-400"
										value={item.contentMarkdown}
										oninput={(event) => syncOutlineContent(item.id, event.currentTarget.value, 'markdown')}
									></textarea>
								{/if}
							</div>
						{/each}
					</div>
				{/if}

				<!-- Main Story Editor -->
				{#if storyEditorMode === 'rich'}
					{#key storyEditorKey}
						<div
							contenteditable="true"
							class="story-reading prose prose-zinc dark:prose-invert min-h-[600px] max-w-none text-[1.08rem] leading-8 outline-none"
							oninput={syncStoryFromRichText}
						>
							{@html storyInitialHtml}
						</div>
					{/key}
				{:else}
					<textarea
						bind:value={storyMarkdown}
						class="story-reading w-full min-h-[600px] resize-none rounded-xl border border-zinc-200 bg-white/85 p-6 text-[1.03rem] leading-8 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-300 dark:border-zinc-700 dark:bg-zinc-950/80 dark:focus:border-zinc-400 dark:focus:ring-zinc-700"
						spellcheck="true"
					></textarea>
				{/if}

				<!-- LLM Assistant (minimal, below content) -->
				<div class="mt-12 border-t border-zinc-200 pt-8 dark:border-zinc-800">
					<div class="space-y-3">
						<div class="flex items-center justify-between">
							<p class="text-sm font-medium text-zinc-600 dark:text-zinc-400">AI Writing Assistant</p>
							<button
								type="button"
								onclick={mockLlmRequest}
								class="text-xs px-3 py-1.5 rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
							>
								Suggest Context
							</button>
						</div>

						<textarea
							bind:value={llmInstruction}
							placeholder="Ask the AI to continue the story, revise tone, or develop a scene..."
							class="w-full min-h-16 text-sm rounded-md border border-zinc-300 bg-white p-3 placeholder-zinc-400 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder-zinc-500 dark:focus:border-zinc-400"
						></textarea>

						{#if llmOutput}
							<div class="rounded-md bg-zinc-50 p-3 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
								{llmOutput}
							</div>
						{/if}
					</div>
				</div>

				<div class="h-24"></div>
			</div>
		</main>
	</div>

	{#if conceptFormOpen}
		<div class="fixed inset-0 z-30 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm">
			<div class="w-full max-w-3xl space-y-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
				<div class="flex items-center justify-between gap-2">
					<h2 class="text-lg font-semibold">
						{editingConceptId ? 'Edit Concept' : 'New Concept'}
					</h2>
					<button
						type="button"
						onclick={() => (conceptFormOpen = false)}
						class="rounded border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
					>
						Close
					</button>
				</div>

				<div class="grid gap-3 md:grid-cols-2">
					<label class="space-y-1">
						<span class="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Name</span>
						<input
							type="text"
							bind:value={conceptName}
							class="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
						/>
					</label>
					<label class="space-y-1">
						<span class="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Type</span>
						<select
							bind:value={conceptType}
							class="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
						>
							{#each conceptTypes as type (type)}
								<option value={type}>{type}</option>
							{/each}
						</select>
					</label>
				</div>

				<label class="block space-y-1">
					<span class="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Tags (comma separated)</span>
					<input
						type="text"
						bind:value={conceptTags}
						class="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
					/>
				</label>

				<div class="space-y-2">
					<div class="flex items-center justify-between">
						<span class="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Description</span>
						<div class="flex items-center gap-1 rounded-lg border border-zinc-300 p-1 dark:border-zinc-700">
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
							class="min-h-32 rounded-lg border border-zinc-300 bg-white p-3 text-sm outline-none focus:border-cyan-600 dark:border-zinc-700 dark:bg-zinc-950"
							oninput={(event) => (conceptDescriptionHtml = event.currentTarget.innerHTML)}
						>
							{@html conceptDescriptionHtml}
						</div>
					{:else}
						<textarea
							bind:value={conceptDescriptionMarkdown}
							class="min-h-32 w-full rounded-lg border border-zinc-300 bg-white p-3 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-950"
						></textarea>
					{/if}
				</div>

				<div class="space-y-2">
					<span class="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Cross-reference Concepts</span>
					<div class="grid max-h-40 gap-2 overflow-auto rounded-lg border border-zinc-300 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950">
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
						class="rounded-lg border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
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
	:global(:root) {
		--font-ui: 'Manrope', 'Avenir Next', 'Segoe UI', sans-serif;
		--font-reading: 'Source Serif 4', 'Iowan Old Style', 'Palatino Linotype', serif;
	}

	:global(html) {
		background: #ffffff;
		color-scheme: light;
	}

	:global(body) {
		font-family: var(--font-ui);
		background: radial-gradient(110% 80% at 50% -10%, #f3f4f6 0%, #ffffff 56%);
		text-rendering: optimizeLegibility;
		-webkit-font-smoothing: antialiased;
		-moz-osx-font-smoothing: grayscale;
	}

	:global(html.dark body) {
		background: radial-gradient(120% 90% at 50% -20%, #18181b 0%, #09090b 58%);
	}

	.editor-shell {
		scrollbar-gutter: stable both-edges;
	}

	.story-reading {
		font-family: var(--font-reading);
		font-weight: 400;
		letter-spacing: 0.004em;
	}

	:global(html.dark) {
		background: #09090b;
		color-scheme: dark;
	}

	.prose :global(h1) {
		margin-top: 1.5rem;
		margin-bottom: 0.9rem;
		font-size: 1.875rem;
		font-weight: 700;
		line-height: 1.25;
	}

	.prose :global(h2) {
		margin-top: 1.25rem;
		margin-bottom: 0.65rem;
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.3;
	}

	.prose :global(h3) {
		margin-top: 1rem;
		margin-bottom: 0.5rem;
		font-size: 1.125rem;
		font-weight: 600;
	}

	.prose :global(p) {
		margin: 0 0 1.1rem;
	}

	.prose :global(ul),
	.prose :global(ol) {
		margin: 0 0 1rem 1.5rem;
	}

	.prose :global(li) {
		margin-bottom: 0.25rem;
	}

	.prose :global(blockquote) {
		margin: 1rem 0;
		padding: 0 1rem;
		border-left: 3px solid #e5e7eb;
		color: #6b7280;
	}

	.prose.dark :global(blockquote) {
		border-left-color: #404040;
		color: #9ca3af;
	}

	:global(html:not(.dark) .prose) {
		color: #111827;
	}

	:global(html.dark .prose) {
		color: #e5e7eb;
	}
</style>
