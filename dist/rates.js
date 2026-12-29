// German private online tariffs, checked 28 December 2026. A rectangular
// parcel is dropped off by its sender and addressed to a street destination.
// One tracked option per carrier. No shop-to-shop rates or collection fees.
const pricePages = {
  DHL: 'https://www.dhl.de/de/privatkunden/pakete-versenden/deutschlandweit-versenden/preise-national.html',
  Hermes: 'https://www.myhermes.de/preise/paeckchen-paket/',
  DPD: 'https://www.dpd.com/de/de/versenden/preise/',
  GLS: 'https://www.gls-pakete.de/privat-versenden/preisuebersicht'
};

// Estimated transit after carrier acceptance; local pickup and final delivery are separate.
const transit = {
  DHL:['1–2 working days','https://www.dhl.de/de/privatkunden/hilfe-kundenservice/empfangen/zustellung/paket-nicht-geliefert.html'],
  DPD:['1–2 working days','https://www.dpd.com/de/de/support/privatversender/produkte-preise-laufzeiten/'],
  GLS:['Usually next working day','https://www.gls-pakete.de/geschaeftlich-versenden/faq/wie-lange-dauert-die-regellaufzeit-fuer-pakete-innerhalb-deutschlands-bei-gls-q-468289'],
  Hermes:['Up to 3 working days','https://www.myhermes.de/service/fragen/empfangen/wo-ist-meine-sendung.html']
};
const sizes = ['XS', 'S', 'M', 'L', 'XL'];
const dropOffKg = { GLS: 40, DPD: 20, Hermes: 25, DHL: 31.5 };

function measurement(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return NaN;
  const decimal = value.trim().replace(',', '.');
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal) ? Number(decimal) : NaN;
}

// Permit only floating-point round-off when adding the measured sides.
function within(sum, limit) {
  return sum <= limit + 4 * Number.EPSILON * limit;
}

function evaluate(parcel) {
  const offers = [];
  const exclusions = [];
  const values = ['weight', 'length', 'width', 'height'].map(key => measurement(parcel?.[key]));
  if (!values.every(value => Number.isFinite(value) && value > 0)) return {offers, exclusions};
  const [kg, ...sides] = values;
  const [l, w, h] = sides.sort((a, b) => b - a);
  const girth = l + 2 * (w + h);
  const edges = l + h;
  const tier = [35, 50, 70, 90, Infinity].findIndex(limit => within(edges, limit));

  function eligible(carrier, issues) {
    const maxWeight = dropOffKg[carrier];
    const limits = issues.filter(Boolean);
    if (kg > maxWeight) limits.unshift(`maximum weight ${maxWeight} kg`);
    if (!limits.length) return true;
    const reason = limits.join(', ');
    exclusions.push({carrier, reason: reason[0].toUpperCase() + reason.slice(1) + '.', source: pricePages[carrier]});
    return false;
  }
  function offer(carrier, service, price, url, liability, maxWeight = dropOffKg[carrier]) {
    // Neither GLS nor DPD publishes a minimum box size on its retail tariff.
    const note = l < 15 || w < 10 ? ' · Check label fit' : '';
    offers.push({
      carrier, service, price, maxWeight, url, transit:transit[carrier][0], timingSource:transit[carrier][1], source: pricePages[carrier],
      details: `Drop-off · Tracked · Up to €${liability} cover${note}`
    });
  }

  if (eligible('GLS', [
    (l > 200 || w > 80 || h > 60) && 'maximum size 200 × 80 × 60 cm',
    !within(girth, 300) && 'length + twice width + twice height must be at most 300 cm'
  ])) {
    const size = sizes[tier];
    offer('GLS', `Paket ${size}`, [4.59, 5.49, 6.89, 10.99, 25.99][tier],
      `https://www.gls-pakete.de/privatkunden/paketversand/paketkonfiguration?destination=de&size=${size.toLowerCase()}`, 750);
  }

  if (eligible('DPD', [
    l > 100 && 'longest side at most 100 cm',
    !within(girth, 250) && 'length + twice width + twice height must be at most 250 cm'
  ])) {
    offer('DPD', `CLASSIC ${sizes[tier]}`, [5.15, 5.45, 6.95, 10.95, 18.69][tier],
      'https://my.dpd.de/sending/sendparcel.aspx', 520);
  }

  // Minimum sizes for boxes: https://www.myhermes.de/content/pdf/preise-ab-02032026.pdf
  if (eligible('Hermes', [
    (l < 15 || w < 10 || h < 1) && 'minimum size 15 × 10 × 1 cm',
    !within(edges, 120) && 'longest and shortest sides together at most 120 cm'
  ])) {
    const i = [37, 50, 80, 120].findIndex(limit => within(edges, limit));
    const size = ['HP', 'S', 'M', 'L'][i];
    offer('Hermes', i === 0 ? 'Päckchen' : `${size}-Paket`, [5.19, 5.79, 6.99, 10.99][i],
      `https://www.myhermes.de/versenden/paketschein-erstellen/?country=DE&parcelclass=${size}`, i === 0 ? 50 : 500);
  }

  // https://www.dhl.de/de/privatkunden/pakete-versenden/deutschlandweit-versenden/paket-und-paeckchen.html
  if (eligible('DHL', [
    (l < 15 || w < 11 || h < 1) && 'minimum size 15 × 11 × 1 cm',
    (l > 120 || w > 60 || h > 60) && 'maximum size 120 × 60 × 60 cm'
  ])) {
    // https://www.deutschepost.de/de/a/aenderungen2027.html
    // From 2027, DHL Päckchen includes tracking for the first time.
    const revised = Date.now() >= Date.parse('2027-01-01T00:00:00+01:00');
    const compact = l <= 60 && w <= 30 && h <= 15;
    if (revised && kg <= 1 && compact) {
      const small = l <= 35 && w <= 25 && h <= 5;
      offer('DHL', small ? 'Päckchen S' : 'Päckchen M', small ? 4.49 : 5.19,
        'https://www.dhl.de/de/privatkunden/pakete-versenden/online-frankieren.html?type=ShipmentEditorProductSelection', 20, 1);
    } else {
      // Above 300 cm girth, DHL requires its 31.5 kg label even if lighter.
      const i = !within(girth, 300) ? 4 : kg <= 2 && compact ? 0 : kg <= 5 ? 1 : kg <= 10 ? 2 : kg <= 20 ? 3 : 4;
      const prices = revised ? [6.19, 7.69, 11.49, 19.99, 24.99] : [6.19, 7.69, 10.49, 18.99, 23.99];
      const code = ['PAK02', 'PAK05', 'PAK10', 'PAK20', 'PAK31'][i];
      const maxWeight = [2, 5, 10, 20, 31.5][i];
      offer('DHL', `Paket up to ${maxWeight} kg`, prices[i],
        `https://www.dhl.de/int-versenden/gw/rest/init?domain=de&force=true&shoppingcart.items.0.product.id=${code}&shoppingcart.items.0.type=ShipmentItem`, 500, maxWeight);
    }
  }

  return {offers: offers.sort((a, b) => a.price - b.price), exclusions};
}

export function quotes(parcel) {
  return evaluate(parcel).offers;
}

export function explainLimits(parcel) {
  return evaluate(parcel).exclusions;
}
