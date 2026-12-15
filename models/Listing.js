const mongoose = require('mongoose');

const listingSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true },
  description: { type: String, trim: true, maxlength: 4000 },
  pricePerDay: { type: Number, required: true, min: 1 },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  ownerEmail: { type: String, trim: true, lowercase: true },
  ownerPhone: { type: String, trim: true },
  location: { type: String, required: true, trim: true },
  coverImageUrl: { type: String, trim: true },
  imageUrls: [{ type: String, trim: true }],
  status: { type: String, enum: ['draft', 'published', 'paused'], default: 'draft' }
}, { timestamps: true });

module.exports = mongoose.models.Listing || mongoose.model('Listing', listingSchema);
