import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'providers/app_provider.dart';
import 'screens/main_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppProvider()..bootstrap(),
      child: const FoodFuseApp(),
    ),
  );
}

class FoodFuseApp extends StatelessWidget {
  const FoodFuseApp({super.key});

  @override
  Widget build(BuildContext context) {
    final darkMode = context.select<AppProvider, bool>((p) => p.darkMode);

    return MaterialApp(
      title: 'FoodFuse',
      debugShowCheckedModeBanner: false,
      themeMode: darkMode ? ThemeMode.dark : ThemeMode.light,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFFF6A00),
          primary: const Color(0xFFFF6A00),
          secondary: const Color(0xFF174D38),
          surface: const Color(0xFFFFF9F2),
        ),
        scaffoldBackgroundColor: const Color(0xFFFFF9F2),
        cardColor: Colors.white,
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFFF6A00),
          primary: const Color(0xFFFF6A00),
          secondary: const Color(0xFF174D38),
          brightness: Brightness.dark,
        ),
      ),
      home: const MainShell(),
    );
  }
}
