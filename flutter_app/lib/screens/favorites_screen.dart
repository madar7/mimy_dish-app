import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';

class FavoritesScreen extends StatelessWidget {
  const FavoritesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final favorites = provider.favoriteRestaurants;

    return Scaffold(
      appBar: AppBar(title: const Text('Favorites', style: TextStyle(fontWeight: FontWeight.w800))),
      body: provider.user == null
          ? const Center(child: Text('Sign in via Profile to save favorite restaurants.'))
          : favorites.isEmpty
              ? ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: provider.restaurants.length,
                  itemBuilder: (context, index) {
                    final r = provider.restaurants[index];
                    return Card(
                      child: ListTile(
                        title: Text(r.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${r.cuisine} • ${r.deliveryTimeMin} min'),
                        trailing: IconButton(
                          icon: const Icon(Icons.favorite_border_rounded, color: Color(0xFFFF6A00)),
                          onPressed: () => provider.toggleFavorite(r.id),
                        ),
                      ),
                    );
                  },
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: favorites.length,
                  itemBuilder: (context, index) {
                    final r = favorites[index];
                    return Card(
                      child: ListTile(
                        title: Text(r.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${r.cuisine} • ⭐ ${r.rating}'),
                        trailing: IconButton(
                          icon: const Icon(Icons.favorite_rounded, color: Color(0xFFFF6A00)),
                          onPressed: () => provider.toggleFavorite(r.id),
                        ),
                      ),
                    );
                  },
                ),
    );
  }
}
