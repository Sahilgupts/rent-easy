const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', index: true },
  // Kept for compatibility with messages created by the earlier booking chat.
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, trim: true, maxlength: 4000, default: '' },
  attachment: {
    url: { type: String },
    storageKey: { type: String, select: false },
    fileName: { type: String, maxlength: 255 },
    mimeType: { type: String, maxlength: 120 },
    size: { type: Number, max: 5 * 1024 * 1024 }
  }
}, { timestamps: true });

messageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.models.Message || mongoose.model('Message', messageSchema);
