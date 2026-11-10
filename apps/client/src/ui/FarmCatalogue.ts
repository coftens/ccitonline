/** Keep the chosen product and its transaction controls independent of the product list. */
export function mountFarmCatalogueDetail(host: HTMLElement, content: HTMLElement) {
  const scroll = document.createElement('div');
  scroll.className = 'farm-detail-scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('aria-label', '商品详情');
  const dock = document.createElement('div');
  dock.className = 'farm-detail-dock';
  const purchases = content.querySelectorAll<HTMLElement>(':scope > .farm-purchase');
  if (purchases.length === 1) {
    const purchase = purchases[0];
    const controls: Element[] = [purchase];
    let previous = purchase.previousElementSibling;
    while (previous?.matches('.farm-price, .farm-stepper, .farm-stock')) {
      controls.unshift(previous);
      previous = previous.previousElementSibling;
    }
    dock.append(...controls);
  }
  scroll.append(content);
  host.replaceChildren(scroll, ...(dock.childElementCount ? [dock] : []));
}
