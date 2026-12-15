// scroll so a block that just showed up (from `from` down to `to`, eg the next button under it) is
// fully on screen. if it's taller than the screen its top goes at the top, so you start reading it
// from the start instead of landing halfway down
export function reveal(scroller: HTMLElement, from: Element, to: Element = from, gap = 24) {
	const box = scroller.getBoundingClientRect();
	const top = scroller.scrollTop + from.getBoundingClientRect().top - box.top - gap;
	const bottom = scroller.scrollTop + to.getBoundingClientRect().bottom - box.top + gap;
	const aim = Math.min(top, bottom - scroller.clientHeight);
	if (aim > scroller.scrollTop) scroller.scrollTo({ top: aim, behavior: 'smooth' });
}
