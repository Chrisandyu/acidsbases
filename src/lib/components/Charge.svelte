<script lang="ts">
	import { fade } from 'svelte/transition';

	type Props = { text: string; x: number; y: number; size: number };

	let { text, x, y, size }: Props = $props();
	const id = $props.id();
</script>

<!-- charge w/ a round lemon halo behind it, round so it doesnt look like a blurry + or − -->
<g
	class="select-none"
	style:--glow="color-mix(in oklab, var(--color-yellow-light), #f5e663)"
	in:fade|global={{ duration: 300 }} out:fade={{ duration: 300 }}>
	<radialGradient id="halo-{id}">
		<stop offset="0" stop-color="var(--glow)" stop-opacity="1" />
		<stop offset="0.5" stop-color="var(--glow)" stop-opacity="0.8" />
		<stop offset="1" stop-color="var(--glow)" stop-opacity="0" />
	</radialGradient>
	<circle
		cx={x}
		cy={y}
		r={size * 0.5}
		fill="url(#halo-{id})"
	/>
	<text
		{x}
		{y}
		text-anchor="middle"
		dominant-baseline="central"
		font-size={size}
		font-weight="700"
		fill="black">{text}</text
	>
</g>
