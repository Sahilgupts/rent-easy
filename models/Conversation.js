const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  participantA: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  participantB: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
  listingIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Listing' }],
  lastMessageText: { type: String, maxlength: 300, default: '' },
  lastMessageSenderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastMessageAt: { type: Date }
}, { timestamps: true });

conversationSchema.index({ participantA: 1, participantB: 1 }, { unique: true });
conversationSchema.index({ participants: 1, lastMessageAt: -1 });

module.exports = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
