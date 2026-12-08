/* ==========================================================================
   Aniradichita Theatre & Films Association — ticketing (events.html only)

   Turns an event's `ticketing` config (events-data.js) into a plain
   description of what the page should show, per ticket option. It renders
   nothing and knows nothing about markup, so the Events UI never changes
   when the payment links do — and the URLs never sit inside a button
   template, only in the data file.

   TODAY  provider 'razorpay' works in "link" mode: each option's
          `checkoutUrl` is a hosted Razorpay Payment Page URL, and its
          button just opens it in a new tab. There is no payment code on
          this site and no fake checkout: with an empty checkoutUrl (or a
          future `opensAt`) that option's button shows a disabled
          "Releasing Soon" state instead.

   LATER  a future event can use a different provider (or `provider:
          'external'` for a plain booking link that isn't Razorpay at all)
          simply by changing the data — resolveOption() only cares that
          checkoutUrl is a valid https URL, not which provider issued it.
   ========================================================================== */
(function (root) {
  'use strict';

  var ATFA = (root.ATFA = root.ATFA || {});

  var PROVIDER_NAMES = { razorpay: 'Razorpay' };

  function isHttpsUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
      return new URL(value.trim()).protocol === 'https:';
    } catch (err) {
      return false;
    }
  }

  /* Optional allow-list: when an event lists `hosts` (e.g. ["razorpay.com","rzp.io"]) a link
     only counts if its domain is one of them or a sub-domain — catches typos in pasted links. */
  function hostAllowed(value, hosts) {
    if (!hosts || !hosts.length) return true;
    try {
      var h = new URL(String(value).trim()).hostname.toLowerCase();
      return hosts.some(function (d) { d = String(d).toLowerCase(); return h === d || h.slice(-(d.length + 1)) === "." + d; });
    } catch (err) {
      return false;
    }
  }

  /* Accepts either the array shape (one or more ticket types) or the older
     single-ticket shorthand ({ checkoutUrl, buttonLabel, ... } with no
     `options`), so a simple event doesn't need to write an array of one. */
  function normalizeOptions(t) {
    if (Array.isArray(t.options) && t.options.length) {
      return t.options.map(function (o, i) {
        return {
          id: o.id || 'option-' + i,
          label: o.label || o.buttonLabel || 'Tickets',
          buttonLabel: o.buttonLabel || o.label || 'Book Tickets',
          checkoutUrl: o.checkoutUrl,
          provider: o.provider || t.provider,
          opensAt: o.opensAt || t.opensAt,
          closesAt: o.closesAt || t.closesAt,
          hosts: o.hosts || t.hosts,
          pendingLabel: o.pendingLabel || t.pendingLabel || 'Releasing Soon',
          price: o.price || null,
          detail: o.note || null,
          note: [o.price, o.note].filter(Boolean).join(' · ') || null
        };
      });
    }
    return [
      {
        id: 'default',
        label: t.label || t.buttonLabel || 'Tickets',
        buttonLabel: t.buttonLabel || 'Book Tickets',
        checkoutUrl: t.checkoutUrl,
        provider: t.provider,
        opensAt: t.opensAt,
        closesAt: t.closesAt,
        hosts: t.hosts,
        pendingLabel: t.pendingLabel || 'Tickets Releasing Soon',
        note: null
      }
    ];
  }

  function resolveOption(opt, now) {
    var opensAt = opt.opensAt ? new Date(opt.opensAt) : null;
    if (opensAt && isNaN(opensAt.getTime())) opensAt = null;
    var released = !opensAt || now >= opensAt;
    var closesAt = opt.closesAt ? new Date(opt.closesAt) : null;
    if (closesAt && isNaN(closesAt.getTime())) closesAt = null;
    var live = released && isHttpsUrl(opt.checkoutUrl) && hostAllowed(opt.checkoutUrl, opt.hosts);
    return {
      id: opt.id,
      label: opt.label,
      buttonLabel: opt.buttonLabel,
      note: opt.note,
      price: opt.price || null,
      detail: opt.detail || null,
      closesAt: closesAt,
      closed: !!closesAt && now > closesAt,
      state: live ? 'open' : 'coming-soon',
      href: live ? opt.checkoutUrl.trim() : null,
      provider: opt.provider || null,
      providerName: opt.provider ? PROVIDER_NAMES[opt.provider] || opt.provider : null,
      pendingLabel: opt.pendingLabel,
      opensAt: opensAt
    };
  }

  /**
   * @param {object} event  an entry from ATFA_EVENTS
   * @param {Date}   [now]
   * @param {string} [key]  which config block to read: 'ticketing' (default) or
   *                       'registration' (same shape, used for sign-ups)
   * @returns {{state:'hidden'|'coming-soon'|'open', heading:string|null,
   *            options:Array<object>, info:Array<{label,value}>}}
   */
  function resolve(event, now, key) {
    var t = event && event[key || 'ticketing'];
    if (!t || !t.enabled) {
      return { state: 'hidden', heading: null, options: [], info: [] };
    }
    now = now || new Date();
    /* an option past its closesAt is left out entirely */
    var options = normalizeOptions(t).map(function (o) {
      return resolveOption(o, now);
    }).filter(function (o) {
      return !o.closed;
    });
    var anyOpen = options.some(function (o) {
      return o.state === 'open';
    });
    return {
      state: options.length ? (anyOpen ? 'open' : 'coming-soon') : 'hidden',
      heading: t.heading || null,
      options: options,
      info: Array.isArray(t.info) ? t.info : []
    };
  }

  /* A page left open past a closing time still shows the old button: re-check on click and reload instead of opening it. */
  if (root.document) {
    root.document.addEventListener('click', function (ev) {
      var link = ev.target && ev.target.closest ? ev.target.closest('a[data-closes]') : null;
      if (link && Date.now() > Date.parse(link.getAttribute('data-closes'))) {
        ev.preventDefault();
        root.location.reload();
      }
    }, true);
  }

  ATFA.ticketing = { resolve: resolve, isHttpsUrl: isHttpsUrl };
})(window);
