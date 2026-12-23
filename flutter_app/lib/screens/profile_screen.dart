import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';
import 'admin_console_screen.dart';
import 'driver_console_screen.dart';
import 'restaurant_console_screen.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  bool _isRegister = false;
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  String _role = 'customer';

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit(AppProvider provider) async {
    if (_isRegister) {
      await provider.register(
        name: _nameCtrl.text.trim(),
        email: _emailCtrl.text.trim(),
        phone: _phoneCtrl.text.trim(),
        password: _passwordCtrl.text,
        role: _role,
      );
    } else {
      await provider.login(_emailCtrl.text.trim(), _passwordCtrl.text);
    }
  }

  Future<void> _showAddAddressDialog(BuildContext context, AppProvider provider) async {
    final labelCtrl = TextEditingController(text: provider.tr('Home', 'Guriga'));
    final cityCtrl = TextEditingController();
    final neighborhoodCtrl = TextEditingController();
    final nearbyPlaceCtrl = TextEditingController();
    final landmarkCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(provider.tr('Add Delivery Address', 'Ku dar cinwaan gaarsiin')),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: labelCtrl,
                decoration: InputDecoration(
                  labelText: provider.tr('Label (Home, Work)', 'Magaca goobta (Guriga, Xafiiska)'),
                ),
              ),
              TextField(
                controller: cityCtrl,
                decoration: InputDecoration(
                  labelText: provider.tr('City (Magaalada)', 'Magaalada'),
                ),
              ),
              TextField(
                controller: neighborhoodCtrl,
                decoration: InputDecoration(
                  labelText: provider.tr('Neighborhood (Xaafadda)', 'Xaafadda'),
                ),
              ),
              TextField(
                controller: nearbyPlaceCtrl,
                decoration: InputDecoration(
                  labelText: provider.tr('Nearby place (Meesha u dhaw)', 'Meesha u dhaw'),
                ),
              ),
              TextField(
                controller: landmarkCtrl,
                decoration: InputDecoration(
                  labelText: provider.tr('Landmark (Calaamad)', 'Calaamad'),
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(provider.tr('Cancel', 'Jooji')),
          ),
          ElevatedButton(
            onPressed: () async {
              if (cityCtrl.text.trim().isEmpty ||
                  neighborhoodCtrl.text.trim().isEmpty ||
                  nearbyPlaceCtrl.text.trim().isEmpty ||
                  landmarkCtrl.text.trim().isEmpty) {
                return;
              }
              await provider.addAddress(
                label: labelCtrl.text.trim().isEmpty
                    ? provider.tr('Home', 'Guriga')
                    : labelCtrl.text.trim(),
                city: cityCtrl.text.trim(),
                neighborhood: neighborhoodCtrl.text.trim(),
                nearbyPlace: nearbyPlaceCtrl.text.trim(),
                landmark: landmarkCtrl.text.trim(),
              );
              if (ctx.mounted) Navigator.pop(ctx);
            },
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFF6A00), foregroundColor: Colors.white),
            child: Text(provider.tr('Save', 'Kaydi')),
          ),
        ],
      ),
    );
    labelCtrl.dispose();
    cityCtrl.dispose();
    neighborhoodCtrl.dispose();
    nearbyPlaceCtrl.dispose();
    landmarkCtrl.dispose();
  }

  Future<void> _showSupportDialog(BuildContext context, AppProvider provider) async {
    final subjectCtrl = TextEditingController();
    final messageCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Customer Support'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: subjectCtrl, decoration: const InputDecoration(labelText: 'Subject')),
              TextField(controller: messageCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'How can we help?')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              if (subjectCtrl.text.trim().length < 3 || messageCtrl.text.trim().length < 5) return;
              await provider.api.submitSupportTicket(
                subject: subjectCtrl.text.trim(),
                message: messageCtrl.text.trim(),
              );
              if (ctx.mounted) {
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Support ticket submitted.')),
                );
              }
            },
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF174D38), foregroundColor: Colors.white),
            child: const Text('Send'),
          ),
        ],
      ),
    );
    subjectCtrl.dispose();
    messageCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    return Scaffold(
      appBar: AppBar(
        title: Text(provider.tr('Profile', 'Xisaabta'), style: const TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          TextButton(
            onPressed: provider.toggleLanguage,
            child: Text(
              provider.language == 'en' ? 'SO' : 'EN',
              style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFFFF6A00)),
            ),
          ),
          IconButton(
            onPressed: provider.toggleDarkMode,
            icon: Icon(provider.darkMode ? Icons.light_mode_rounded : Icons.dark_mode_rounded),
          ),
        ],
      ),
      body: provider.user == null
          ? SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    _isRegister ? 'Create FoodFuse Account' : 'Sign in to FoodFuse',
                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 16),
                  if (_isRegister) ...[
                    TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full name', border: OutlineInputBorder())),
                    const SizedBox(height: 12),
                    TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Phone number', border: OutlineInputBorder())),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _role,
                      decoration: const InputDecoration(labelText: 'Account role', border: OutlineInputBorder()),
                      items: const [
                        DropdownMenuItem(value: 'customer', child: Text('Customer')),
                        DropdownMenuItem(value: 'restaurant', child: Text('Restaurant Owner')),
                        DropdownMenuItem(value: 'driver', child: Text('Delivery Driver')),
                      ],
                      onChanged: (v) => setState(() => _role = v ?? 'customer'),
                    ),
                    const SizedBox(height: 12),
                  ],
                  TextField(controller: _emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email', border: OutlineInputBorder())),
                  const SizedBox(height: 12),
                  TextField(controller: _passwordCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder())),
                  if (provider.errorMessage != null) ...[
                    const SizedBox(height: 10),
                    Text(provider.errorMessage!, style: const TextStyle(color: Colors.redAccent)),
                  ],
                  const SizedBox(height: 18),
                  ElevatedButton(
                    onPressed: provider.loading ? null : () => _submit(provider),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFFF6A00),
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(50),
                    ),
                    child: Text(_isRegister ? 'Create Account' : 'Sign In', style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _isRegister = !_isRegister),
                    child: Text(_isRegister ? 'Already have an account? Sign in' : 'New here? Create an account'),
                  ),
                ],
              ),
            )
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                ListTile(
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFFF6A00),
                    child: Icon(Icons.person_rounded, color: Colors.white),
                  ),
                  title: Text(provider.user!.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                  subtitle: Text('${provider.user!.email} • ${provider.user!.role.toUpperCase()}'),
                ),
                const Divider(height: 28),
                if (provider.user!.role == 'restaurant' || provider.user!.role == 'admin')
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.storefront_rounded, color: Color(0xFFFF6A00)),
                      title: const Text('Restaurant Console', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Manage order queue, menu, and earnings'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RestaurantConsoleScreen())),
                    ),
                  ),
                if (provider.user!.role == 'driver' || provider.user!.role == 'admin')
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.delivery_dining_rounded, color: Color(0xFF174D38)),
                      title: const Text('Driver Console', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Go online, accept pickups, and track earnings'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DriverConsoleScreen())),
                    ),
                  ),
                if (provider.user!.role == 'admin')
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.admin_panel_settings_rounded, color: Color(0xFF1A1D26)),
                      title: const Text('Admin Console', style: TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('Approvals, verification, coupons, and KPIs'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AdminConsoleScreen())),
                    ),
                  ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '${provider.tr('Saved Addresses', 'Cinwaanada la kaydiyay')} (${provider.addresses.length})',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    TextButton.icon(
                      onPressed: () => _showAddAddressDialog(context, provider),
                      icon: const Icon(Icons.add_rounded, size: 18, color: Color(0xFFFF6A00)),
                      label: Text(provider.tr('Add', 'Ku dar'), style: const TextStyle(color: Color(0xFFFF6A00))),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                ...provider.addresses.map(
                  (a) => ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.location_on_outlined, color: Color(0xFFFF6A00)),
                    title: Text(a.label),
                    subtitle: Text(a.formatted()),
                  ),
                ),
                const SizedBox(height: 12),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.support_agent_rounded, color: Color(0xFF174D38)),
                  title: const Text('Customer Support', style: TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: const Text('Open a ticket about an order or account'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _showSupportDialog(context, provider),
                ),
                const SizedBox(height: 20),
                OutlinedButton.icon(
                  onPressed: provider.logout,
                  icon: const Icon(Icons.logout_rounded),
                  label: const Text('Sign Out'),
                ),
              ],
            ),
    );
  }
}
