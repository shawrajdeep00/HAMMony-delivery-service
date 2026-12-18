'use strict';
(() => {
  const section = document.getElementById('calculator');
  if (!section) return;

  section.innerHTML = `
    <div class="calc-layout reveal">
      <div class="calc-inputs">
        <p class="eyebrow">Missed deliveries</p>
        <h2 id="calc-title">What if the first <br>visit worked<span>?</span></h2>
        <p class="calc-intro">Collecting a parcel at the hub can save a second trip to your door. Adjust the rates to estimate the effect across Hamm-Mitte.</p>
        <div class="calc-control">
          <label for="calc-rate">First attempts that fail</label>
          <span id="calc-rate-value" aria-hidden="true"></span>
          <input type="range" min="0" max="15" step="0.5" value="8" id="calc-rate">
        </div>
        <div class="calc-control">
          <label for="calc-avoid">Repeat visits we could avoid</label>
          <span id="calc-avoid-value" aria-hidden="true"></span>
          <input type="range" min="0" max="100" step="5" value="50" id="calc-avoid">
        </div>
      </div>
      <div class="calc-results">
        <p class="calc-period">One year in Hamm-Mitte</p>
        <strong id="calc-total"></strong>
        <p class="calc-caption">fewer repeat visits <span id="calc-baseline"></span></p>
        <dl>
          <div><dt>Van travel avoided</dt><dd id="calc-distance"></dd></div>
          <div><dt>Repeat delivery costs avoided</dt><dd id="calc-cost"></dd></div>
          <div><dt>CO₂ emissions avoided</dt><dd id="calc-emissions"></dd></div>
        </dl>
        <p class="calc-note">These are estimates based on the rates you choose. They don’t represent measured savings.</p>
        <span class="calc-status" role="status" aria-atomic="true"></span>
      </div>
    </div>
    <details class="calc-method">
      <summary>How the estimate works</summary>
      <div>
        <p>Hamm’s 2018 ICEM report (p. 82) estimated 4,000 parcels a day in Hamm-Mitte. Assuming 80% go to an address over 300 delivery days gives 960,000 first attempts a year.</p>
        <p id="calc-equation"></p>
        <p>Each repeat visit adds an assumed 0.67 km and €3.25. We count 172 g of CO₂ per van kilometre. The model excludes operating costs for the new service and customers’ own trips.</p>
        <p>The starting values assume 8% of first attempts fail and half of repeat visits can be avoided. Neither rate has been measured for Hamm.</p>
      </div>
    </details>`;

  const el = (key) => section.querySelector('#calc-' + key);
  const rate = el('rate');
  const avoid = el('avoid');
  const annualAttempts = 4000 * 0.8 * 300;
  const amount = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const money = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  });
  const fmt = (n) => amount.format(n);
  const set = (key, text) => {
    el(key).textContent = text;
  };

  function update(announce = false) {
    for (const input of [rate, avoid]) {
      const percent = input.value + '%';
      section.querySelector('#' + input.id + '-value').textContent = percent;
      input.setAttribute('aria-valuetext', percent);
      input.style.setProperty('--calc-fill', (Number(input.value) / Number(input.max)) * 100 + '%');
    }
    const missed = Math.round((annualAttempts * Number(rate.value)) / 100);
    const avoided = Math.round((missed * Number(avoid.value)) / 100);
    const km = avoided * 0.67;
    const kg = km * 0.172;
    const emissions = kg >= 1000 ? fmt(kg / 1000) + ' t' : fmt(kg) + ' kg';
    const cost = money.format(avoided * 3.25);
    const travel = fmt(km) + ' km';
    set('total', fmt(avoided));
    set('baseline', 'out of ' + fmt(missed));
    set('distance', travel);
    set('cost', cost);
    set('emissions', emissions);
    set(
      'equation',
      `At a ${rate.value}% failure rate, ${fmt(annualAttempts)} first attempts lead to ${fmt(missed)} missed deliveries. Assuming one repeat visit per miss, avoiding ${avoid.value}% of those visits removes ${fmt(avoided)} trips.`,
    );
    if (announce)
      section.querySelector('.calc-status').textContent =
        `Over one year, ${fmt(avoided)} repeat visits avoided out of ${fmt(missed)}, saving ${travel}, ${cost} and ${emissions} of CO₂ in this example.`;
  }
  for (const input of [rate, avoid]) {
    input.addEventListener('input', () => update());
    input.addEventListener('change', () => update(true));
  }
  update();
})();
