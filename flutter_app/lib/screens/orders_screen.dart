import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';

class OrdersScreen extends StatelessWidget {
  final VoidCallback onSignIn;

  const OrdersScreen({super.key, required this.onSignIn});

  Future<void> _showReviewDialog(BuildContext context, AppProvider provider, String orderId) async {
    int rating = 5;
    final commentCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Rate Your Order'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  5,
                  (i) => IconButton(
                    icon: Icon(
                      i < rating ? Icons.star_rounded : Icons.star_outline_rounded,
                      color: const Color(0xFFFFC107),
                    ),
                    onPressed: () => setDialogState(() => rating = i + 1),
                  ),
                ),
              ),
              TextField(
                controller: commentCtrl,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Leave a quick review'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                if (commentCtrl.text.trim().length < 2) return;
                await provider.api.submitReview(
                  orderId: orderId,
                  restaurantRating: rating,
                  comment: commentCtrl.text.trim(),
                );
                if (ctx.mounted) {
                  Navigator.pop(ctx);
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Thanks for your review!')),
                  );
                }
              },
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFF6A00), foregroundColor: Colors.white),
              child: const Text('Submit'),
            ),
          ],
        ),
      ),
    );
    commentCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    return Scaffold(
      appBar: AppBar(
        title: Text(provider.tr('Orders', 'Dalabaadka'), style: const TextStyle(fontWeight: FontWeight.w800)),
      ),
      body: provider.user == null
          ? Center(
              child: ElevatedButton(
                onPressed: onSignIn,
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFF6A00), foregroundColor: Colors.white),
                child: Text(provider.tr('Sign in to view orders', 'Soo gal si aad u aragto dalabaadka')),
              ),
            )
          : provider.orders.isEmpty
              ? Center(
                  child: Text(provider.tr(
                    'No orders yet. Add a dish from Home!',
                    'Weli dalab ma jiro. Cunto ka soo dar Hoyga!',
                  )),
                )
              : RefreshIndicator(
                  onRefresh: provider.refreshPrivateData,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: provider.orders.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final order = provider.orders[index];
                      final canCancel = order.status == 'pending' || order.status == 'confirmed';
                      final canReview = order.status == 'delivered';
                      return Card(
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(order.orderNumber, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                                  Chip(
                                    label: Text(order.status.replaceAll('_', ' ').toUpperCase(), style: const TextStyle(fontSize: 10)),
                                    backgroundColor: const Color(0xFFFFF3E0),
                                    side: BorderSide.none,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              ...order.items.map((item) => Text('${item.quantity}× ${item.name} — \$${item.lineTotal.toStringAsFixed(2)}')),
                              const Divider(height: 20),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    '${provider.tr('Total', 'Wadarta')}: \$${order.total.toStringAsFixed(2)}',
                                    style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFFFF6A00)),
                                  ),
                                  if (canCancel)
                                    TextButton(
                                      onPressed: () => provider.cancelOrder(order.id),
                                      child: Text(provider.tr('Cancel', 'Jooji'), style: const TextStyle(color: Colors.redAccent)),
                                    )
                                  else if (canReview)
                                    TextButton.icon(
                                      onPressed: () => _showReviewDialog(context, provider, order.id),
                                      icon: const Icon(Icons.star_rounded, size: 16, color: Color(0xFFFFC107)),
                                      label: Text(provider.tr('Rate', 'Qiimee'), style: const TextStyle(color: Color(0xFF174D38))),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}
