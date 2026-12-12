import mongoose, { Schema } from 'mongoose'

const GeocodingUsageSchema = new Schema({
  _id: { type: String, required: true }, // YYYY-MM
  count: { type: Number, required: true, min: 0 },
}, {
  versionKey: false,
  collection: 'geocoding_monthly_usage',
})

export const GeocodingUsageModel = mongoose.models.GeocodingUsage
  ?? mongoose.model('GeocodingUsage', GeocodingUsageSchema)
