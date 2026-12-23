import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_provider.dart';

class CartSheet extends StatefulWidget {
  final VoidCallback onRequireAuth;
  final VoidCallback onOrderPlaced;

  const CartSheet({
    super.key,
    required this.onRequireAuth,
    required this.onOrderPlaced,
  });

  @override
  State<CartSheet> createState() => _CartSheetState();
}

class _CartSheetState extends State<CartSheet> {
  final _couponCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _neighborhoodCtrl = TextEditingController();
  final _nearbyPlaceCtrl = TextEditingController();
  final _landmarkCtrl = TextEditingController();
  final _payPhoneCtrl = TextEditingController();
  String _paymentMethod = 'evc_plus';
  bool _submitting = false;
  String? _error;

  bool get _needsMobilePhone =>
      _paymentMethod == 'evc_plus' ||
      _paymentMethod == 'zaad' ||
      _paymentMethod == 'sahal' ||
      _paymentMethod == 'edahab';

  @override
  void dispose() {
    _couponCtrl.dispose();
    _cityCtrl.dispose();
    _neighborhoodCtrl.dispose();
    _nearbyPlaceCtrl.dispose();
    _landmarkCtrl.dispose();
    _payPhoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit(AppProvider provider) async {
    if (provider.user == null) {
      Navigator.pop(context);
      widget.onRequireAuth();
      return;
    }

    final hasNewInput = _cityCtrl.text.trim().isNotEmpty ||
        _neighborhoodCtrl.text.trim().isNotEmpty ||
        _nearbyPlaceCtrl.text.trim().isNotEmpty ||
        _landmarkCtrl.text.trim().isNotEmpty;

    DeliveryAddress address;
    if (provider.addresses.isNotEmpty && !hasNewInput) {
      address = provider.addresses.first;
    } else {
      if (_cityCtrl.text.trim().isEmpty ||
          _neighborhoodCtrl.text.trim().isEmpty ||
          _nearbyPlaceCtrl.text.trim().isEmpty ||
          _landmarkCtrl.text.trim().isEmpty) {
        setState(() => _error = provider.tr(
              'Please enter city, neighborhood, nearby place, and landmark.',
              'Fadlan geli magaalada, xaafadda, meesha u dhaw, iyo calaamadda.',
            ));
        return;
      }
      address = DeliveryAddress(
        id: 'temp',
        label: 'Delivery',
        city: _cityCtrl.text.trim(),
        neighborhood: _neighborhoodCtrl.text.trim(),
        nearbyPlace: _nearbyPlaceCtrl.text.trim(),
        landmark: _landmarkCtrl.text.trim(),
      );
    }

    final effectivePhone = _payPhoneCtrl.text.trim().isNotEmpty
        ? _payPhoneCtrl.text.trim()
        : (provider.user?.phone ?? '');
    if (_needsMobilePhone && effectivePhone.replaceAll(RegExp(r'\D'), '').length < 7) {
      setState(() => _error = provider.tr(
            'Please enter your mobile money number (e.g. +252 61 500 1234).',
            'Fadlan geli lambarkaaga mobile money (tusaale +252 61 500 1234).',
          ));
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await provider.checkout(
        paymentMethod: _paymentMethod,
        paymentPhone: _needsMobilePhone ? effectivePhone : null,
        address: address,
        couponCode: _couponCtrl.text.trim().isEmpty ? null : _couponCtrl.text.trim(),
      );
      if (mounted) {
        Navigator.pop(context);
        widget.onOrderPlaced();
      }
    } catch (e) {
      setState(() => _error = provider.tr(
            'Could not place order. Please try again.',
            'Dalabka lama gudbin karin. Fadlan mar kale isku day.',
          ));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final items = provider.cartItems;

    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 20,
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  provider.tr('Your Basket', 'Dambiishaada'),
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                ),
                TextButton(
                  onPressed: () {
                    provider.clearCart();
                    Navigator.pop(context);
                  },
                  child: Text(
                    provider.tr('Clear', 'Nadiifi'),
                    style: const TextStyle(color: Colors.redAccent),
                  ),
                ),
              ],
            ),
            const Divider(),
            ...items.map(
              (item) => Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(item.product.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text('\$${item.product.price.toStringAsFixed(2)}', style: const TextStyle(color: Color(0xFFFF6A00))),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => provider.updateQuantity(item.product.id, -1),
                      icon: const Icon(Icons.remove_circle_outline),
                    ),
                    Text('${item.quantity}', style: const TextStyle(fontWeight: FontWeight.w800)),
                    IconButton(
                      onPressed: () => provider.updateQuantity(item.product.id, 1),
                      icon: const Icon(Icons.add_circle_outline, color: Color(0xFFFF6A00)),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _couponCtrl,
              decoration: InputDecoration(
                labelText: provider.tr('Promo code (e.g. FUSE15)', 'Koodhka qiimo dhimista (tusaale FUSE15)'),
                border: const OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            if (provider.addresses.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(
                  '${provider.tr('Default address', 'Cinwaanka caadiga ah')}: ${provider.addresses.first.formatted()}',
                  style: TextStyle(color: Colors.grey.shade700, fontSize: 12.5),
                ),
              ),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _cityCtrl,
                    decoration: InputDecoration(
                      labelText: provider.tr('City (Magaalada)', 'Magaalada'),
                      border: const OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _neighborhoodCtrl,
                    decoration: InputDecoration(
                      labelText: provider.tr('Neighborhood (Xaafadda)', 'Xaafadda'),
                      border: const OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _nearbyPlaceCtrl,
                    decoration: InputDecoration(
                      labelText: provider.tr('Nearby place (Meesha u dhaw)', 'Meesha u dhaw'),
                      border: const OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _landmarkCtrl,
                    decoration: InputDecoration(
                      labelText: provider.tr('Landmark (Calaamad)', 'Calaamad'),
                      border: const OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _paymentMethod,
              decoration: InputDecoration(
                labelText: provider.tr('Payment method (Somalia)', 'Habka lacag bixinta (Soomaaliya)'),
                border: const OutlineInputBorder(),
                isDense: true,
              ),
              items: [
                const DropdownMenuItem(value: 'evc_plus', child: Text('EVC Plus (Hormuud)')),
                const DropdownMenuItem(value: 'zaad', child: Text('ZAAD (Telesom)')),
                const DropdownMenuItem(value: 'sahal', child: Text('SAHAL (Golis)')),
                const DropdownMenuItem(value: 'edahab', child: Text('eDahab (Somtel)')),
                DropdownMenuItem(value: 'cod', child: Text(provider.tr('Cash on Delivery', 'Lacag marka la keeno'))),
                DropdownMenuItem(value: 'card', child: Text(provider.tr('Card / Bank', 'Kaar / Bangi'))),
              ],
              onChanged: (v) => setState(() => _paymentMethod = v ?? 'evc_plus'),
            ),
            if (_needsMobilePhone) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _payPhoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: InputDecoration(
                  labelText: provider.tr('Mobile money phone (+252...)', 'Lambarka lacagta mobile-ka (+252...)'),
                  hintText: provider.user?.phone ?? '+252 61 500 1234',
                  border: const OutlineInputBorder(),
                  isDense: true,
                ),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: const TextStyle(color: Colors.redAccent)),
            ],
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: 50,
              child: ElevatedButton(
                onPressed: _submitting ? null : () => _submit(provider),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFFF6A00),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                child: _submitting
                    ? const CircularProgressIndicator(color: Colors.white)
                    : Text(
                        provider.user == null
                            ? '${provider.tr('Sign in to Checkout', 'Soo gal si aad u bixiso')} • \$${provider.cartSubtotal.toStringAsFixed(2)}'
                            : '${provider.tr('Place Order', 'Gudbi dalabka')} • \$${provider.cartSubtotal.toStringAsFixed(2)}',
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
