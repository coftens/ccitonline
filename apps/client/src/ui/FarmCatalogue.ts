/** Keep the chosen product and its transaction controls independent of the product list. */
export function mountFarmCatalogueDetail(host: HTMLElement, content: HTMLElement) {
  const scroll = document.createElement('div');
  scroll.className = 'farm-detail-scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('aria-label', '商品详情');
  const dock = document.createElement('div');
  dock.className = 'farm-detail-dock';
  // Optional nested exchanges keep their own secondary action inside the detail.
  const purchase = content.querySelector<HTMLElement>(':scope > .farm-purchase') ?? content.querySelector<HTMLElement>(
    ':scope > :is(.farm-seed-trade,.farm-resource-recipe,.farm-qi-trial,.farm-fertilizer-trade) > .farm-purchase',
  );
  if (purchase) {
    const owner = purchase.parentElement!;
    const controls = owner.querySelectorAll<HTMLElement>(':scope > .farm-stock,:scope > .farm-stepper,:scope > .farm-price');
    dock.append(...controls, purchase);
  }
  scroll.append(content);
  host.replaceChildren(scroll, ...(dock.childElementCount ? [dock] : []));
}
