/* ==========================================================================
   Aniradichita Theatre & Films Association: Filmmaking Masterclass page
   Used by: events/filmmaking-masterclass.html

   A newspaper front page ("The Aniradichita Times"), built from the event record
   in events-data.js. Date, venue, copy and registration all come from there:
   tickets, prices, links and closing times are in the event's `ticketing` block.
   ========================================================================== */
(function () {
  'use strict';

  var H = window.ATFA && window.ATFA.events;
  if (!H || document.body.getAttribute('data-events-view') !== 'masterclass') return;

  var esc = H.esc;
  var mount = document.getElementById('eventMount');
  if (!mount) return;
  var e = H.findEvent(document.body.getAttribute('data-event-slug'));
  if (!e || !e.masterclassPage) {
    mount.innerHTML = '<div class="aev-lp-wrap"><div class="aev-empty" role="alert"><h1>We could not find that event</h1><p><a href="/events.html">See all events</a></p></div></div>';
    return;
  }

  var P = e.masterclassPage;
  var status = H.resolveStatus(e, new Date());
  var past = status === 'past';
  var c = H.cover(e);
  var options = H.ticketState(e).options;   /* closed tickets are already left out */
  var open = !past && options.some(function (o) { return o.state === 'open'; });
  var regLabel = past ? 'This date has passed' : open ? 'Registrations are open' : 'Registrations coming soon';
  var when = H.fullDate(e.date);
  var d = H.wsDates({ startDate: e.date });   /* weekday, day number, month, year */
  var venue = e.venue + (e.location ? ', ' + e.location : '');
  var tba = '<span class="mc-tba">To be announced</span>';

  function button(o) {
    if (o.state === 'open') {
      return '<a class="mc-btn" href="' + esc(o.href) + '" target="_blank" rel="noopener noreferrer" data-ticket-option="' + esc(o.id) + '"' +
        (o.closesAt ? ' data-closes="' + esc(o.closesAt.toISOString()) + '"' : '') + '>' + esc(o.buttonLabel) +
        ' <span aria-hidden="true">↗</span><span class="sr-only"> (opens Razorpay in a new tab)</span></a>';
    }
    return '<button type="button" class="mc-btn mc-btn--soon" aria-disabled="true">' + esc(o.pendingLabel) + '</button>';
  }
  function tickets() {
    if (past || !options.length) return '';
    return '<ul class="mc-tickets">' + options.map(function (o) {
      return '<li class="mc-ticket mc-ticket--' + esc(o.id) + '"><h3>' + esc(o.label) + '</h3>' +
        (o.price ? '<p class="mc-price">' + esc(o.price) + '</p>' : '') +
        '<p class="mc-ticket-note">' + esc(o.detail || '') + '</p>' + button(o) + '</li>';
    }).join('') + '</ul>';
  }
  var fees = options.filter(function (o) { return o.price; }).map(function (o) { return esc(o.label + ': ' + o.price); }).join('<br>');

  var masthead =
    '<header class="mc-masthead">' +
      '<p class="mc-ear mc-ear--left"><span>' + esc(d.month + ' ' + d.year) + '</span><strong>Special Filmmaking Edition</strong><span aria-hidden="true">★ ★ ★</span></p>' +
      '<div class="mc-nameplate">' +
        '<p class="mc-presents">Aniradichita Theatre &amp; Films presents</p>' +
        '<p class="mc-name">The Aniradichita Times</p>' +
        '<p class="mc-strap">Your essential read before stepping into the world of filmmaking.</p>' +
      '</div>' +
      '<p class="mc-ear mc-ear--right"><span>Vol. I, No. 1</span><span class="mc-reel" aria-hidden="true"></span><span>Vadodara</span></p>' +
    '</header>' +
    '<div class="mc-sections" role="navigation" aria-label="On this page"><ul>' +
      '<li><a href="#story">The Masterclass</a></li><li><a href="#explore">What We Explore</a></li><li><a href="#details">The Details</a></li><li><a href="#register">Registration</a></li>' +
    '</ul></div>';

  var front =
    '<section class="mc-front" aria-labelledby="mc-title">' +
      '<h1 class="mc-headline" id="mc-title">Filmmaking <span>Masterclass</span></h1>' +
      '<p class="mc-ribbon"><span>Explore the art, craft and language of filmmaking</span></p>' +
      '<div class="mc-cols">' +
        '<article class="mc-story" id="story">' +
          '<p class="mc-kicker">' + esc(P.kicker) + '</p>' +
          '<h2>' + esc(e.tagline) + '</h2>' +
          e.longDescription.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') +
        '</article>' +
        '<figure class="mc-photo">' +
          '<a href="' + esc(H.posterSrcOf(c)) + '" target="_blank" rel="noopener">' +
            '<img src="' + esc(H.posterSrcOf(c)) + '" alt="' + esc(c.alt) + '" width="' + c.width + '" height="' + c.height + '" fetchpriority="high" decoding="async" data-fallback>' +
          '</a>' +
          '<figcaption>The announcement, as printed. Select it to read it full size.</figcaption>' +
        '</figure>' +
        '<aside class="mc-stop" aria-label="Date and venue">' +
          '<p class="mc-stop-h">Stop Press</p>' +
          '<p class="mc-bigdate"><time datetime="' + esc(e.date) + '"><b>' + esc(d.big) + '</b><span>' + esc(d.month + ' ' + d.year) + '</span><em>' + esc(d.days) + '</em></time></p>' +
          '<p class="mc-venue">' + esc(venue) + '</p>' +
          (status === 'upcoming' ? H.countdownHtml(e, 'until the masterclass') : '') +
          '<p class="mc-stamp">' + esc(regLabel) + '</p>' +
          '<a class="mc-link" href="#register">' + (open ? 'Book your seat' : 'Registration notice') + ' ↓</a>' +
        '</aside>' +
      '</div>' +
    '</section>';

  var explore =
    '<section class="mc-block" id="explore" aria-labelledby="mc-explore">' +
      '<h2 class="mc-rule" id="mc-explore"><span>' + esc(P.exploreHeading) + '</span></h2>' +
      '<ol class="mc-three">' + P.explore.map(function (x) {
        return '<li><h3>' + esc(x.title) + '</h3><p class="mc-sub">' + esc(x.sub) + '</p><p>' + esc(x.text) + '</p></li>';
      }).join('') + '</ol>' +
    '</section>';

  var rows = [
    ['Event', esc(e.title)],
    ['Date', esc(when)],
    ['Time', e.time ? esc(e.time) : tba],
    ['Venue', esc(venue)],
    ['Fee', e.entry ? esc(e.entry) : fees || tba],
    ['Organiser', esc(e.organizer)]
  ];
  var details =
    '<section class="mc-block mc-split" id="details">' +
      '<div class="mc-who" aria-labelledby="mc-who"><h2 id="mc-who">' + esc(P.whoHeading) + '</h2>' +
        '<ul>' + P.who.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="mc-classified" aria-labelledby="mc-details"><h2 id="mc-details">The Details</h2>' +
        '<dl>' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl></div>' +
    '</section>';

  var register =
    '<section class="mc-block mc-register" id="register" aria-labelledby="mc-reg">' +
      '<p class="mc-kicker">Public notice</p>' +
      '<h2 id="mc-reg">' + esc(regLabel) + '</h2>' +
      '<p>' + (past
        ? 'Follow us to hear about the next one.'
        : open
          ? 'Choose your ticket for ' + esc(when) + '. Payment is made on Razorpay’s secure page.'
          : 'The booking desk is not open yet. Keep ' + esc(when) + ' free, and watch this page or our Instagram for the announcement.') + '</p>' +
      tickets() +
      '<p class="mc-follow"><a href="https://www.instagram.com/aniradichita_theatre_films/" target="_blank" rel="noopener noreferrer">Follow on Instagram<span class="sr-only"> (opens in a new tab)</span></a> · <a href="/contact.html">Ask us a question</a></p>' +
    '</section>';

  var closing =
    '<section class="mc-closing" aria-label="Share this event">' +
      '<p class="mc-quote">Beyond the frame lies a world of stories.</p>' +
      '<div class="mc-actions">' + H.shareButton(e) + '<a class="btn-g" href="/events.html">← All events</a></div>' +
      '<p class="aev-share-status" role="status" aria-live="polite"></p>' +
    '</section>';

  mount.innerHTML = H.crumbsHtml([['Home', '/index.html'], ['Events', '/events.html'], [e.title]]) +
    '<div class="mc"><div class="mc-paper">' + masthead + front + explore + details + register + closing + '</div></div>';

  H.injectJsonLd(e);
  H.startCountdowns();
})();
