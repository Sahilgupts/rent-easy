const express = require('express');
const crypto = require('crypto');
const { promisify } = require('util');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const { authRequired, setSession, clearSession } = require('../middleware/authRequired');

const router = express.Router();
const scrypt = promisify(crypto.scrypt);
const uploadRoot = path.join(__dirname, '..', 'uploads');
const maxUploadBytes = 5 * 1024 * 1024;
const mimeExtensions = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
  'application/pdf': '.pdf', 'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx', 'text/plain': '.txt'
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1 }, fileFilter(req, file, cb) {
  if (!mimeExtensions[file.mimetype]) return cb(new Error('Only image, PDF, DOC, DOCX, and TXT files are allowed.'));
  cb(null, true);
} });
function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
function cleanUser(user) { return { id: String(user._id), fullName: user.fullName, email: user.email, phone: user.phone, role: user.role }; }
function hashPassword(password) { const salt = crypto.randomBytes(16).toString('hex'); return scrypt(password, salt, 64).then(key => `scrypt$${salt}$${key.toString('hex')}`); }
async function verifyPassword(password, saved) {
  const [scheme, salt, expectedHex] = (saved || '').split('$');
  if (scheme !== 'scrypt' || !salt || !expectedHex) return false;
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
function presentListing(item) {
  return { id: String(item._id), title: item.title, cat: item.category, price: item.pricePerDay, place: item.location, desc: item.description || '', cover: item.coverImageUrl || '', images: item.imageUrls || [], owner: item.ownerId && item.ownerId.fullName ? item.ownerId.fullName : 'RentEasy owner', rating: 'New' };
}
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
async function storeUpload(file, kind) {
  const directory = path.join(uploadRoot, kind);
  await fs.mkdir(directory, { recursive: true });
  const filename = `${crypto.randomUUID()}${mimeExtensions[file.mimetype]}`;
  await fs.writeFile(path.join(directory, filename), file.buffer, { flag: 'wx' });
  return { filename, url: kind === 'listings' ? `/uploads/listings/${filename}` : `/api/files/messages/${filename}` };
}
async function bookingForParticipant(bookingId, userId) {
  const booking = await Booking.findById(bookingId).populate('listingId').populate('ownerId', 'fullName email phone').populate('renterId', 'fullName email phone');
  if (!booking) return null;
  if (![String(booking.ownerId._id), String(booking.renterId._id)].includes(String(userId))) return null;
  return booking;
}
async function conversationForParticipant(conversationId, userId) {
  const conversation = await Conversation.findById(conversationId).populate('participants', 'fullName').populate('listingIds', 'title category location coverImageUrl');
  if (!conversation || !conversation.participants.some(person => String(person._id) === String(userId))) return null;
  return conversation;
}
function presentConversation(conversation, userId) {
  const other = conversation.participants.find(person => String(person._id) !== String(userId));
  const listing = conversation.listingIds[0];
  return { id: String(conversation._id), person: other ? { id: String(other._id), fullName: other.fullName } : null, listing: listing ? { id: String(listing._id), title: listing.title, category: listing.category, location: listing.location, cover: listing.coverImageUrl || '' } : null, lastMessage: conversation.lastMessageText, lastMessageAt: conversation.lastMessageAt };
}
async function getOrCreateConversation(userId, otherUserId, listingId) {
  const [participantA, participantB] = [String(userId), String(otherUserId)].sort();
  let conversation;
  try {
    conversation = await Conversation.findOneAndUpdate(
      { participantA, participantB },
      { $setOnInsert: { participantA, participantB }, $addToSet: { participants: { $each: [participantA, participantB] }, listingIds: listingId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    conversation = await Conversation.findOne({ participantA, participantB });
    if (!conversation) throw error;
    await Conversation.updateOne({ _id: conversation._id }, { $addToSet: { listingIds: listingId } });
  }

  // Bring messages from the old booking-specific chat into this pair's single thread.
  const oldBookings = await Booking.find({ $or: [{ ownerId: userId, renterId: otherUserId }, { ownerId: otherUserId, renterId: userId }] }).select('_id');
  if (oldBookings.length) {
    await Message.updateMany({ bookingId: { $in: oldBookings.map(item => item._id) }, conversationId: { $exists: false } }, { $set: { conversationId: conversation._id } });
    const latest = await Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1 }).select('text senderId createdAt');
    if (latest && (!conversation.lastMessageAt || latest.createdAt > conversation.lastMessageAt)) {
      conversation.lastMessageText = latest.text || 'Attachment';
      conversation.lastMessageSenderId = latest.senderId;
      conversation.lastMessageAt = latest.createdAt;
      await conversation.save();
    }
  }
  return conversation;
}

router.post('/auth/signup', asyncRoute(async (req, res) => {
  const { fullName, email, phone, role, dateOfBirth, address, city, postalCode, password } = req.body;
  if (!fullName || !email || !phone || !password || String(password).length < 8) return res.status(400).json({ error: 'Enter your name, email, phone, and a password of at least 8 characters.' });
  if (!['renter', 'owner', 'both'].includes(role || 'renter')) return res.status(400).json({ error: 'Choose a valid account type.' });
  const normalizedEmail = String(email).trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ error: 'An account with that email already exists.' });
  const user = await User.create({ fullName: String(fullName).trim(), email: normalizedEmail, phone: String(phone).trim(), role: role || 'renter', dateOfBirth: dateOfBirth || undefined, address, city, postalCode, passwordHash: await hashPassword(String(password)) });
  setSession(res, user._id);
  res.status(201).json({ user: cleanUser(user) });
}));

router.post('/auth/login', asyncRoute(async (req, res) => {
  const { login, password } = req.body;
  if (!login || !password) return res.status(400).json({ error: 'Enter your email or phone and password.' });
  const identifier = String(login).trim();
  const user = await User.findOne({ $or: [{ email: identifier.toLowerCase() }, { phone: identifier }] }).select('+passwordHash');
  if (!user || !(await verifyPassword(String(password), user.passwordHash))) return res.status(401).json({ error: 'Email/phone or password is incorrect.' });
  setSession(res, user._id);
  res.json({ user: cleanUser(user) });
}));
router.post('/auth/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });
router.get('/auth/me', authRequired, (req, res) => res.json({ user: cleanUser(req.user) }));

router.get('/listings', asyncRoute(async (req, res) => {
  const filter = { status: 'published' };
  if (req.query.category && req.query.category !== 'All categories') filter.category = req.query.category;
  if (req.query.q) { const query = escapeRegex(String(req.query.q).slice(0, 80)); filter.$or = [{ title: new RegExp(query, 'i') }, { location: new RegExp(query, 'i') }]; }
  const listings = await Listing.find(filter).populate('ownerId', 'fullName').sort({ createdAt: -1 }).limit(100);
  res.json({ listings: listings.map(presentListing) });
}));
router.get('/listings/:id', asyncRoute(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, status: 'published' }).populate('ownerId', 'fullName');
  if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  res.json({ listing: presentListing(listing) });
}));
router.post('/listings', authRequired, asyncRoute(async (req, res) => {
  const { title, cat, price, place, desc, ownerEmail, ownerPhone } = req.body;
  if (!title || !cat || !place || !Number.isFinite(Number(price)) || Number(price) < 1) return res.status(400).json({ error: 'Add an item name, category, location, and valid daily price.' });
  const listing = await Listing.create({ title: String(title).trim(), category: String(cat).trim(), pricePerDay: Number(price), location: String(place).trim(), description: String(desc || '').trim(), ownerEmail: ownerEmail ? String(ownerEmail).trim().toLowerCase() : undefined, ownerPhone: ownerPhone ? String(ownerPhone).trim() : undefined, ownerId: req.user._id, status: 'published' });
  res.status(201).json({ listing: presentListing(await listing.populate('ownerId', 'fullName')) });
}));
router.post('/listings/:id/images', authRequired, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an image to upload.' });
  const listing = await Listing.findById(req.params.id);
  if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  if (String(listing.ownerId) !== String(req.user._id)) return res.status(403).json({ error: 'Only this listing owner can upload its photos.' });
  if (!req.file.mimetype.startsWith('image/')) return res.status(400).json({ error: 'Listing photos must be images.' });
  const saved = await storeUpload(req.file, 'listings');
  const url = saved.url;
  listing.imageUrls.push(url);
  if (!listing.coverImageUrl) listing.coverImageUrl = url;
  await listing.save();
  res.status(201).json({ imageUrl: url, coverImageUrl: listing.coverImageUrl });
}));

router.post('/bookings', authRequired, asyncRoute(async (req, res) => {
  const { listingId, startDate, endDate } = req.body;
  const start = new Date(startDate), end = new Date(endDate);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  if (!/^[a-f\d]{24}$/i.test(String(listingId || '')) || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start < today || end <= start) return res.status(400).json({ error: 'Choose valid future rental dates.' });
  const listing = await Listing.findOne({ _id: listingId, status: 'published' });
  if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  if (String(listing.ownerId) === String(req.user._id)) return res.status(400).json({ error: 'You cannot book your own listing.' });
  const conflict = await Booking.exists({ listingId, status: { $in: ['pending', 'confirmed'] }, startDate: { $lt: end }, endDate: { $gt: start } });
  if (conflict) return res.status(409).json({ error: 'Those dates are already requested or booked.' });
  const days = Math.ceil((end - start) / 86400000);
  const booking = await Booking.create({ listingId, renterId: req.user._id, ownerId: listing.ownerId, startDate: start, endDate: end, totalPrice: days * listing.pricePerDay });
  res.status(201).json({ booking });
}));
router.get('/bookings', authRequired, asyncRoute(async (req, res) => {
  const filter = { $or: [{ renterId: req.user._id }, { ownerId: req.user._id }] };
  if (req.query.listingId) filter.listingId = req.query.listingId;
  const bookings = await Booking.find(filter).populate('listingId').populate('renterId', 'fullName').populate('ownerId', 'fullName email phone').sort({ updatedAt: -1 }).limit(100);
  res.json({ bookings: bookings.map(b => ({ id: String(b._id), listing: b.listingId ? presentListing({ ...b.listingId.toObject(), ownerId: b.ownerId }) : null, renter: b.renterId?.fullName, owner: b.ownerId?.fullName, isOwner: String(req.user._id) === String(b.ownerId?._id), ownerEmail: String(req.user._id) === String(b.renterId?._id) ? b.ownerId?.email : undefined, ownerPhone: String(req.user._id) === String(b.renterId?._id) ? b.ownerId?.phone : undefined, startDate: b.startDate, endDate: b.endDate, totalPrice: b.totalPrice, status: b.status, updatedAt: b.updatedAt })) });
}));

router.patch('/bookings/:id/status', authRequired, asyncRoute(async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  const isOwner = String(booking.ownerId) === String(req.user._id);
  const isRenter = String(booking.renterId) === String(req.user._id);
  const { status } = req.body;
  if (!isOwner && !isRenter) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.status !== 'pending') return res.status(409).json({ error: 'This booking has already been updated.' });
  if ((isOwner && !['confirmed', 'declined'].includes(status)) || (isRenter && status !== 'cancelled')) return res.status(403).json({ error: 'You cannot make that booking change.' });
  if (status === 'confirmed') {
    const conflict = await Booking.exists({ _id: { $ne: booking._id }, listingId: booking.listingId, status: 'confirmed', startDate: { $lt: booking.endDate }, endDate: { $gt: booking.startDate } });
    if (conflict) return res.status(409).json({ error: 'Those dates now conflict with another confirmed booking.' });
  }
  booking.status = status;
  await booking.save();
  res.json({ booking: { id: String(booking._id), status: booking.status } });
}));

router.post('/conversations', authRequired, asyncRoute(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.body.listingId, status: 'published' }).populate('ownerId', 'fullName');
  if (!listing) return res.status(404).json({ error: 'Listing not found.' });
  if (String(listing.ownerId._id) === String(req.user._id)) return res.status(400).json({ error: 'You cannot message yourself.' });
  const conversation = await getOrCreateConversation(req.user._id, listing.ownerId._id, listing._id);
  await conversation.populate('participants', 'fullName');
  await conversation.populate('listingIds', 'title category location coverImageUrl');
  res.status(200).json({ conversation: presentConversation(conversation, req.user._id) });
}));

router.get('/conversations', authRequired, asyncRoute(async (req, res) => {
  const oldBookings = await Booking.find({ $or: [{ ownerId: req.user._id }, { renterId: req.user._id }] }).select('ownerId renterId listingId');
  const existingPairs = new Set();
  for (const booking of oldBookings) {
    const otherId = String(booking.ownerId) === String(req.user._id) ? booking.renterId : booking.ownerId;
    if (!existingPairs.has(String(otherId))) {
      existingPairs.add(String(otherId));
      await getOrCreateConversation(req.user._id, otherId, booking.listingId);
    }
  }
  const conversations = await Conversation.find({ participants: req.user._id })
    .populate('participants', 'fullName').populate('listingIds', 'title category location coverImageUrl')
    .sort({ lastMessageAt: -1, updatedAt: -1 }).limit(100);
  res.json({ conversations: conversations.map(item => presentConversation(item, req.user._id)) });
}));

router.get('/conversations/:id/messages', authRequired, asyncRoute(async (req, res) => {
  const conversation = await conversationForParticipant(req.params.id, req.user._id);
  if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
  const messages = await Message.find({ conversationId: conversation._id }).populate('senderId', 'fullName').sort({ createdAt: 1 }).limit(500);
  res.json({ messages: messages.map(message => ({ id: String(message._id), text: message.text, mine: String(message.senderId._id) === String(req.user._id), sender: message.senderId.fullName, attachment: message.attachment?.url ? { url: message.attachment.url, name: message.attachment.fileName, type: message.attachment.mimeType } : null, time: message.createdAt })) });
}));

router.post('/conversations/:id/messages', authRequired, upload.single('file'), asyncRoute(async (req, res) => {
  const conversation = await conversationForParticipant(req.params.id, req.user._id);
  if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
  const text = String(req.body.text || '').trim();
  if (!text && !req.file) return res.status(400).json({ error: 'Write a message or attach a file.' });
  let attachment;
  if (req.file) {
    const saved = await storeUpload(req.file, 'messages');
    attachment = { url: saved.url, storageKey: saved.filename, fileName: path.basename(req.file.originalname).slice(0, 255), mimeType: req.file.mimetype, size: req.file.size };
  }
  const message = await Message.create({ conversationId: conversation._id, senderId: req.user._id, text, attachment });
  conversation.lastMessageText = text || 'Attachment';
  conversation.lastMessageSenderId = req.user._id;
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  res.status(201).json({ message: { id: String(message._id), text: message.text, mine: true, sender: req.user.fullName, attachment: attachment ? { url: attachment.url, name: attachment.fileName, type: attachment.mimeType } : null, time: message.createdAt } });
}));

router.get('/files/messages/:filename', authRequired, asyncRoute(async (req, res) => {
  if (!/^[a-f0-9-]+\.(jpg|png|gif|webp|pdf|doc|docx|txt)$/i.test(req.params.filename)) return res.status(404).end();
  const message = await Message.findOne({ 'attachment.storageKey': req.params.filename }).select('conversationId bookingId attachment +attachment.storageKey');
  if (!message) return res.status(404).json({ error: 'File not found.' });
  const authorized = message.conversationId
    ? await conversationForParticipant(message.conversationId, req.user._id)
    : await bookingForParticipant(message.bookingId, req.user._id);
  if (!authorized) return res.status(404).json({ error: 'File not found.' });
  const filePath = path.join(uploadRoot, 'messages', req.params.filename);
  res.type(message.attachment.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename=\"${path.basename(message.attachment.fileName || 'attachment').replace(/[\"\\\r\n]/g, '_')}\"`);
  res.sendFile(filePath);
}));

router.get('/bookings/:id/messages', authRequired, asyncRoute(async (req, res) => {
  const booking = await bookingForParticipant(req.params.id, req.user._id);
  if (!booking) return res.status(404).json({ error: 'Booking conversation not found.' });
  const messages = await Message.find({ bookingId: booking._id }).populate('senderId', 'fullName').sort({ createdAt: 1 }).limit(500);
  res.json({ messages: messages.map(m => ({ id: String(m._id), text: m.text, mine: String(m.senderId._id) === String(req.user._id), sender: m.senderId.fullName, attachment: m.attachment?.url ? { url: m.attachment.url, name: m.attachment.fileName, type: m.attachment.mimeType } : null, time: m.createdAt })) });
}));
router.post('/bookings/:id/messages', authRequired, upload.single('file'), asyncRoute(async (req, res) => {
  const booking = await bookingForParticipant(req.params.id, req.user._id);
  if (!booking) return res.status(404).json({ error: 'Booking conversation not found.' });
  const text = String(req.body.text || '').trim();
  if (!text && !req.file) return res.status(400).json({ error: 'Write a message or attach a file.' });
  let attachment;
  if (req.file) {
    const saved = await storeUpload(req.file, 'messages');
    attachment = { url: saved.url, storageKey: saved.filename, fileName: path.basename(req.file.originalname).slice(0, 255), mimeType: req.file.mimetype, size: req.file.size };
  }
  const conversation = await getOrCreateConversation(req.user._id, String(booking.ownerId._id) === String(req.user._id) ? booking.renterId._id : booking.ownerId._id, booking.listingId._id);
  const message = await Message.create({ conversationId: conversation._id, bookingId: booking._id, senderId: req.user._id, text, attachment });
  conversation.lastMessageText = text || 'Attachment';
  conversation.lastMessageSenderId = req.user._id;
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  res.status(201).json({ message: { id: String(message._id), text: message.text, mine: true, sender: req.user.fullName, attachment: attachment ? { url: attachment.url, name: attachment.fileName, type: attachment.mimeType } : null, time: message.createdAt } });
}));

module.exports = router;
