<script>
	import { createEventDispatcher } from 'svelte';

	let { events = [], range = [0, 0] } = $props();
	const dispatch = createEventDispatcher();
	let trackRef;

	function handleDragStart(event, index) {
		event.dataTransfer?.setData('text/plain', String(index));
	}

	function handleDrop(event, targetIndex) {
		event.preventDefault();
		const sourceIndex = Number(event.dataTransfer?.getData('text/plain'));
		if (Number.isNaN(sourceIndex) || sourceIndex === targetIndex) return;
		dispatch('reorder', { sourceIndex, targetIndex });
	}

	function startDrag(event, handleIndex) {
		event.preventDefault();
		const track = trackRef;
		if (!track) return;

		const onMove = (moveEvent) => {
			const rect = track.getBoundingClientRect();
			const clientX = moveEvent.touches ? moveEvent.touches[0].clientX : moveEvent.clientX;
			let percent = (clientX - rect.left) / rect.width;
			percent = Math.max(0, Math.min(1, percent));
			const nextIndex = Math.round(percent * (events.length - 1));
			const next = [...range];
			next[handleIndex] = nextIndex;
			if (next[0] > next[1]) return;
			dispatch('rangeChange', { range: next });
		};

		const onUp = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
		};
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
	}

	function reset() {
		dispatch('rangeChange', { range: [0, events.length - 1] });
	}

	function clickTick(index) {
		let next;
		if (Math.abs(index - range[0]) < Math.abs(index - range[1])) {
			next = [index, range[1]];
		} else {
			next = [range[0], index];
		}
		dispatch('rangeChange', { range: next });
	}
</script>

{#if events.length > 0}
	<div class="absolute bottom-0 left-0 right-0 z-40 flex h-16 select-none items-center border-t border-slate-200 bg-white/90 px-8 backdrop-blur">
		<div class="mr-4 shrink-0 text-xs font-bold uppercase tracking-widest text-slate-400">Timeline</div>
		<div class="relative mx-4 flex h-full flex-1 items-center" bind:this={trackRef}>
			<div class="absolute left-0 right-0 h-1.5 rounded-full bg-slate-200"></div>
			{#if events.length > 1}
				<div
					class="absolute h-1.5 rounded-full bg-blue-500"
					style={`left: ${(range[0] / (events.length - 1)) * 100}%; width: ${((range[1] - range[0]) / (events.length - 1)) * 100}%`}
				></div>
			{/if}

			{#each events as evt, i (`tick-${evt}-${i}`)}
				{@const percent = events.length > 1 ? (i / (events.length - 1)) * 100 : 50}
				<div class="group absolute z-10 flex -translate-x-1/2 transform flex-col items-center" style={`left: ${percent}%; top: 50%; margin-top: -8px;`}>
					<div class="h-2 w-2 cursor-pointer rounded-full bg-slate-300 transition-colors group-hover:bg-blue-400" onclick={() => clickTick(i)}></div>
					<div
						draggable
						ondragstart={(event) => handleDragStart(event, i)}
						ondragover={(event) => event.preventDefault()}
						ondrop={(event) => handleDrop(event, i)}
						class="absolute top-6 cursor-grab whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-500 opacity-0 shadow transition-opacity group-hover:opacity-100"
					>
						{evt}
					</div>
				</div>
			{/each}

			{#if events.length > 0}
				{#each [0, 1] as handleIndex (`thumb-${handleIndex}`)}
					{@const idx = range[handleIndex]}
					{@const percent = events.length > 1 ? (idx / (events.length - 1)) * 100 : 50}
					<div
						class="absolute z-20 h-5 w-5 -translate-x-1/2 -translate-y-1/2 transform cursor-ew-resize rounded-full border-2 border-blue-600 bg-white shadow-md"
						style={`left: ${percent}%; top: 50%;`}
						onpointerdown={(event) => startDrag(event, handleIndex)}
					></div>
				{/each}
			{/if}
		</div>
		{#if range[0] !== 0 || range[1] !== events.length - 1}
			<button type="button" class="ml-4 rounded px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50" onclick={reset}>Reset</button>
		{/if}
	</div>
{/if}
