/* ============================================================
   data.js — realistic seed data (first run only)
   Once the user modifies data, localStorage takes over.
   Each product carries its unit cost (COGS) and supplier
   lead time so the Business Intelligence module can compute
   profit, turnover, ROP, safety stock and EOQ with the
   official formulas.
   ============================================================ */
(function (global) {
  'use strict';

  var YEAR = 2026;

  var SKU_PREFIX = {
    c01: 'ELC', c02: 'CLT', c03: 'FNB', c04: 'HML',
    c05: 'BTY', c06: 'SPT', c07: 'BOK', c08: 'TOY'
  };

  function P(id, name, cat, o, d, st, cost, lead, desc) {
    return {
      id: id,
      name: name,
      categoryId: cat,
      originalPrice: o,
      discountPrice: d,
      stock: st,
      cost: cost,
      leadDays: lead,
      description: desc,
      sku: (SKU_PREFIX[cat] || 'GEN') + '-' + id.slice(1),
      image: ''
    };
  }

  var categories = [
    { id: 'c01', name: 'Electronics' },
    { id: 'c02', name: 'Clothing' },
    { id: 'c03', name: 'Food & Beverage' },
    { id: 'c04', name: 'Home & Living' },
    { id: 'c05', name: 'Beauty' },
    { id: 'c06', name: 'Sports' },
    { id: 'c07', name: 'Books' },
    { id: 'c08', name: 'Toys' }
  ];

  var products = [
    P('p0001', 'Wireless Noise-Cancelling Headphones', 'c01', 1299, 899, 120, 520, 10, 'Over-ear headphones with active noise cancelling, 40h battery life and hi-res audio.'),
    P('p0002', 'Smart Watch Pro', 'c01', 1599, 1299, 86, 780, 12, 'AMOLED display, GPS, heart-rate monitoring and 14-day battery life.'),
    P('p0003', 'Mechanical Keyboard RGB', 'c01', 599, 429, 200, 240, 8, 'Hot-swappable switches, per-key RGB lighting and aluminum frame.'),
    P('p0004', '4K Action Camera', 'c01', 2199, 1799, 54, 1150, 14, 'Waterproof 4K/60fps camera with electronic stabilisation.'),
    P('p0005', 'Portable Bluetooth Speaker', 'c01', 399, 299, 160, 165, 6, 'IPX7 waterproof speaker with 360\u00b0 sound and 20h playtime.'),
    P('p0006', '10000mAh Power Bank', 'c01', 199, 129, 300, 72, 5, 'Ultra-slim power bank with 22.5W fast charging and dual ports.'),
    P('p0007', "Men's Cotton Oxford Shirt", 'c02', 299, 199, 150, 105, 7, 'Classic-fit oxford shirt in breathable 100% cotton.'),
    P('p0008', "Women's Wool Coat", 'c02', 999, 759, 60, 430, 12, 'Elegant mid-length coat in double-faced wool blend.'),
    P('p0009', 'Classic Denim Jacket', 'c02', 599, 459, 90, 260, 9, 'Timeless denim jacket, stone-washed and garment-dyed.'),
    P('p0010', 'Running Sneakers', 'c02', 699, 539, 110, 300, 10, 'Lightweight running shoes with responsive foam cushioning.'),
    P('p0011', 'Casual Hoodie', 'c02', 259, 189, 140, 98, 6, 'Soft fleece-lined hoodie with kangaroo pocket.'),
    P('p0012', 'Yunnan Arabica Coffee Beans 500g', 'c03', 129, 89, 400, 48, 5, 'Medium-roast single-origin beans with floral, fruity notes.'),
    P('p0013', 'Handmade Matcha Set', 'c03', 199, 159, 80, 85, 8, 'Ceremonial-grade matcha with bamboo whisk and bowl.'),
    P('p0014', 'Premium Raw Honey 1kg', 'c03', 99, 69, 210, 36, 4, 'Unfiltered wildflower honey, 100% natural.'),
    P('p0015', 'Gift Chocolate Box', 'c03', 159, 119, 95, 66, 5, 'Assorted dark chocolate pralines in a gift box.'),
    P('p0016', 'Scented Soy Candle Set', 'c04', 169, 129, 180, 70, 6, 'Set of 3 hand-poured candles with wooden wicks.'),
    P('p0017', 'Memory Foam Pillow', 'c04', 199, 149, 220, 82, 7, 'Ergonomic contour pillow with cooling gel layer.'),
    P('p0018', 'Nordic Table Lamp', 'c04', 299, 229, 70, 128, 9, 'Minimalist bedside lamp with warm dimmable light.'),
    P('p0019', 'Stainless Cookware Set', 'c04', 899, 699, 45, 420, 15, '10-piece cookware set with triple-layer non-stick coating.'),
    P('p0020', 'Vitamin C Serum 30ml', 'c05', 269, 199, 130, 110, 6, 'Brightening serum with 15% vitamin C and hyaluronic acid.'),
    P('p0021', 'Hydrating Face Mask 10pcs', 'c05', 149, 109, 260, 58, 4, 'Deep-hydration sheet masks with aloe and ceramides.'),
    P('p0022', 'Rose Essential Oil', 'c05', 199, 159, 88, 88, 7, 'Pure steam-distilled rose oil for aromatherapy and skincare.'),
    P('p0023', 'Yoga Mat Pro', 'c06', 179, 129, 150, 68, 5, 'Non-slip 6mm TPE mat with alignment guide lines.'),
    P('p0024', 'Adjustable Dumbbell Set', 'c06', 899, 749, 32, 470, 15, '2-in-1 adjustable dumbbells, 2.5\u201325kg per hand.'),
    P('p0025', 'Camping Tent 4-Person', 'c06', 799, 599, 28, 360, 12, 'Waterproof double-layer tent, sets up in 3 minutes.'),
    P('p0026', 'The Design of Everyday Things', 'c07', 89, 59, 75, 32, 5, 'The classic book on user-centred design by Don Norman.'),
    P('p0027', 'Clean Code Handbook', 'c07', 99, 79, 120, 44, 5, 'A handbook of agile software craftsmanship principles.'),
    P('p0028', "Children's Picture Book Set", 'c07', 159, 119, 60, 66, 8, 'Set of 5 illustrated storybooks for ages 3\u20138.'),
    P('p0029', 'Building Blocks 1000pcs', 'c08', 399, 299, 85, 170, 10, 'Creative brick set compatible with major brands.'),
    P('p0030', 'Remote Control Racing Car', 'c08', 459, 349, 40, 210, 12, '1:16 scale RC car, 40km/h, 30-min battery life.'),
    P('p0031', 'Plush Bear 60cm', 'c08', 129, 89, 150, 48, 6, 'Super-soft plush teddy bear, 60cm, hypoallergenic.')
  ];

  // [month, day, items [[productIndex, qty], ...], status]
  var orderSpecs = [
    [1, 8, [[0, 1], [5, 2]], 'completed'],
    [1, 15, [[10, 1]], 'completed'],
    [1, 23, [[18, 1], [3, 1]], 'cancelled'],
    [2, 5, [[1, 1]], 'completed'],
    [2, 14, [[4, 2], [8, 1]], 'completed'],
    [2, 27, [[12, 3]], 'completed'],
    [3, 6, [[16, 2]], 'completed'],
    [3, 18, [[2, 1], [22, 1]], 'completed'],
    [3, 29, [[19, 1], [20, 2]], 'shipped'],
    [4, 9, [[6, 1], [7, 1]], 'completed'],
    [4, 17, [[13, 1]], 'completed'],
    [4, 25, [[23, 1], [24, 1]], 'completed'],
    [5, 4, [[9, 2]], 'completed'],
    [5, 16, [[11, 1], [14, 1]], 'completed'],
    [5, 28, [[25, 1]], 'completed'],
    [6, 7, [[15, 3]], 'completed'],
    [6, 19, [[16, 1], [17, 2]], 'completed'],
    [6, 30, [[26, 1]], 'completed'],
    [7, 10, [[21, 1]], 'completed'],
    [7, 21, [[27, 1], [28, 1]], 'shipped'],
    [7, 26, [[5, 1]], 'completed'],
    [8, 3, [[29, 2]], 'completed'],
    [8, 13, [[0, 1], [8, 1]], 'completed'],
    [8, 24, [[15, 1], [6, 1]], 'cancelled'],
    [9, 5, [[1, 2]], 'completed'],
    [9, 15, [[18, 1]], 'completed'],
    [9, 26, [[10, 1], [20, 1]], 'completed'],
    [10, 6, [[2, 2], [4, 1]], 'completed'],
    [10, 18, [[9, 1], [14, 2]], 'completed'],
    [10, 29, [[22, 1]], 'shipped'],
    [11, 8, [[12, 1], [19, 1]], 'completed'],
    [11, 19, [[24, 1]], 'completed'],
    [11, 28, [[0, 1], [16, 2]], 'pending'],
    [12, 3, [[3, 1], [28, 1]], 'paid'],
    [12, 9, [[7, 1], [15, 1]], 'completed'],
    [12, 12, [[25, 2]], 'pending'],
    [12, 13, [[10, 1]], 'paid']
  ];

  var customers = [
    { id: 'cu001', name: 'Nkwemi Keyim Hymbosso', phone: '690112233', email: 'nkwemi.keyim@example.com', address: 'Yaoundé, Cameroon', created: Date.UTC(2026, 0, 5) },
    { id: 'cu002', name: 'Aïcha Njoya', phone: '677445566', email: 'aicha.njoya@example.com', address: 'Douala, Cameroon', created: Date.UTC(2026, 0, 9) },
    { id: 'cu003', name: 'Jean-Paul Mbarga', phone: '699778899', email: 'jp.mbarga@example.com', address: 'Bafoussam, Cameroon', created: Date.UTC(2026, 1, 2) },
    { id: 'cu004', name: 'Clarisse Fotso', phone: '655112233', email: 'clarisse.fotso@example.com', address: 'Yaoundé, Cameroon', created: Date.UTC(2026, 1, 18) },
    { id: 'cu005', name: 'Samuel Eto\'o B.', phone: '680334455', email: 's.etoobo@example.com', address: 'Douala, Cameroon', created: Date.UTC(2026, 2, 4) },
    { id: 'cu006', name: 'Mireille Abanda', phone: '651667788', email: 'm.abanda@example.com', address: 'Garoua, Cameroon', created: Date.UTC(2026, 2, 21) },
    { id: 'cu007', name: 'Patrick Ngannou', phone: '674990011', email: 'p.ngannou@example.com', address: 'Kribi, Cameroon', created: Date.UTC(2026, 3, 7) },
    { id: 'cu008', name: 'Diane Mballa', phone: '693223344', email: 'diane.mballa@example.com', address: 'Bamenda, Cameroon', created: Date.UTC(2026, 3, 15) }
  ];

  var settings = {
    company: 'NKWEMI Store SARL',
    owner: 'Nkwemi Keyim Hymbosso',
    address: 'Avenue Kennedy, Yaoundé, Cameroon',
    phone: '+237 690 00 00 00',
    email: 'contact@nkwemistore.cm',
    rc: 'RC/YAO/2026/A/0001',
    niu: 'M012345678901X',
    vatRate: 19.25,
    invoiceCounter: 1040,
    currency: 'FCFA'
  };

  var emails = [
    {
      id: 'EM' + Date.now(),
      time: Date.now(),
      type: 'system',
      to: settings.email,
      subject: 'System ready',
      body: 'E-Commerce Admin started. Email outbox active (simulation — SMTP-ready).'
    }
  ];

  function buildOrders() {
    var serial = 10000;
    var inv = 1000;
    return orderSpecs.map(function (spec, idx) {
      var month = spec[0], day = spec[1], items = spec[2], status = spec[3];
      var lines = items.map(function (it) {
        var p = products[it[0]];
        return { productId: p.id, productName: p.name, categoryId: p.categoryId, price: p.discountPrice, qty: it[1] };
      });
      var amount = lines.reduce(function (sum, l) { return sum + l.price * l.qty; }, 0);
      serial += 1;
      var customer = customers[(idx * 3 + 1) % customers.length];
      var hour = String(9 + (serial * 7) % 12).padStart(2, '0');
      var minute = String((serial * 13) % 60).padStart(2, '0');
      var time = YEAR + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0') + ' ' + hour + ':' + minute;
      var hasInvoice = status === 'completed' || status === 'paid' || status === 'shipped';
      if (hasInvoice) inv += 1;
      return {
        id: 'DD' + YEAR + String(month).padStart(2, '0') + String(day).padStart(2, '0') + serial,
        amount: amount,
        time: time,
        status: status,
        items: lines,
        customer: customer.name,
        phone: customer.phone,
        customerId: customer.id,
        invoiceNo: hasInvoice ? 'INV-' + YEAR + '-' + String(inv).padStart(4, '0') : ''
      };
    });
  }

  global.SeedData = {
    categories: categories,
    products: products,
    orders: buildOrders(),
    customers: customers,
    settings: settings,
    emails: emails
  };
})(window);
