// German private online tariffs, checked 17 December 2026. A rectangular
// parcel is dropped off by its sender and addressed to a street destination.
// One tracked option per carrier. No shop-to-shop rates or collection fees.
const pricePages = {
  DHL: 'https://www.dhl.de/de/privatkunden/pakete-versenden/deutschlandweit-versenden/preise-national.html',
  Hermes: 'https://www.myhermes.de/preise/paeckchen-paket/',
  DPD: 'https://www.dpd.com/de/de/versenden/preise/',
  GLS: 'https://www.gls-pakete.de/privat-versenden/preisuebersicht',
};

// Estimated transit after carrier acceptance; local pickup and final delivery are separate.
const transit = {
  DHL: [
    '1–2 working days',
    'https://www.dhl.de/de/privatkunden/hilfe-kundenservice/empfangen/zustellung/paket-nicht-geliefert.html',
  ],
  DPD: [
    '1–2 working days',
    'https://www.dpd.com/de/de/support/privatversender/produkte-preise-laufzeiten/',
  ],
  GLS: [
    'Usually next working day',
    'https://www.gls-pakete.de/geschaeftlich-versenden/faq/wie-lange-dauert-die-regellaufzeit-fuer-pakete-innerhalb-deutschlands-bei-gls-q-468289',
  ],
  Hermes: [
    'Up to 3 working days',
    'https://www.myhermes.de/service/fragen/empfangen/wo-ist-meine-sendung.html',
  ],
};
const sizes = ['XS', 'S', 'M', 'L', 'XL'];
const positive = (value) =>
  (typeof value === 'string' || typeof value === 'number') &&
  Number.isFinite(Number(value)) &&
  Number(value) > 0;

export function quotes({ weight, length, width, height } = {}) {
  if (![weight, length, width, height].every(positive)) return [];
  const kg = Number(weight);
  const [l, w, h] = [length, width, height].map(Number).sort((a, b) => b - a);
  // HAMMony accepts parcels with a shipping-label face of at least 15 × 10 cm.
  if (l < 15 || w < 10 || h < 1) return [];
  const girth = l + 2 * (w + h);
  const edges = l + h;
  const tier = [35, 50, 70, 90, Infinity].findIndex((limit) => edges <= limit);
  const offers = [];
  function offer(carrier, service, price, url, liability) {
    offers.push({
      carrier,
      service,
      price,
      url,
      transit: transit[carrier][0],
      timingSource: transit[carrier][1],
      source: pricePages[carrier],
      details: `Drop-off · Tracked · Up to €${liability} cover`,
    });
  }

  if (kg <= 40 && l <= 200 && w <= 80 && h <= 60 && girth <= 300) {
    const size = sizes[tier];
    offer(
      'GLS',
      `Paket ${size}`,
      [4.59, 5.49, 6.89, 10.99, 25.99][tier],
      `https://www.gls-pakete.de/privatkunden/paketversand/paketkonfiguration?destination=de&size=${size.toLowerCase()}`,
      750,
    );
  }

  if (kg <= 20 && l <= 100 && girth <= 250) {
    offer(
      'DPD',
      `CLASSIC ${sizes[tier]}`,
      [5.15, 5.45, 6.95, 10.95, 18.69][tier],
      'https://my.dpd.de/sending/sendparcel.aspx',
      520,
    );
  }

  if (kg <= 25 && edges <= 120) {
    const i = [37, 50, 80, 120].findIndex((limit) => edges <= limit);
    const size = ['HP', 'S', 'M', 'L'][i];
    offer(
      'Hermes',
      i === 0 ? 'Päckchen' : `${size}-Paket`,
      [5.19, 5.79, 6.99, 10.99][i],
      `https://www.myhermes.de/versenden/paketschein-erstellen/?country=DE&parcelclass=${size}`,
      i === 0 ? 50 : 500,
    );
  }

  if (w >= 11 && kg <= 31.5 && l <= 120 && w <= 60 && h <= 60) {
    // https://www.deutschepost.de/de/a/aenderungen2027.html
    // From 2027, DHL Päckchen includes tracking for the first time.
    const revised = Date.now() >= Date.parse('2027-01-01T00:00:00+01:00');
    const compact = l <= 60 && w <= 30 && h <= 15;
    if (revised && kg <= 1 && compact) {
      const small = l <= 35 && w <= 25 && h <= 5;
      offer(
        'DHL',
        small ? 'Päckchen S' : 'Päckchen M',
        small ? 4.49 : 5.19,
        'https://www.dhl.de/de/privatkunden/pakete-versenden/online-frankieren.html?type=ShipmentEditorProductSelection',
        20,
      );
    } else {
      // Above 300 cm girth, DHL requires its 31.5 kg label even if lighter.
      const i = girth > 300 ? 4 : kg <= 2 && compact ? 0 : kg <= 5 ? 1 : kg <= 10 ? 2 : kg <= 20 ? 3 : 4;
      const prices = revised ? [6.19, 7.69, 11.49, 19.99, 24.99] : [6.19, 7.69, 10.49, 18.99, 23.99];
      const code = ['PAK02', 'PAK05', 'PAK10', 'PAK20', 'PAK31'][i];
      offer(
        'DHL',
        `Paket ${[2, 5, 10, 20, 31.5][i]} kg`,
        prices[i],
        `https://www.dhl.de/int-versenden/gw/rest/init?domain=de&force=true&shoppingcart.items.0.product.id=${code}&shoppingcart.items.0.type=ShipmentItem`,
        500,
      );
    }
  }

  return offers.sort((a, b) => a.price - b.price);
}
