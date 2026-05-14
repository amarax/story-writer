<script>
	let { message = '', onClose = null } = $props();
</script>

{#if message}
	<div class="fixed bottom-24 right-8 z-[100] flex items-center gap-3 rounded-lg bg-slate-800 px-4 py-3 text-white shadow-2xl">
		<span class="text-sm font-medium">{message}</span>
		<button type="button" class="text-slate-400 hover:text-white" onclick={() => onClose && onClose()}>
			x
		</button>
	</div>
{/if}
