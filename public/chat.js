// One inbox thread per person pair. Listing messages and rental requests use the same chat.
(function () {
  let activeConversation = null;
  let refreshTimer = null;

  function closeConversationPolling() {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }

  function showConversation(conversation) {
    if (!conversation) return;
    closeConversationPolling();
    activeConversation = conversation;
    document.getElementById('modaltitle').textContent = conversation.person?.fullName || 'Chat';
    const topic = conversation.listing?.title ? `About ${escapeHtml(conversation.listing.title)} · ${escapeHtml(conversation.listing.location || '')}` : 'Private chat';
    document.getElementById('modalcontent').innerHTML = `
      <p class="help">${topic}</p>
      <div class="chatbox"><div class="chatmsgs" id="chatmsgs" aria-live="polite"></div>
      <div id="chatfilepreview" class="chatfilepreview"></div>
      <form class="sendrow" onsubmit="sendChat(event)">
        <label class="attachbtn" for="chatfile" title="Attach an image or document">📎</label>
        <input id="chatfile" type="file" accept="image/png,image/jpeg,image/gif,image/webp,.pdf,.doc,.docx,.txt" hidden onchange="stageChatFile(this)">
        <input id="chatinput" placeholder="Message ${escapeHtml(conversation.person?.fullName || 'this person')}…" autocomplete="off" aria-label="Message">
        <button class="btn" type="submit">Send</button>
      </form></div>`;
    document.getElementById('modalback').classList.add('show');
    window.loadMessages(true);
    refreshTimer = setInterval(() => window.loadMessages(false), 4000);
  }

  window.openChat = async function (listingId) {
    if (!currentUser) { window.location.href = '/login'; return; }
    try {
      const result = await window.api('/api/conversations', { method: 'POST', body: JSON.stringify({ listingId: String(listingId) }) });
      showConversation(result.conversation);
    } catch (error) { window.toast(error.message); }
  };

  window.loadMessages = async function (showErrors = false) {
    if (!activeConversation) return;
    try {
      const result = await window.api(`/api/conversations/${encodeURIComponent(activeConversation.id)}/messages`);
      const box = document.getElementById('chatmsgs');
      if (!box) return;
      const wasAtBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.innerHTML = result.messages.length ? result.messages.map(message => {
        const time = new Date(message.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        return `<div class="bubble ${message.mine ? 'mine' : ''}">${message.text ? `<div>${escapeHtml(message.text)}</div>` : ''}${window.attachmentMarkup(message.attachment)}<time class="bubbletime">${time}</time></div>`;
      }).join('') : '<p class="help" style="text-align:center">Say hello to start this chat.</p>';
      if (wasAtBottom || result.messages.length <= 1) box.scrollTop = box.scrollHeight;
    } catch (error) { if (showErrors) window.toast(error.message); }
  };

  window.sendChat = async function (event) {
    event.preventDefault();
    if (!activeConversation) return;
    const text = document.getElementById('chatinput').value.trim();
    if (!text && !pendingChatFile) { window.toast('Write a message or attach a file first.'); return; }
    const body = new FormData();
    body.append('text', text);
    if (pendingChatFile) body.append('file', pendingChatFile);
    try {
      await window.api(`/api/conversations/${encodeURIComponent(activeConversation.id)}/messages`, { method: 'POST', body });
      document.getElementById('chatinput').value = '';
      window.clearChatFile();
      await window.loadMessages(true);
    } catch (error) { window.toast(error.message); }
  };

  window.openInbox = async function () {
    if (!currentUser) { window.location.href = '/login'; return; }
    closeConversationPolling();
    try {
      const [chatResult, bookingResult] = await Promise.all([window.api('/api/conversations'), window.api('/api/bookings')]);
      const chatRows = chatResult.conversations.map(chat => `<button class="inboxitem" onclick="openExistingChat('${escapeHtml(chat.id)}')">
        <span class="inboxavatar">${escapeHtml((chat.person?.fullName || '?').slice(0, 1).toUpperCase())}</span>
        <span class="inboxdetail"><span class="inboxtop"><strong>${escapeHtml(chat.person?.fullName || 'RentEasy member')}</strong><time>${chat.lastMessageAt ? new Date(chat.lastMessageAt).toLocaleDateString() : ''}</time></span>
        <span class="inboxpreview">${escapeHtml(chat.lastMessage || (chat.listing?.title ? `Asked about ${chat.listing.title}` : 'Start chatting'))}</span></span></button>`).join('');
      const pending = bookingResult.bookings.filter(booking => booking.status === 'pending');
      const requestRows = pending.map(booking => `<article class="inboxitem"><span class="inboxavatar">${booking.listing?.emoji || '📦'}</span><span class="inboxdetail">
        <span class="inboxtop"><strong>${escapeHtml(booking.listing?.title || 'Rental request')} · ${escapeHtml(booking.isOwner ? booking.renter : booking.owner)}</strong><time>pending</time></span>
        <span class="inboxpreview">${escapeHtml(new Date(booking.startDate).toLocaleDateString())} – ${escapeHtml(new Date(booking.endDate).toLocaleDateString())} · $${Number(booking.totalPrice).toFixed(2)}</span>
        <span class="inboxactions">${booking.isOwner ? `<button class="btn compact" onclick="updateBooking('${escapeHtml(booking.id)}','confirmed')">Accept</button><button class="btn line compact" onclick="updateBooking('${escapeHtml(booking.id)}','declined')">Decline</button>` : `<button class="btn line compact" onclick="updateBooking('${escapeHtml(booking.id)}','cancelled')">Cancel request</button>`}<button class="btn line compact" onclick="openChat('${escapeHtml(booking.listing?.id || '')}')">Open chat</button></span>
        </span></article>`).join('');
      document.getElementById('modaltitle').textContent = 'Chats';
      document.getElementById('modalcontent').innerHTML = `<h3 class="inboxheading">People</h3>${chatRows ? `<div class="inboxlist">${chatRows}</div>` : '<p class="help">No chats yet. Open a listing and choose “Message owner” to start one.</p>'}${pending ? `<h3 class="inboxheading">Rental requests</h3><div class="inboxlist">${requestRows}</div>` : ''}`;
      document.getElementById('modalback').classList.add('show');
    } catch (error) { window.toast(error.message); }
  };

  window.openExistingChat = async function (id) {
    try {
      const { conversations } = await window.api('/api/conversations');
      const conversation = conversations.find(item => item.id === id);
      if (conversation) showConversation(conversation);
    } catch (error) { window.toast(error.message); }
  };

  const existingClose = window.closeModal;
  window.closeModal = function () { closeConversationPolling(); existingClose(); };

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }
}());
