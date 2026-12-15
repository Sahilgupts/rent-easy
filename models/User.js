const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  phone: { type: String, required: true, trim: true },
  role: { type: String, enum: ['renter', 'owner', 'both'], default: 'renter' },
  dateOfBirth: { type: Date },
  address: { type: String, trim: true },
  city: { type: String, trim: true },
  postalCode: { type: String, trim: true },
  passwordHash: { type: String, required: true, select: false }
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
