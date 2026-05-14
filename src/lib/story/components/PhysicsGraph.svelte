<script>
	import { onDestroy, onMount } from 'svelte';
	import { getCategoryColor } from '$lib/story/concepts.js';
	import { createEventDispatcher } from 'svelte';

	let { concepts = {}, blocks = {} } = $props();
	const dispatch = createEventDispatcher();

	let canvasRef;
	const engine = {
		nodes: [],
		links: [],
		animationId: null,
		dragNode: null,
		dragStartX: 0,
		dragStartY: 0,
		didDragNode: false,
		width: 0,
		height: 0,
		scale: 1,
		offsetX: 0,
		offsetY: 0
	};

	function recomputeGraph() {
		const conceptList = Object.values(concepts);
		const nodeMap = {};

		for (const concept of conceptList) {
			const existing = engine.nodes.find((node) => node.id === concept.id);
			nodeMap[concept.id] = existing
				? { ...existing, label: concept.name, color: getCategoryColor(concept.category) }
				: {
						id: concept.id,
						x: Math.random() * 400 - 200,
						y: Math.random() * 400 - 200,
						vx: 0,
						vy: 0,
						label: concept.name,
						color: getCategoryColor(concept.category),
						radius: 8
					};
		}

		const linkWeights = {};
		const addWeight = (id1, id2, weight) => {
			if (!id1 || !id2 || id1 === id2 || !nodeMap[id1] || !nodeMap[id2]) return;
			const key = [id1, id2].sort().join('|');
			linkWeights[key] = (linkWeights[key] || 0) + weight;
		};

		for (const block of Object.values(blocks)) {
			const text = `${block.outlineText || ''} ${block.storyText || ''}`;
			const foundIds = [];
			for (const concept of conceptList) {
				const phrases = [concept.name, ...(concept.aliases || [])].filter((p) => p.length > 2);
				const found = phrases.some((phrase) => {
					const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
					return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
				});
				if (found) foundIds.push(concept.id);
			}
			for (let i = 0; i < foundIds.length; i += 1) {
				for (let j = i + 1; j < foundIds.length; j += 1) addWeight(foundIds[i], foundIds[j], 1);
			}
		}

		for (const sourceConcept of conceptList) {
			const text = sourceConcept.description || '';
			const foundIds = [];
			for (const targetConcept of conceptList) {
				if (sourceConcept.id === targetConcept.id) continue;
				const phrases = [targetConcept.name, ...(targetConcept.aliases || [])].filter((p) => p.length > 2);
				const found = phrases.some((phrase) => {
					const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
					return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
				});
				if (found) foundIds.push(targetConcept.id);
			}
			for (const targetId of foundIds) addWeight(sourceConcept.id, targetId, 1);
		}

		engine.nodes = Object.values(nodeMap);
		engine.links = Object.entries(linkWeights).map(([key, weight]) => {
			const [source, target] = key.split('|');
			return { source: nodeMap[source], target: nodeMap[target], weight: Math.min(weight, 5) };
		});
	}

	$effect(() => {
		recomputeGraph();
	});

	onMount(() => {
		if (!canvasRef) return;
		const canvas = canvasRef;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const resize = () => {
			const rect = canvas.parentElement?.getBoundingClientRect();
			if (!rect) return;
			canvas.width = rect.width * window.devicePixelRatio;
			canvas.height = rect.height * window.devicePixelRatio;
			engine.width = rect.width;
			engine.height = rect.height;
			ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
		};
		resize();
		window.addEventListener('resize', resize);

		const k = 0.05;
		const damping = 0.85;
		const repulsion = 4000;
		const centerGravity = 0.02;

		const loop = () => {
			ctx.clearRect(0, 0, engine.width, engine.height);
			ctx.save();
			ctx.translate(engine.width / 2 + engine.offsetX, engine.height / 2 + engine.offsetY);
			ctx.scale(engine.scale, engine.scale);

			for (let i = 0; i < engine.nodes.length; i += 1) {
				const node = engine.nodes[i];
				if (engine.dragNode === node) continue;
				let fx = -node.x * centerGravity;
				let fy = -node.y * centerGravity;
				for (let j = 0; j < engine.nodes.length; j += 1) {
					if (i === j) continue;
					const node2 = engine.nodes[j];
					const dx = node.x - node2.x;
					const dy = node.y - node2.y;
					let dist = Math.sqrt(dx * dx + dy * dy);
					if (dist === 0) dist = 0.1;
					if (dist < 300) {
						const force = repulsion / (dist * dist);
						fx += (dx / dist) * force;
						fy += (dy / dist) * force;
					}
				}
				node.vx = (node.vx + fx) * damping;
				node.vy = (node.vy + fy) * damping;
				node.x += node.vx;
				node.y += node.vy;
			}

			for (const link of engine.links) {
				const dx = link.target.x - link.source.x;
				const dy = link.target.y - link.source.y;
				const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
				const idealDist = 100 - link.weight * 10;
				const force = (dist - idealDist) * k * link.weight;
				const fx = (dx / dist) * force;
				const fy = (dy / dist) * force;
				if (engine.dragNode !== link.source) {
					link.source.vx += fx;
					link.source.vy += fy;
				}
				if (engine.dragNode !== link.target) {
					link.target.vx -= fx;
					link.target.vy -= fy;
				}
			}

			ctx.lineWidth = 1;
			for (const link of engine.links) {
				ctx.strokeStyle = `rgba(148, 163, 184, ${0.1 + link.weight * 0.1})`;
				ctx.beginPath();
				ctx.moveTo(link.source.x, link.source.y);
				ctx.lineTo(link.target.x, link.target.y);
				ctx.stroke();
			}

			for (const node of engine.nodes) {
				ctx.beginPath();
				ctx.arc(node.x, node.y, node.radius, 0, 2 * Math.PI);
				ctx.fillStyle = node.color;
				ctx.fill();
				ctx.strokeStyle = '#fff';
				ctx.lineWidth = 2;
				ctx.stroke();
				ctx.fillStyle = '#475569';
				ctx.font = '500 12px sans-serif';
				ctx.textAlign = 'center';
				ctx.fillText(node.label, node.x, node.y + node.radius + 14);
			}

			ctx.restore();
			engine.animationId = requestAnimationFrame(loop);
		};
		loop();

		let isDragging = false;
		const getMousePos = (event) => {
			const rect = canvas.getBoundingClientRect();
			const clientX = event.touches ? event.touches[0].clientX : event.clientX;
			const clientY = event.touches ? event.touches[0].clientY : event.clientY;
			return {
				x: (clientX - rect.left - engine.width / 2 - engine.offsetX) / engine.scale,
				y: (clientY - rect.top - engine.height / 2 - engine.offsetY) / engine.scale
			};
		};

		const onDown = (event) => {
			const pos = getMousePos(event);
			engine.dragNode = engine.nodes.find((node) => Math.sqrt((node.x - pos.x) ** 2 + (node.y - pos.y) ** 2) < node.radius + 10);
			if (!engine.dragNode) {
				isDragging = true;
			} else {
				engine.dragStartX = pos.x;
				engine.dragStartY = pos.y;
				engine.didDragNode = false;
			}
		};

		const onMove = (event) => {
			if (engine.dragNode) {
				const pos = getMousePos(event);
				engine.dragNode.x = pos.x;
				engine.dragNode.y = pos.y;
				engine.dragNode.vx = 0;
				engine.dragNode.vy = 0;
				if (Math.abs(pos.x - engine.dragStartX) > 5 || Math.abs(pos.y - engine.dragStartY) > 5) {
					engine.didDragNode = true;
				}
			} else if (isDragging) {
				engine.offsetX += event.movementX;
				engine.offsetY += event.movementY;
			}
		};

		const onUp = () => {
			if (engine.dragNode && !engine.didDragNode) dispatch('conceptClick', { id: engine.dragNode.id });
			engine.dragNode = null;
			isDragging = false;
		};

		canvas.addEventListener('pointerdown', onDown);
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);

		onDestroy(() => {
			cancelAnimationFrame(engine.animationId);
			window.removeEventListener('resize', resize);
			canvas.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
		});
	});
</script>

<div class="relative h-full w-full overflow-hidden bg-[#fafafa]">
	<div class="pointer-events-none absolute left-4 top-4 z-10 rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-500 shadow-sm backdrop-blur">
		Interactive Force Graph
	</div>
	<canvas bind:this={canvasRef} class="h-full w-full cursor-grab active:cursor-grabbing" style="touch-action: none"></canvas>
</div>
