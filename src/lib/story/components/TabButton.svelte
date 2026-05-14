<script>
	let { active = false, label = '' } = $props();
</script>

<button
	type="button"
	class={`flex-1 px-2 py-3 text-sm font-medium transition-colors ${active ? 'border-t-2 border-blue-600 bg-[#fafafa] text-blue-600' : 'border-t-2 border-transparent text-slate-500 hover:bg-white hover:text-slate-700'}`}
>
	{label}
	<slot />
</button>
