/* ============================================================
   analytics.js — Business Intelligence engine
   · Hot products   (units sold ranking)
   · Slow movers   (inventory turnover below threshold)
   · Profit & margin per product (Revenue − COGS)
   · Replenishment forecasting: Safety Stock, Reorder Point,
     Economic Order Quantity (EOQ) → recommended order qty
   · Every figure is clickable → official recognized formula
     + real substitution + result (100% computed from data)
   ============================================================ */
(function (global) {
  'use strict';

  var ORDER_COST = 50;        // S — fixed ordering cost per order (¥)
  var HOLDING_RATE = 0.20;    // H = 20% of unit cost per unit per year
  var Z_SERVICE = 1.65;       // z — 95% service level
  var SIGMA_RATE = 0.30;      // σd estimated as 30% of daily demand
  var SLOW_TURNOVER = 1.5;    // turnover below this → "low rotation"
  var DEFAULT_LEAD = 7;       // default lead time L (days)

  function r2(v) { return Math.round(v * 100) / 100; }
  function ceil1(v) { return Math.ceil(v); }

  function fMoney(v) { return '\u00a5' + r2(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  /* ---------------- Formula templates (official, recognized) ---------------- */
  function fProfit(row) {
    return {
      title: 'Gross Profit (per product)',
      official: 'Profit = Revenue \u2212 COGS',
      vars: [
        { sym: 'Revenue', label: 'Revenue = \u03a3 (unit price \u00d7 qty sold)', value: fMoney(row.revenue) },
        { sym: 'COGS', label: 'COGS = units sold \u00d7 unit cost = ' + row.units + ' \u00d7 ' + fMoney(row.cost), value: fMoney(row.cogs) }
      ],
      steps: ['Profit = ' + fMoney(row.revenue) + ' \u2212 ' + fMoney(row.cogs)],
      result: fMoney(row.profit)
    };
  }

  function fMargin(row) {
    var pct = r2(row.marginPct);
    return {
      title: 'Profit Margin (per product)',
      official: 'Margin = (Revenue \u2212 COGS) \u00f7 Revenue \u00d7 100%',
      vars: [
        { sym: 'Revenue', label: 'Revenue', value: fMoney(row.revenue) },
        { sym: 'COGS', label: 'COGS', value: fMoney(row.cogs) }
      ],
      steps: [
        'Margin = (' + fMoney(row.revenue) + ' \u2212 ' + fMoney(row.cogs) + ') \u00f7 ' + fMoney(row.revenue) + ' \u00d7 100%',
        'Margin = ' + fMoney(row.profit) + ' \u00f7 ' + fMoney(row.revenue) + ' \u00d7 100%'
      ],
      result: pct + '%'
    };
  }

  function fTurnover(row) {
    return {
      title: 'Inventory Turnover (stock rotation)',
      official: 'Turnover = COGS \u00f7 Average Inventory',
      vars: [
        { sym: 'COGS', label: 'COGS = ' + row.units + ' \u00d7 ' + fMoney(row.cost), value: fMoney(row.cogs) },
        { sym: 'AvgInv', label: 'AvgInv = (Beginning + Ending) \u00f7 2 = (' + (row.stock + row.units) + ' + ' + row.stock + ') \u00f7 2', value: r2(row.avgInv) }
      ],
      steps: [
        'Turnover = ' + fMoney(row.cogs) + ' \u00f7 ' + r2(row.avgInv),
        'Turnover < ' + SLOW_TURNOVER + ' \u21d2 product rotates slowly (low rotation)'
      ],
      result: r2(row.turnover) + ' times/year'
    };
  }

  function fSafety(row) {
    return {
      title: 'Safety Stock (SS)',
      official: 'SS = z \u00d7 \u03c3d \u00d7 \u221aL',
      vars: [
        { sym: 'z', label: 'Service factor z = 1.65 (95% service level)', value: '1.65' },
        { sym: '\u03c3d', label: '\u03c3d = 30% \u00d7 daily demand = 0.30 \u00d7 ' + r2(row.daily), value: r2(row.sigmaD) },
        { sym: 'L', label: 'Lead time L', value: row.leadDays + ' days' }
      ],
      steps: ['SS = 1.65 \u00d7 ' + r2(row.sigmaD) + ' \u00d7 \u221a' + row.leadDays + ' = 1.65 \u00d7 ' + r2(row.sigmaD) + ' \u00d7 ' + r2(Math.sqrt(row.leadDays))],
      result: ceil1(row.safetyStock) + ' units'
    };
  }

  function fRop(row) {
    return {
      title: 'Reorder Point (ROP)',
      official: 'ROP = d \u00d7 L + SS',
      vars: [
        { sym: 'd', label: 'Daily demand d = units sold \u00f7 30 = ' + row.units + ' \u00f7 30', value: r2(row.daily) },
        { sym: 'L', label: 'Lead time L', value: row.leadDays + ' days' },
        { sym: 'SS', label: 'Safety stock SS', value: ceil1(row.safetyStock) }
      ],
      steps: ['ROP = ' + r2(row.daily) + ' \u00d7 ' + row.leadDays + ' + ' + ceil1(row.safetyStock)],
      result: ceil1(row.rop) + ' units'
    };
  }

  function fEoq(row) {
    var D = r2(row.annualD);
    var S = ORDER_COST;
    var H = r2(row.holding);
    var eoq = r2(row.eoq);
    return {
      title: 'Economic Order Quantity (EOQ)',
      official: 'EOQ = \u221a( 2 \u00d7 D \u00d7 S \u00f7 H )',
      vars: [
        { sym: 'D', label: 'Annual demand D = d \u00d7 365 = ' + r2(row.daily) + ' \u00d7 365', value: D },
        { sym: 'S', label: 'Ordering cost per order S (fixed)', value: fMoney(S) },
        { sym: 'H', label: 'Holding cost H = 20% \u00d7 unit cost = 0.20 \u00d7 ' + fMoney(row.cost), value: fMoney(H) }
      ],
      steps: [
        'EOQ = \u221a(2 \u00d7 ' + D + ' \u00d7 ' + S + ' \u00f7 ' + H + ')',
        'EOQ = \u221a(' + r2(2 * row.annualD * S) + ' \u00f7 ' + H + ')'
      ],
      result: (row.eoq > 0 ? ceil1(row.eoq) : 0) + ' units per order'
    };
  }

  /* ---------------- Engine ---------------- */
  function compute(categories, products, orders) {
    var rows = products.map(function (p) {
      var units = 0, revenue = 0;
      (orders || []).forEach(function (o) {
        if (o.status === 'cancelled') return;
        (o.items || []).forEach(function (l) {
          if (l.productId === p.id) {
            units += Number(l.qty) || 0;
            revenue += (Number(l.price) || 0) * (Number(l.qty) || 0);
          }
        });
      });
      var cost = Number(p.cost) || 0;
      var leadDays = Number(p.leadDays) || DEFAULT_LEAD;
      var cogs = units * cost;
      var profit = revenue - cogs;
      var marginPct = revenue > 0 ? (profit / revenue) * 100 : 0;
      var avgInv = p.stock + units / 2;                 // (Beginning + Ending) / 2
      var turnover = avgInv > 0 ? cogs / avgInv : 0;
      var daily = units / 30;                           // demand over a 30-day window
      var annualD = daily * 365;
      var holding = HOLDING_RATE * cost;
      var eoq = (annualD > 0 && holding > 0) ? Math.sqrt((2 * annualD * ORDER_COST) / holding) : 0;
      var sigmaD = SIGMA_RATE * daily;
      var safetyStock = Z_SERVICE * sigmaD * Math.sqrt(leadDays);
      var rop = daily * leadDays + safetyStock;
      var daysCover = daily > 0 ? p.stock / daily : (p.stock > 0 ? 9999 : 0);
      var status = p.stock <= 0 ? 'out' : (p.stock < rop ? 'reorder' : 'ok');
      var recQty = status === 'ok'
        ? (eoq > 0 ? ceil1(eoq) : 0)                                        // EOQ when the next order is placed
        : Math.max(eoq > 0 ? ceil1(eoq) : 0, ceil1(rop - p.stock));         // EOQ or enough to reach ROP
      var isSlow = turnover > 0 && turnover < SLOW_TURNOVER;

      var row = {
        id: p.id, name: p.name, categoryId: p.categoryId, cost: cost, leadDays: leadDays,
        stock: p.stock, price: Number(p.discountPrice) || 0,
        units: units, revenue: revenue, cogs: cogs, profit: profit, marginPct: marginPct,
        avgInv: avgInv, turnover: turnover, daily: daily, annualD: annualD, holding: holding,
        eoq: eoq, sigmaD: sigmaD, safetyStock: safetyStock, rop: rop,
        recQty: recQty, status: status, isSlow: isSlow, daysCover: daysCover
      };
      row.fProfit = fProfit(row);
      row.fMargin = fMargin(row);
      row.fTurnover = fTurnover(row);
      row.fSafety = fSafety(row);
      row.fRop = fRop(row);
      row.fEoq = fEoq(row);
      return row;
    });

    var byUnits = rows.slice().sort(function (a, b) { return b.units - a.units; });
    var hot = byUnits.filter(function (r) { return r.units > 0; }).slice(0, 5);
    var slow = rows.filter(function (r) { return r.isSlow; })
      .sort(function (a, b) { return a.turnover - b.turnover; });
    var restock = rows.filter(function (r) { return r.status !== 'ok'; })
      .sort(function (a, b) { return a.stock - b.stock; });
    var outStock = rows.filter(function (r) { return r.status === 'out'; });
    var sev = { out: 0, reorder: 1, ok: 2 };
    var planning = rows.slice().sort(function (a, b) {
      return (sev[a.status] - sev[b.status]) || (a.daysCover - b.daysCover);
    });

    var totalProfit = rows.reduce(function (s, r) { return s + r.profit; }, 0);
    var totalRevenue = rows.reduce(function (s, r) { return s + r.revenue; }, 0);
    var totalMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
    var totalCogs = rows.reduce(function (s, r) { return s + r.cogs; }, 0);

    var health = 100;
    health -= outStock.length * 6;
    health -= restock.length * 3;
    health -= slow.length * 2;
    if (health < 0) health = 0;

    return {
      rows: rows,
      hot: hot,
      slow: slow,
      restock: restock,
      outStock: outStock,
      planning: planning,
      topSeller: hot.length ? hot[0] : null,
      totalProfit: totalProfit,
      totalRevenue: totalRevenue,
      totalCogs: totalCogs,
      totalMargin: totalMargin,
      health: Math.round(health),
      healthLabel: health >= 85 ? 'excellent' : (health >= 65 ? 'good' : (health >= 40 ? 'attention' : 'critical'))
    };
  }

  global.Analytics = {
    compute: compute,
    ORDER_COST: ORDER_COST,
    HOLDING_RATE: HOLDING_RATE,
    Z_SERVICE: Z_SERVICE,
    SLOW_TURNOVER: SLOW_TURNOVER
  };
})(window);
