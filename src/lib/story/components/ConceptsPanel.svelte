<script>
	import { createEventDispatcher } from 'svelte';

	const {
		projectData,
		viewingConceptVersion,
		conceptFilter,
		isReviewingConcepts,
		isTimeRangeActive,
		conceptsTextareaHeight,
		visibleConceptsText,
		conceptsHighlightHtml,
		handleReviewConcepts,
		handleConceptsChange,
		handleAddConcept,
		setConceptFilter
	} = $props();

	const dispatch = createEventDispatcher();
	/** @type {HTMLTextAreaElement | undefined} */
	let localTextareaRef;

	/** @param {Event & { currentTarget: EventTarget & HTMLSelectElement }} event */
	function handleVersionChange(event) {
		dispatch('updateViewingConceptVersion', event.currentTarget.value === 'latest' ? null : event.currentTarget.value);
	}

	$effect(() => {
		if (localTextareaRef) dispatch('updateTextareaRef', localTextareaRef);
	});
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
				   oninput={(event) => setConceptFilter(event.currentTarget.value)}
				   class="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-7 pl-2 text-[13px] shadow-sm outline-none"
			   />
			{#if conceptFilter}
				   <button
					   type="button"
					   class="absolute top-2 right-2 text-slate-400"
					   onclick={() => setConceptFilter('')}>x</button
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
