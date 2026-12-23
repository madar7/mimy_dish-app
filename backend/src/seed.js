import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectMongoDB } from './config/db.js';
import {
  AppSettings,
  Category,
  Coupon,
  Product,
  Restaurant,
  User,
} from './models/index.js';

async function seed() {
  await connectMongoDB();

  // 1. App settings
  const existingSettings = await AppSettings.findOne();
  if (!existingSettings) {
    await AppSettings.create({
      platformName: 'FoodFuse',
      defaultDeliveryFee: 2.99,
      freeDeliveryThreshold: 45,
      defaultCommissionRate: 0.14,
      taxRate: 0.08,
      driverBasePayout: 4.5,
      currency: 'USD',
      sosExchangeRate: 27000,
      codEnabled: true,
      onlinePaymentEnabled: true,
    });
  }

  // 2. Categories (matches the Flutter home screen ordering)
  const categoryDefs = [
    { name: 'Somali', slug: 'somali', description: 'Authentic Somali bariis, suqaar, sambuus & shaah', imageUrl: '/assets/images/somali_bariis_iskukaris_1798015947716.jpg', sortOrder: 0 },
    { name: 'Pizza', slug: 'pizza', description: 'Wood-fired artisan pies', imageUrl: '/assets/images/food_artisan_pizza_1797967619814.jpg', sortOrder: 1 },
    { name: 'Burgers', slug: 'burgers', description: 'Hand-pressed smash burgers', imageUrl: '/assets/images/food_smash_burger_1797967620149.jpg', sortOrder: 2 },
    { name: 'Chicken', slug: 'chicken', description: 'Crispy buttermilk fried chicken', imageUrl: '/assets/images/food_crispy_chicken_1797967620021.jpg', sortOrder: 3 },
    { name: 'Drinks', slug: 'drinks', description: 'Craft sodas & chilled teas', imageUrl: '/assets/images/food_craft_drinks_1797967620111.jpg', sortOrder: 4 },
    { name: 'Rice', slug: 'rice', description: 'Aromatic spiced bowls', imageUrl: '/assets/images/food_spiced_rice_1797967619456.jpg', sortOrder: 5 },
  ];

  const categories = {};
  for (const def of categoryDefs) {
    const cat = await Category.findOneAndUpdate(
      { slug: def.slug },
      { $setOnInsert: def },
      { upsert: true, new: true }
    );
    categories[def.slug] = cat;
  }

  // 3. Seed owner account (never uses a hardcoded password)
  const ownerEmail = 'owner@foodfuse.local';
  let owner = await User.findOne({ email: ownerEmail });
  if (!owner) {
    const initialPassword = process.env.SEED_OWNER_PASSWORD || crypto.randomBytes(12).toString('base64url');
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    owner = await User.create({
      name: 'FoodFuse Kitchen Partner',
      email: ownerEmail,
      phone: '+252 61 500 0101',
      passwordHash,
      role: 'restaurant',
    });
    if (!process.env.SEED_OWNER_PASSWORD) {
      console.log(`Created seed partner (${ownerEmail}) with temporary password: ${initialPassword}`);
    }
  }

  // 4. Restaurants (Somalia)
  const restaurantDefs = [
    {
      slug: 'ember-dough-kitchen',
      name: 'Mimy Dish',
      cuisine: 'Pizza • Somali Grill',
      description: 'Freshly baked sourdough pizza and grilled specials in the heart of Mogadishu.',
      address: 'Wadada Maka Al-Mukarama, KM4',
      city: 'Mogadishu',
      phone: '+252 61 523 1094',
      coverImage: '/assets/images/food_artisan_pizza_1797967619814.jpg',
      logoUrl: '/assets/images/mimy_dish_md_logo_1797997047671.jpg',
      openingHours: '09:00 AM - 11:30 PM',
      rating: 4.8,
      reviewCount: 2540,
      deliveryTimeMin: 22,
      deliveryFee: 1.5,
      location: { type: 'Point', coordinates: [45.3182, 2.0469] },
    },
    {
      slug: 'sizzle-co-burgers',
      name: 'Sizzle & Co. Burgers',
      cuisine: 'Burgers • Fries',
      description: 'Crispy-edged smash burgers, seasoned fries, and cold milkshakes.',
      address: 'Xaafadda Waberi, Airport Road',
      city: 'Mogadishu',
      phone: '+252 61 548 2772',
      coverImage: '/assets/images/food_smash_burger_1797967620149.jpg',
      logoUrl: '/assets/images/food_smash_burger_1797967620149.jpg',
      openingHours: '10:00 AM - 11:30 PM',
      rating: 4.7,
      reviewCount: 1830,
      deliveryTimeMin: 18,
      deliveryFee: 1.25,
      location: { type: 'Point', coordinates: [45.3121, 2.0285] },
    },
    {
      slug: 'golden-coop-chicken',
      name: 'Golden Coop',
      cuisine: 'Fried Chicken • Bariis',
      description: 'Crispy golden chicken and fragrant Somali bariis isku-karis bowls.',
      address: 'Degmada 26 June, Jigjiga Yar',
      city: 'Hargeisa',
      phone: '+252 63 433 8912',
      coverImage: '/assets/images/food_crispy_chicken_1797967620021.jpg',
      logoUrl: '/assets/images/food_crispy_chicken_1797967620021.jpg',
      openingHours: '10:30 AM - 11:00 PM',
      rating: 4.7,
      reviewCount: 940,
      deliveryTimeMin: 26,
      deliveryFee: 1.5,
      location: { type: 'Point', coordinates: [44.065, 9.56] },
    },
  ];

  const restaurants = {};
  for (const def of restaurantDefs) {
    const rest = await Restaurant.findOneAndUpdate(
      { slug: def.slug },
      { $setOnInsert: { ...def, ownerId: owner._id, approvalStatus: 'approved', isOpen: true } },
      { upsert: true, new: true }
    );
    restaurants[def.slug] = rest;
  }

  // 5. Products
  const productDefs = [
    {
      restaurantId: restaurants['ember-dough-kitchen']._id,
      categoryId: categories['pizza']._id,
      name: 'Margherita Pizza',
      description: 'San Marzano tomatoes, fresh mozzarella, sweet basil, and extra-virgin olive oil.',
      price: 12.99,
      imageUrl: '/assets/images/food_artisan_pizza_1797967619814.jpg',
      isPopular: true,
      prepTimeMin: 14,
      dietaryTags: ['Vegetarian'],
    },
    {
      restaurantId: restaurants['sizzle-co-burgers']._id,
      categoryId: categories['burgers']._id,
      name: 'Classic Burger',
      description: 'Double smash patty, melted cheddar, crisp lettuce, tomato, and house sauce.',
      price: 9.99,
      imageUrl: '/assets/images/food_smash_burger_1797967620149.jpg',
      isPopular: true,
      prepTimeMin: 10,
      dietaryTags: [],
    },
    {
      restaurantId: restaurants['golden-coop-chicken']._id,
      categoryId: categories['chicken']._id,
      name: 'Crispy Fried Chicken',
      description: 'Three golden buttermilk drumsticks served with honey mustard dip.',
      price: 11.49,
      imageUrl: '/assets/images/food_crispy_chicken_1797967620021.jpg',
      isPopular: true,
      prepTimeMin: 15,
      dietaryTags: [],
    },
    {
      restaurantId: restaurants['sizzle-co-burgers']._id,
      categoryId: categories['drinks']._id,
      name: 'Chilled Craft Cola',
      description: 'Small-batch cane sugar cola served ice cold with a citrus twist.',
      price: 3.49,
      imageUrl: '/assets/images/food_craft_drinks_1797967620111.jpg',
      isPopular: false,
      prepTimeMin: 2,
      dietaryTags: ['Vegan'],
    },
    {
      restaurantId: restaurants['golden-coop-chicken']._id,
      categoryId: categories['rice']._id,
      name: 'Spiced Saffron Rice Bowl',
      description: 'Fluffy basmati rice with roasted peppers, herbs, and caramelized onions.',
      price: 10.99,
      imageUrl: '/assets/images/food_spiced_rice_1797967619456.jpg',
      isPopular: false,
      prepTimeMin: 12,
      dietaryTags: ['Gluten-Free'],
    },
    {
      restaurantId: restaurants['golden-coop-chicken']._id,
      categoryId: categories['somali']._id,
      name: 'Bariis Isku-karis Hilib Ari',
      description: 'Traditional Somali spiced rice with tender goat meat, sweet raisins, banana, and fresh lime.',
      price: 7.5,
      imageUrl: '/assets/images/somali_bariis_iskukaris_1798015947716.jpg',
      isPopular: true,
      prepTimeMin: 18,
      dietaryTags: ['Halal', 'Somali Classic'],
    },
    {
      restaurantId: restaurants['ember-dough-kitchen']._id,
      categoryId: categories['somali']._id,
      name: 'Suqaar & Baasto',
      description: 'Sautéed spiced beef suqaar over Somali pasta with fresh lime.',
      price: 6.5,
      imageUrl: '/assets/images/somali_suqaar_baasto_1798015946285.jpg',
      isPopular: true,
      prepTimeMin: 15,
      dietaryTags: ['Halal', 'Somali Classic'],
    },
    {
      restaurantId: restaurants['ember-dough-kitchen']._id,
      categoryId: categories['somali']._id,
      name: 'Sambuus (6 pcs)',
      description: 'Crispy golden Somali pastries filled with spiced minced beef.',
      price: 4.0,
      imageUrl: '/assets/images/somali_sambuus_malawax_1798015948560.jpg',
      isPopular: true,
      prepTimeMin: 10,
      dietaryTags: ['Halal'],
    },
    {
      restaurantId: restaurants['sizzle-co-burgers']._id,
      categoryId: categories['somali']._id,
      name: 'Shaah Cadeys',
      description: 'Somali spiced milk tea with cardamom, cinnamon, and cloves.',
      price: 1.5,
      imageUrl: '/assets/images/somali_shaah_cadeys_1798015946189.jpg',
      isPopular: true,
      prepTimeMin: 5,
      dietaryTags: ['Halal'],
    },
  ];

  for (const def of productDefs) {
    await Product.findOneAndUpdate(
      { restaurantId: def.restaurantId, name: def.name },
      { $setOnInsert: def },
      { upsert: true, new: true }
    );
  }

  // 6. Coupons
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  const couponDefs = [
    { code: 'FUSE15', title: '15% off orders over $20', discountType: 'percent', value: 15, minOrderAmount: 20, expiresAt },
    { code: 'FREESHIP', title: 'Free delivery on $15+', discountType: 'free_delivery', value: 0, minOrderAmount: 15, expiresAt },
  ];

  for (const def of couponDefs) {
    await Coupon.findOneAndUpdate({ code: def.code }, { $setOnInsert: def }, { upsert: true, new: true });
  }

  console.log('FoodFuse MongoDB seed completed.');
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
