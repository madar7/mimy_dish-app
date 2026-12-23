class AppUser {
  final String id;
  final String name;
  final String email;
  final String phone;
  final String role;
  final List<String> favoriteRestaurantIds;

  AppUser({
    required this.id,
    required this.name,
    required this.email,
    required this.phone,
    required this.role,
    this.favoriteRestaurantIds = const [],
  });

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: (json['id'] ?? json['_id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      phone: (json['phone'] ?? '').toString(),
      role: (json['role'] ?? 'customer').toString(),
      favoriteRestaurantIds: (json['favoriteRestaurantIds'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
    );
  }
}

class FoodCategory {
  final String id;
  final String name;
  final String slug;
  final String? imageUrl;
  final int sortOrder;

  FoodCategory({
    required this.id,
    required this.name,
    required this.slug,
    this.imageUrl,
    this.sortOrder = 0,
  });

  factory FoodCategory.fromJson(Map<String, dynamic> json) {
    return FoodCategory(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      imageUrl: json['imageUrl']?.toString(),
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
    );
  }
}

class Restaurant {
  final String id;
  final String name;
  final String cuisine;
  final String description;
  final String address;
  final String city;
  final String? coverImage;
  final String openingHours;
  final double rating;
  final int reviewCount;
  final int deliveryTimeMin;
  final double deliveryFee;
  final bool isOpen;

  Restaurant({
    required this.id,
    required this.name,
    required this.cuisine,
    required this.description,
    required this.address,
    required this.city,
    this.coverImage,
    required this.openingHours,
    required this.rating,
    required this.reviewCount,
    required this.deliveryTimeMin,
    required this.deliveryFee,
    required this.isOpen,
  });

  factory Restaurant.fromJson(Map<String, dynamic> json) {
    return Restaurant(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      cuisine: (json['cuisine'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      address: (json['address'] ?? '').toString(),
      city: (json['city'] ?? '').toString(),
      coverImage: json['coverImage']?.toString(),
      openingHours: (json['openingHours'] ?? '11:00 AM - 10:00 PM').toString(),
      rating: (json['rating'] as num?)?.toDouble() ?? 4.8,
      reviewCount: (json['reviewCount'] as num?)?.toInt() ?? 0,
      deliveryTimeMin: (json['deliveryTimeMin'] as num?)?.toInt() ?? 25,
      deliveryFee: (json['deliveryFee'] as num?)?.toDouble() ?? 2.99,
      isOpen: json['isOpen'] != false,
    );
  }
}

class Product {
  final String id;
  final String restaurantId;
  final String categoryId;
  final String name;
  final String description;
  final double price;
  final String? imageUrl;
  final bool isPopular;
  final bool isAvailable;
  final int prepTimeMin;

  Product({
    required this.id,
    required this.restaurantId,
    required this.categoryId,
    required this.name,
    required this.description,
    required this.price,
    this.imageUrl,
    this.isPopular = false,
    this.isAvailable = true,
    this.prepTimeMin = 12,
  });

  factory Product.fromJson(Map<String, dynamic> json) {
    return Product(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      restaurantId: (json['restaurantId'] ?? '').toString(),
      categoryId: (json['categoryId'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      price: (json['price'] as num?)?.toDouble() ?? 0.0,
      imageUrl: json['imageUrl']?.toString(),
      isPopular: json['isPopular'] == true,
      isAvailable: json['isAvailable'] != false,
      prepTimeMin: (json['prepTimeMin'] as num?)?.toInt() ?? 12,
    );
  }
}

class CartItem {
  final Product product;
  int quantity;

  CartItem({required this.product, this.quantity = 1});

  double get lineTotal => product.price * quantity;
}

class DeliveryAddress {
  final String id;
  final String label;
  final String city;
  final String neighborhood;
  final String nearbyPlace;
  final String landmark;
  final String? instructions;
  final bool isDefault;

  DeliveryAddress({
    required this.id,
    required this.label,
    required this.city,
    required this.neighborhood,
    required this.nearbyPlace,
    required this.landmark,
    this.instructions,
    this.isDefault = false,
  });

  factory DeliveryAddress.fromJson(Map<String, dynamic> json) {
    final fallbackNeighborhood = (json['neighborhood'] ?? json['street'] ?? '').toString();
    return DeliveryAddress(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      label: (json['label'] ?? 'Home').toString(),
      city: (json['city'] ?? '').toString(),
      neighborhood: fallbackNeighborhood,
      nearbyPlace: (json['nearbyPlace'] ?? '').toString(),
      landmark: (json['landmark'] ?? '').toString(),
      instructions: json['instructions']?.toString(),
      isDefault: json['isDefault'] == true,
    );
  }

  String formatted() {
    return [city, neighborhood, nearbyPlace, landmark]
        .where((p) => p.trim().isNotEmpty)
        .join(' • ');
  }

  Map<String, dynamic> toOrderPayload() => {
        'label': label,
        'city': city,
        'neighborhood': neighborhood,
        'nearbyPlace': nearbyPlace,
        'landmark': landmark,
        if (instructions != null && instructions!.isNotEmpty) 'instructions': instructions,
      };
}

class OrderItemSummary {
  final String name;
  final double unitPrice;
  final int quantity;
  final double lineTotal;

  OrderItemSummary({
    required this.name,
    required this.unitPrice,
    required this.quantity,
    required this.lineTotal,
  });

  factory OrderItemSummary.fromJson(Map<String, dynamic> json) {
    return OrderItemSummary(
      name: (json['name'] ?? '').toString(),
      unitPrice: (json['unitPrice'] as num?)?.toDouble() ?? 0.0,
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      lineTotal: (json['lineTotal'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class FoodOrder {
  final String id;
  final String orderNumber;
  final String restaurantId;
  final String status;
  final String paymentMethod;
  final String paymentStatus;
  final double subtotal;
  final double discount;
  final double deliveryFee;
  final double tax;
  final double total;
  final List<OrderItemSummary> items;
  final DateTime? createdAt;

  FoodOrder({
    required this.id,
    required this.orderNumber,
    required this.restaurantId,
    required this.status,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.subtotal,
    required this.discount,
    required this.deliveryFee,
    required this.tax,
    required this.total,
    required this.items,
    this.createdAt,
  });

  factory FoodOrder.fromJson(Map<String, dynamic> json) {
    return FoodOrder(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      orderNumber: (json['orderNumber'] ?? '').toString(),
      restaurantId: (json['restaurantId'] ?? '').toString(),
      status: (json['status'] ?? 'pending').toString(),
      paymentMethod: (json['paymentMethod'] ?? 'cod').toString(),
      paymentStatus: (json['paymentStatus'] ?? 'pending').toString(),
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0.0,
      discount: (json['discount'] as num?)?.toDouble() ?? 0.0,
      deliveryFee: (json['deliveryFee'] as num?)?.toDouble() ?? 0.0,
      tax: (json['tax'] as num?)?.toDouble() ?? 0.0,
      total: (json['total'] as num?)?.toDouble() ?? 0.0,
      items: (json['items'] as List<dynamic>? ?? [])
          .map((e) => OrderItemSummary.fromJson(e as Map<String, dynamic>))
          .toList(),
      createdAt: json['createdAt'] != null ? DateTime.tryParse(json['createdAt'].toString()) : null,
    );
  }
}

class AppNotification {
  final String id;
  final String title;
  final String message;
  final bool read;

  AppNotification({
    required this.id,
    required this.title,
    required this.message,
    required this.read,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) {
    return AppNotification(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      read: json['read'] == true,
    );
  }
}
