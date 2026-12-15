// Small MVP additions: booking decisions, cancellation, and a real booking inbox.
(function () {
  const bookingCache = new Map();
  let messagePoll;
  const originalOpenModal = window.openModal;
  window.openModal = function (type, id) {
    clearInterval(messagePoll);
    originalOpenModal(type, id);
    if (type === 'chat') messagePoll = setInterval(() => window.loadMessages(), 5000);
    if (type !== 'listing') return;
    const start = document.getElementById('start');
    const end = document.getElementById('end');
    const preferred = document.getElementById('date')?.value;
    const today = new Date();
    const minDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    start.min = minDate;
    start.value = preferred && preferred >= minDate ? preferred : '';
    const setEndMinimum = () => {
      if (!start.value) { end.min = minDate; return; }
      const nextDay = new Date(`${start.value}T00:00:00Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      end.min = nextDay.toISOString().slice(0, 10);
    };
    setEndMinimum();
    start.addEventListener('change', () => {
      setEndMinimum();
      if (end.value && end.value <= start.value) end.value = '';
    });
  };
  const originalCloseModal = window.closeModal;
  window.closeModal = function () { clearInterval(messagePoll); originalCloseModal(); };
  function dateLabel(value) {
    return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  window.openBookingChat = function (booking) {
    if (!booking || !booking.listing) return;
    selectedBookingId = booking.id;
    activeBooking = booking;
    window.openModal('chat', booking.listing.id);
  };

  window.openBookingChatById = function (id) { window.openBookingChat(bookingCache.get(id)); };

  window.updateBooking = async function (id, status) {
    try {
      await window.api(`/api/bookings/${encodeURIComponent(id)}/status`, {
        method: 'PATCH', body: JSON.stringify({ status })
      });
      window.toast(status === 'confirmed' ? 'Booking confirmed.' : status === 'declined' ? 'Booking declined.' : 'Booking cancelled.');
      await window.openInbox();
    } catch (error) { window.toast(error.message); }
  };

  window.openInbox = async function () {
    if (!currentUser) { window.location.href = '/login'; return; }
    try {
      const { bookings } = await window.api('/api/bookings');
      bookings.forEach(b => bookingCache.set(b.id, b));
      const rows = bookings.map(b => {
        const otherPerson = b.isOwner ? b.renter : b.owner;
        const dateRange = `${dateLabel(b.startDate)} – ${dateLabel(b.endDate)}`;
        const actions = b.status === 'pending'
          ? (b.isOwner
            ? `<button class="btn compact" onclick="event.stopPropagation();updateBooking('${escapeText(b.id)}','confirmed')">Accept</button><button class="btn line compact" onclick="event.stopPropagation();updateBooking('${escapeText(b.id)}','declined')">Decline</button>`
            : `<button class="btn line compact" onclick="event.stopPropagation();updateBooking('${escapeText(b.id)}','cancelled')">Cancel request</button>`)
          : '';
        return `<article class="inboxitem" role="button" tabindex="0" onclick="openBookingChatById('${escapeText(b.id)}')" onkeydown="if(event.key==='Enter')openBookingChatById('${escapeText(b.id)}')">
          <span class="inboxavatar">${b.listing?.emoji || '📦'}</span><span class="inboxdetail"><span class="inboxtop"><strong>${escapeText(b.listing?.title)} · ${escapeText(otherPerson || 'Rental')}</strong><time>${escapeText(b.status)}</time></span>
          <span class="inboxpreview">${escapeText(dateRange)} · $${Number(b.totalPrice).toFixed(2)} · ${escapeText(b.listing?.place || '')}</span><span class="inboxactions">${actions}<button class="btn line compact" onclick="event.stopPropagation();openBookingChatById('${escapeText(b.id)}')">Open chat</button></span></span></article>`;
      }).join('');
      document.getElementById('modaltitle').textContent = 'Your rentals & chats';
      document.getElementById('modalcontent').innerHTML = rows
        ? `<p class="help">Chat with the other person or manage pending booking requests.</p><div class="inboxlist">${rows}</div>`
        : '<div class="empty">No rentals yet. Browse items and send a booking request to start.</div>';
      document.getElementById('modalback').classList.add('show');
    } catch (error) { window.toast(error.message); }
  };

  function escapeText(value) {
    return String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  // A new database should show an honest empty state, not demo cards that cannot be booked.
  window.api('/api/listings').then(({ listings }) => {
    items = listings.map(item => ({ ...item, emoji: ({ Electronics: '💻', Outdoors: '🚲', Home: '🪑', Gaming: '🎮' }[item.cat] || '📦') }));
    window.render();
  }).catch(() => {});
}());
