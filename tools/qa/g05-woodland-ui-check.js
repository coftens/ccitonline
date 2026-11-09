async page => {
  const evidence = 'output/playwright/g05-mobile-ui-20261109';
  const errors = [], layouts = [], interactions = [];
  const onError = error => errors.push(error.message);
  page.on('pageerror', onError);
  const cdp = await page.context().newCDPSession(page);
  try {
    await page.bringToFront();
    await page.reload();
    await page.waitForFunction(() => window.g05UI?.ready);
    const checks = await page.evaluate(() => window.g05UI.checks);
    if (checks.some(check => !check.passed)) throw Error('Component behavior failed');
    for (const width of [1440, 390, 320]) {
      const height = width === 1440 ? 900 : width === 390 ? 844 : 740;
      await page.setViewportSize({width, height});
      await cdp.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:width < 600});
      await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:width < 600, maxTouchPoints:1});
      for (const mode of ['trial', 'trade', 'seeding', 'wood', 'fruit']) {
        await page.evaluate(mode => window.g05UI.show(mode), mode);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const layout = await page.evaluate(() => window.g05UI.measure());
        layouts.push(layout);
        if (layout.overflow || layout.pageOverflow || layout.rowRects.some(row => row.scrollWidth > row.width + 1)) throw Error(`${width} ${mode}: horizontal overflow`);
        if ((mode === 'wood' || mode === 'fruit') && !layout.hudClear) throw Error(`${width} ${mode}: popup blocks toolbar`);
        if ((mode === 'wood' || mode === 'fruit') && !layout.targetClear) throw Error(`${width} ${mode}: popup covers its target`);
        if (width < 600 && layout.buttons.some(button => button.height < 44 || button.width < 44)) throw Error(`${width} ${mode}: undersized touch control`);
        await page.screenshot({path:`${evidence}/${width}-${mode}-final.png`});
        if (mode === 'trial') {
          await page.evaluate(() => { document.getElementById('card-body').scrollTop = 10000; });
          await page.screenshot({path:`${evidence}/${width}-trial-delivery-final.png`});
          if (width < 600) {
            await page.getByRole('spinbutton', {name:'橡树树脂交付份数', exact:true}).fill('2');
            const rect = await page.getByRole('button', {name:'交付', exact:true}).first().boundingBox();
            await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:rect.x + rect.width / 2, y:rect.y + rect.height / 2}]});
            await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
            const sent = await page.evaluate(() => window.g05UI.fixture().box.sent);
            if (sent.length !== 1 || sent[0].quantity !== 2 || sent[0].expectedDelivered !== 0) throw Error(`${width}: touch partial delivery failed`);
            interactions.push({width, mode, input:'CDP simulated touch', count:sent.length, quantity:sent[0].quantity, expectedDelivered:sent[0].expectedDelivered});
          }
        }
        if (width === 1440 && mode === 'seeding') {
          await page.getByRole('button', {name:'开启自然散种', exact:true}).click();
          const sent = await page.evaluate(() => window.g05UI.fixture().box.sent);
          if (sent.length !== 1 || sent[0].enabled !== true) throw Error('Desktop click did not enable natural seeding once');
          interactions.push({width, mode, input:'desktop mouse', count:sent.length, enabled:sent[0].enabled});
        }
      }
    }
    if (errors.length) throw Error(errors.join('\n'));
    return {checks, layouts, interactions, errors, limitations:['Component fixture uses a synthetic tree target and production popup placement; actual tree bounds require real-game checks.', 'Transactions are intercepted in the fixture; no real server inventory or physical phone is tested.']};
  } finally {
    await page.setViewportSize({width:1440, height:900});
    await cdp.send('Emulation.setDeviceMetricsOverride', {width:1440, height:900, deviceScaleFactor:1, mobile:false});
    await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:false});
    await cdp.detach();
    page.off('pageerror', onError);
  }
}
